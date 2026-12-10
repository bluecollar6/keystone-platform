import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { SMS_CONSENT_VERSION, normalizeUsPhone, smsConsentDisclosure } from "../../src/lib/sms-consent";

type ConsentSource = Doc<"consentRecords">["source"];

const clip = (value: string | undefined, max: number) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
};

/*
 * THE RULE ON STOPS. A stop belongs to the phone number, in the whole workspace, not to one contact: it holds for a
 * contact made later, for one deleted and restored, and for a number no contact has (smsStops). A tick on a public
 * form never undoes it, whenever it comes, because anyone can type another person's number into a public form. Only
 * that number could, by texting START; nothing here acts on a START yet, so for now a stopped number stays stopped.
 */

/** On the record of a tick that did not count: the contact had already asked for no texts. */
export const TICKED_AFTER_STOP = "They had already asked not to be texted, so this did not turn texts on.";
/** On the record of a tick that did not count: the number typed had already asked for no texts. */
export const TICKED_STOPPED_NUMBER = "This number had already asked to stop texts, so this did not turn texts on.";
/** On the record of a tick that did not count: anyone can type a client's number under another name and email. */
export const TICKED_ANOTHERS_NUMBER = "This number is also on another contact, so this did not turn texts on.";

/**
 * The phone on file is the number that texted with more after it, such as an
 * extension ("239-555-0101 x12", "1-239-555-0101 ext 4", "239.555.0101#12"),
 * with or without a leading 1. Only for a US number (10 digits), and only ever
 * used to stop texts, never to file a message. Extra digits count when a marker
 * follows the ten digits (x, ext, extension, #, or a dialling pause "," or ";"),
 * or when the number is written as a US one; a number written with "+" and
 * another country code ("+44 7700 900123") is someone else, whatever its digits.
 */
export function isExtensionOf(sender: string, phone?: string): boolean {
  if (!phone || sender.length !== 10) return false;
  const digits = normalizeUsPhone(phone);
  const leading = digits.length > 10 && digits.startsWith(sender) ? 0 : digits.length > 11 && digits.startsWith(`1${sender}`) ? 1 : -1;
  if (leading < 0) return false;
  // Where the ten digits (and a leading 1) end in the text as typed.
  let end = 0;
  for (let counted = 0; end < phone.length && counted < leading + 10; end++) {
    if (phone[end] >= "0" && phone[end] <= "9") counted++;
  }
  if (/^\s*(?:x|ext|extension|#|,|;)/i.test(phone.slice(end))) return true;
  return !/^\s*\+\s*[02-9]/.test(phone);
}

/** The number a stop is kept under: as texting compares numbers, without an extension. Empty when it has no digits. */
function stopKey(phone: string): string {
  const digits = normalizeUsPhone(phone);
  // A US number never begins with 1, so with more than ten digits a leading 1 is the country code.
  const base = digits.startsWith("1") ? digits.slice(1, 11) : digits.slice(0, 10);
  return isExtensionOf(base, phone) ? base : digits;
}

/** Keep that this number asked for no texts, once, since the first time it did. */
export async function recordNumberStop(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  phone: string,
  source: Doc<"smsStops">["source"],
  at: number,
) {
  const phoneKey = stopKey(phone);
  if (!phoneKey) return;
  const kept = await ctx.db
    .query("smsStops")
    .withIndex("by_organizationId_and_phoneKey", (q) => q.eq("organizationId", organizationId).eq("phoneKey", phoneKey))
    .first();
  if (!kept) await ctx.db.insert("smsStops", { organizationId, phoneKey, stoppedAt: at, source });
  else if (at < kept.stoppedAt) await ctx.db.patch(kept._id, { stoppedAt: at, source });
}

/** The numbers one stop was about: the one that texted STOP, or both of the contact's when the agent stopped them. */
export async function recordNumbersOfStop(ctx: MutationCtx, record: Doc<"consentRecords">) {
  if (record.action !== "revoked") return;
  const source = record.source === "agent_removed" ? "agent_removed" : "stop_reply";
  const contact = record.phone ? null : await ctx.db.get(record.contactId);
  for (const phone of [record.phone, contact?.primaryPhone, contact?.spousePhone]) {
    if (phone) await recordNumberStop(ctx, record.organizationId, phone, source, record.createdAt);
  }
}

/** The most contacts per phone index read for one number, and records of each looked at for a stop from before smsStops. */
const HOLDERS_READ = 25;
const OLDER_RECORDS = 25;

/** The living contacts with this number (a stopKey) as their own phone or their spouse's. */
async function holdersOfNumber(ctx: QueryCtx, organizationId: Id<"organizations">, key: string): Promise<Doc<"contacts">[]> {
  const byPhone = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_and_deletedAt_and_phoneKey", (q) =>
      q.eq("organizationId", organizationId).eq("deletedAt", undefined).eq("phoneKey", key),
    )
    .take(HOLDERS_READ);
  const bySpouse = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_and_deletedAt_and_spousePhoneKey", (q) =>
      q.eq("organizationId", organizationId).eq("deletedAt", undefined).eq("spousePhoneKey", key),
    )
    .take(HOLDERS_READ);
  // A stale key never matches: the phone on file decides.
  return [...byPhone, ...bySpouse].filter((holder) => holds(holder, key));
}

const holds = (contact: Doc<"contacts">, key: string) => [contact.primaryPhone, contact.spousePhone].some((one) => one && stopKey(one) === key);

/**
 * Whether a living contact other than this one has the number (a stopKey), also with an extension after it, which is
 * kept in the contact's key. Read as sms.contactsByKey does: ":" sorts just after "9", so from the number up to the
 * number and ":" is every key that begins with it. Four more reads than holdersOfNumber, so only for one tick at a time.
 */
async function anotherHas(ctx: QueryCtx, contact: Doc<"contacts">, key: string): Promise<boolean> {
  const others = (found: Doc<"contacts">[]) => found.some((holder) => holder._id !== contact._id && holds(holder, key));
  if (others(await holdersOfNumber(ctx, contact.organizationId, key))) return true;
  if (key.length !== 10) return false;
  for (const prefix of [key, `1${key}`]) {
    const byPhone = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_phoneKey", (q) =>
        q.eq("organizationId", contact.organizationId).eq("deletedAt", undefined).gt("phoneKey", prefix).lt("phoneKey", `${prefix}:`),
      )
      .take(HOLDERS_READ);
    const bySpouse = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_spousePhoneKey", (q) =>
        q.eq("organizationId", contact.organizationId).eq("deletedAt", undefined).gt("spousePhoneKey", prefix).lt("spousePhoneKey", `${prefix}:`),
      )
      .take(HOLDERS_READ);
    if (others([...byPhone, ...bySpouse])) return true;
  }
  return false;
}

/**
 * When this number asked for no texts in this workspace, or null. From smsStops; for a stop from before that table,
 * from the living contacts on the number that are stopped. One of those stopped by a STOP from its other number is
 * not this number's stop.
 */
async function numberStoppedAt(ctx: QueryCtx, organizationId: Id<"organizations">, phone: string): Promise<number | null> {
  const key = stopKey(phone);
  if (!key) return null;
  const kept = await ctx.db
    .query("smsStops")
    .withIndex("by_organizationId_and_phoneKey", (q) => q.eq("organizationId", organizationId).eq("phoneKey", key))
    .first();
  if (kept) return kept.stoppedAt;

  for (const holder of await holdersOfNumber(ctx, organizationId, key)) {
    if (holder.smsConsent !== "revoked") continue;
    const records = await ctx.db
      .query("consentRecords")
      .withIndex("by_contactId", (q) => q.eq("contactId", holder._id))
      .order("desc")
      .take(OLDER_RECORDS);
    const stops = records.filter((record) => record.action === "revoked");
    // With no phone on the record, the agent stopped the contact: both its numbers.
    if (stops.length === 0 || stops.some((record) => !record.phone || stopKey(record.phone) === key)) {
      return holder.smsConsentAt ?? holder.createdAt;
    }
  }
  return null;
}

/** Whether either phone on this contact asked for no texts, on this contact or anywhere else in the workspace. */
export async function aPhoneStopped(
  ctx: QueryCtx,
  contact: Pick<Doc<"contacts">, "organizationId" | "primaryPhone" | "spousePhone">,
): Promise<boolean> {
  for (const phone of [contact.primaryPhone, contact.spousePhone]) {
    if (phone && (await numberStoppedAt(ctx, contact.organizationId, phone)) !== null) return true;
  }
  return false;
}

/** The phones on a contact that asked for no texts. */
export type StoppedNumbers = {
  /** As they are saved on the contact. */
  numbers: string[];
  since: number;
  /** Every phone on the contact is among them. */
  all: boolean;
  /** The contact was stopped itself (a STOP, or the agent), not only its number somewhere else. */
  own: boolean;
};

export async function stoppedNumbers(
  ctx: QueryCtx,
  contact: Pick<Doc<"contacts">, "_id" | "organizationId" | "primaryPhone" | "spousePhone" | "smsConsent">,
): Promise<StoppedNumbers | null> {
  const phones = [contact.primaryPhone, contact.spousePhone].filter((phone): phone is string => !!phone && stopKey(phone) !== "");
  const numbers: string[] = [];
  const dates: number[] = [];
  for (const phone of phones) {
    const at = await numberStoppedAt(ctx, contact.organizationId, phone);
    if (at === null) continue;
    numbers.push(phone);
    dates.push(at);
  }
  if (numbers.length === 0) return null;
  const records = await ctx.db
    .query("consentRecords")
    .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
    .order("desc")
    .take(OLDER_RECORDS);
  return {
    numbers,
    since: Math.min(...dates),
    all: numbers.length === phones.length,
    own: contact.smsConsent === "revoked" && records.some((record) => record.action === "revoked"),
  };
}

/**
 * Record that a person ticked the texting box on a public form.
 * Stores the exact words they were shown, then marks the contact as textable.
 * Only for the contact that form just made: both forms leave someone already in the contacts as they are.
 *
 * Never for a contact or a number that asked for no texts (the rule on stops, above): the tick is kept, saying it did
 * not count, and the contact is stopped since the day of the stop. Nor for a number another contact has: it is kept the
 * same way, and nobody is marked. The visitor is told nothing of it.
 */
export async function recordSmsConsent(
  ctx: MutationCtx,
  args: {
    org: Doc<"organizations">;
    contactId: Id<"contacts">;
    phone: string;
    source: Extract<ConsentSource, "contact_form" | "open_house">;
    pageUrl?: string;
    userAgent?: string;
  },
) {
  const contact = await ctx.db.get(args.contactId);
  if (!contact || contact.organizationId !== args.org._id) return;
  const given = normalizeUsPhone(args.phone);
  if (given.length < 10) return;

  const now = Date.now();
  const contactStopped = contact.smsConsent === "revoked";
  const numberStopped = await numberStoppedAt(ctx, args.org._id, args.phone);
  const anothers = await anotherHas(ctx, contact, stopKey(args.phone));
  const detail =
    numberStopped !== null ? TICKED_STOPPED_NUMBER : contactStopped ? TICKED_AFTER_STOP : anothers ? TICKED_ANOTHERS_NUMBER : null;
  await ctx.db.insert("consentRecords", {
    organizationId: args.org._id,
    contactId: args.contactId,
    channel: "sms",
    action: "granted",
    source: args.source,
    phone: args.phone,
    disclosure: smsConsentDisclosure(args.org.name),
    disclosureVersion: SMS_CONSENT_VERSION,
    pageUrl: clip(args.pageUrl, 500),
    userAgent: clip(args.userAgent, 500),
    ...(detail ? { detail } : {}),
    createdAt: now,
  });
  const answer = contactStopped
    ? {}
    : numberStopped !== null
      ? { smsConsent: "revoked" as const, smsConsentAt: numberStopped }
      : anothers
        ? {}
        : { smsConsent: "granted" as const, smsConsentAt: now };

  // Consent covers the number the person typed. Only mark the contact as
  // textable when that is the number on file: the agent's saved number may be
  // a different phone the person never agreed on.
  const onFile = [contact.primaryPhone, contact.spousePhone]
    .filter((phone): phone is string => !!phone)
    .map(normalizeUsPhone);
  if (onFile.includes(given)) await ctx.db.patch(args.contactId, answer);
}

/**
 * Record that a person withdrew consent (a STOP reply, or the agent removing
 * it on their behalf) and mark the contact as not textable. The agent does not
 * say which phone it is about, so both of the contact's numbers are stopped; a
 * STOP stops the number it came from (sms.handleInboundSMS keeps that).
 */
export async function revokeSmsConsent(
  ctx: MutationCtx,
  args: {
    contact: Doc<"contacts">;
    source: Extract<ConsentSource, "stop_reply" | "agent_removed">;
    phone?: string;
    detail?: string;
    /** When the request to stop arrived, if it is applied later (the background scan of a STOP). Default: now. */
    at?: number;
  },
) {
  const now = args.at ?? Date.now();
  await ctx.db.insert("consentRecords", {
    organizationId: args.contact.organizationId,
    contactId: args.contact._id,
    channel: "sms",
    action: "revoked",
    source: args.source,
    phone: args.phone,
    detail: clip(args.detail, 500),
    createdAt: now,
  });
  await ctx.db.patch(args.contact._id, { smsConsent: "revoked", smsConsentAt: now });
  if (args.source === "agent_removed") {
    for (const phone of [args.contact.primaryPhone, args.contact.spousePhone]) {
      if (phone) await recordNumberStop(ctx, args.contact.organizationId, phone, "agent_removed", now);
    }
  }
}

/** Why a text to this contact is not allowed, or null when it is. `stopped` is what stoppedNumbers found. */
export function smsBlockReason(
  org: Pick<Doc<"organizations">, "twilio10dlcStatus">,
  contact: Pick<Doc<"contacts">, "smsConsent" | "unsubscribed">,
  stopped: Pick<StoppedNumbers, "own"> | null,
): string | null {
  if (stopped && !stopped.own) {
    return "This number asked to stop texts.";
  }
  if (contact.smsConsent === "revoked") {
    return "This contact asked not to be texted.";
  }
  // Stopping marketing emails stops texts too, but they did not ask that of texts, so say what is true.
  if (contact.unsubscribed) {
    return "Marketing is stopped for this contact, so texts are off too.";
  }
  if (contact.smsConsent !== "granted") {
    return "This contact has not agreed to receive texts yet. For now only someone new to your contacts can agree, by ticking the texting box on your contact form or open house sign-in.";
  }
  if (org.twilio10dlcStatus !== "approved") {
    return "Texting is not available yet.";
  }
  return null;
}
