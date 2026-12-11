import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { logger } from "./lib/logger";
import type { Doc, Id } from "./_generated/dataModel";
import { alertOnceADay } from "./dripProcessor";
import { isExtensionOf, recordNumberStop, revokeSmsConsent, smsBlockReason, stoppedNumbers } from "./lib/smsConsent";
import { NOT_US_NUMBER, TEXT_DAY_MS, TEXTS_A_DAY, textRefusal, usNumber } from "./lib/textHours";
import { markContacted } from "./lib/lastContacted";
import { acceptWebhook } from "./lib/webhookReceipt";
import { isStopMessage, normalizeUsPhone } from "../src/lib/sms-consent";

/**
 * Get an org's phone number (internal query).
 */
export const getOrgPhoneNumber = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    // One number per org for now, stored on the org when it is purchased.
    const org = await ctx.db.get(args.organizationId);
    return org?.twilioPhoneNumber ?? null;
  },
});

/** For the send: the contact's phones that asked for no texts, wherever in the workspace they asked it. */
export const stoppedOnContact = internalQuery({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    return contact ? await stoppedNumbers(ctx, contact) : null;
  },
});

/** The most old rows cleared at one send, so each stays one small write. */
const OLD_SENDS_CLEARED = 20;

/**
 * The last word before a text goes, in one transaction: their agreement and any STOP are read afresh, then the hours
 * where they are, then how many that number has had in 24 hours (lib/textHours). Refused, it throws the words and, when
 * waiting helps, the time (`{ message, nextAt }`). Allowed, the text takes its place in the count before it is sent, so
 * two at the same moment can never share the last one. A place only counts toward the limit: it allows nothing.
 */
export const reserveText = internalMutation({
  args: { organizationId: v.id("organizations"), contactId: v.id("contacts"), to: v.string() },
  // `to`: the number that was judged and counted, and the only one that may be texted on this place.
  returns: v.object({ place: v.id("smsSends"), to: v.string() }),
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    const contact = await ctx.db.get(args.contactId);
    if (!org || !contact || contact.organizationId !== org._id || contact.deletedAt) {
      throw new ConvexError("This person is no longer in your contacts, so this was not sent.");
    }
    // From here on the phone as the contact has it, "+" and all, never as the caller wrote it.
    const asked = normalizeUsPhone(args.to);
    const phone = [contact.primaryPhone, contact.spousePhone].find((one) => one && asked && normalizeUsPhone(one) === asked);
    if (!phone) throw new ConvexError("That number is no longer on this contact, so this was not sent.");
    const blocked = smsBlockReason(org, contact, await stoppedNumbers(ctx, contact));
    if (blocked) throw new ConvexError(blocked);

    const now = Date.now();
    const number = usNumber(phone);
    const phoneKey = number.ok ? number.digits : "";
    const recent = await ctx.db
      .query("smsSends")
      .withIndex("by_organizationId_and_phoneKey_and_sentAt", (q) =>
        q.eq("organizationId", org._id).eq("phoneKey", phoneKey).gt("sentAt", now - TEXT_DAY_MS),
      )
      .order("desc")
      .take(TEXTS_A_DAY);
    const refusal = textRefusal({ phone, address: contact.mailingAddress, sentAt: recent.map((row) => row.sentAt) }, now);
    if (refusal) throw new ConvexError(refusal);
    // textRefusal refuses these too; said again so that no text can ever go without ten judged digits.
    if (!number.ok) throw new ConvexError(NOT_US_NUMBER);

    const old = await ctx.db
      .query("smsSends")
      .withIndex("by_organizationId_and_phoneKey_and_sentAt", (q) =>
        q.eq("organizationId", org._id).eq("phoneKey", phoneKey).lt("sentAt", now - 2 * TEXT_DAY_MS),
      )
      .take(OLD_SENDS_CLEARED);
    for (const row of old) await ctx.db.delete(row._id);
    const place = await ctx.db.insert("smsSends", { organizationId: org._id, phoneKey, sentAt: now });
    return { place, to: `+1${number.digits}` };
  },
});

export const TEXTS_NOT_WORKING_ALERT = "A text could not be sent because texting is not working right now. That is ours to fix, not yours.";
const numberRefusedAlert = (name: string) => `A text to ${name} did not go: the phone network refused their number. Check it on their contact page.`;

/**
 * A text that certainly did not go: it gives its place back, and the workspace is told, once a day for the same thing.
 * `fault`: the number's or ours. A text that was too long is "none": the person writing is told at once, and nobody has
 * anything to fix. One to a number that asked for no texts goes to textStopped instead.
 */
export const textRefused = internalMutation({
  args: { place: v.id("smsSends"), contactId: v.id("contacts"), fault: v.union(v.literal("number"), v.literal("ours"), v.literal("none")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.place);
    if (!row) return null;
    await ctx.db.delete(row._id);
    if (args.fault === "ours") await alertOnceADay(ctx, row.organizationId, TEXTS_NOT_WORKING_ALERT);
    const contact = args.fault === "number" ? await ctx.db.get(args.contactId) : null;
    if (contact && contact.organizationId === row.organizationId) {
      await alertOnceADay(ctx, row.organizationId, numberRefusedAlert(contact.primaryName), contact._id);
    }
    return null;
  },
});

/** On the record of a stop that came as a refused send, not as a message from the person. */
export const NETWORK_STOP = "The phone network says this number asked to stop texts.";

/**
 * The phone network refused a text because its number asked this workspace's number for no texts: a STOP that never
 * reached us. It is kept just as one that did (applyStop), but no message is made up for the Timeline. The workspace
 * and the number are those reserveText judged, read from the place. `mayHaveGone`: an earlier try of the same text had no
 * clear answer, so it keeps its place in the count.
 */
export const textStopped = internalMutation({
  args: { place: v.id("smsSends"), mayHaveGone: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.place);
    if (!row) return null;
    if (!args.mayHaveGone) await ctx.db.delete(row._id);
    const said: InboundText = { from: `+1${row.phoneKey}`, body: NETWORK_STOP, twilioSid: "", receivedAt: Date.now() };
    await applyStop(ctx, row.organizationId, row.phoneKey, said, false);
    return null;
  },
});

/**
 * Update org with Twilio sub-account SID.
 */
export const updateOrgTwilio = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    twilioSubAccountSid: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.organizationId, {
      twilioSubAccountSid: args.twilioSubAccountSid,
    });
  },
});

/**
 * Store purchased phone number.
 */
export const storePhoneNumber = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    phoneNumber: v.string(),
    twilioPhoneSid: v.string(),
  },
  handler: async (ctx, args) => {
    // One number per org for now.
    // TODO: Move to a dedicated phoneNumbers table if multi-number needed
    await ctx.db.patch(args.organizationId, {
      twilioPhoneNumber: args.phoneNumber,
      twilioPhoneSid: args.twilioPhoneSid,
    });
  },
});

/** Contacts read per match key while a text is handled (the background scan finds any beyond these). */
const KEYED_READ = 100;
/** One page of the background scan: at most this many contacts, and at most this many bytes read. */
const SCAN_PAGE_ROWS = 1000;
const SCAN_PAGE_BYTES = 4 * 1024 * 1024;
/** A scan whose row has not moved for this long is taken to have stalled, and is resumed. */
export const TEXT_SCAN_STUCK_MS = 5 * 60 * 1000;
/** Times a stalled scan is resumed (every 10 minutes, so about an hour) before the agent is told it failed. */
export const TEXT_SCAN_MAX_RESUMES = 6;
/** How long a failed scan's row, with the number and the message, is kept. */
export const FAILED_TEXT_SCAN_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

type InboundText = { from: string; body: string; twilioSid: string; receivedAt: number };

/** The phone on file is the number that texted, as texting compares numbers. */
function isSameNumber(sender: string, phone?: string): boolean {
  return !!phone && normalizeUsPhone(phone) === sender;
}

const oldestFirst = (contacts: Doc<"contacts">[]) =>
  [...new Map(contacts.map((contact) => [contact._id, contact])).values()].sort((a, b) => a._creationTime - b._creationTime);

/**
 * The living contacts in this workspace whose main or spouse phone is the number
 * that texted, found by their stored match keys and checked against the phone
 * itself (a stale key never matches). With extensions, also those whose phone
 * is that number with more after it. Oldest first.
 */
async function contactsByKey(ctx: MutationCtx, organizationId: Id<"organizations">, sender: string, withExtensions: boolean) {
  const found: Doc<"contacts">[] = [];
  const primary = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_and_deletedAt_and_phoneKey", (q) => q.eq("organizationId", organizationId).eq("deletedAt", undefined).eq("phoneKey", sender))
    .take(KEYED_READ);
  const spouse = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_and_deletedAt_and_spousePhoneKey", (q) =>
      q.eq("organizationId", organizationId).eq("deletedAt", undefined).eq("spousePhoneKey", sender),
    )
    .take(KEYED_READ);
  found.push(...primary.filter((c) => isSameNumber(sender, c.primaryPhone)), ...spouse.filter((c) => isSameNumber(sender, c.spousePhone)));
  const exact = oldestFirst(found);
  if (!withExtensions || sender.length !== 10) return { exact, extension: [] as Doc<"contacts">[] };

  // Keys that begin with the number and go on: ":" sorts just after "9", so [prefix, prefix + ":") is every
  // key that starts with the prefix, and "greater than" leaves out the exact number itself.
  const longer: Doc<"contacts">[] = [];
  for (const prefix of [sender, `1${sender}`]) {
    const byPrimary = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_phoneKey", (q) =>
        q.eq("organizationId", organizationId).eq("deletedAt", undefined).gt("phoneKey", prefix).lt("phoneKey", `${prefix}:`),
      )
      .take(KEYED_READ);
    const bySpouse = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_spousePhoneKey", (q) =>
        q.eq("organizationId", organizationId).eq("deletedAt", undefined).gt("spousePhoneKey", prefix).lt("spousePhoneKey", `${prefix}:`),
      )
      .take(KEYED_READ);
    longer.push(...byPrimary.filter((c) => isExtensionOf(sender, c.primaryPhone)), ...bySpouse.filter((c) => isExtensionOf(sender, c.spousePhone)));
  }
  return { exact, extension: oldestFirst(longer).filter((c) => !exact.some((e) => e._id === c._id)) };
}

/** The text as the agent sees it: one message on the contact, "Last contacted" moved, and an alert. */
async function recordText(ctx: MutationCtx, contact: Doc<"contacts">, text: InboundText) {
  await ctx.db.insert("communications", {
    organizationId: contact.organizationId,
    contactId: contact._id,
    channel: "sms",
    direction: "inbound",
    body: text.body,
    status: "delivered",
    externalId: text.twilioSid,
    createdAt: text.receivedAt,
  });
  await markContacted(ctx, contact.organizationId, contact._id, text.receivedAt);
  const preview = text.body.length > 50 ? text.body.substring(0, 50) + "..." : text.body;
  await ctx.db.insert("alerts", {
    organizationId: contact.organizationId,
    contactId: contact._id,
    type: "activity",
    message: `New text from ${contact.primaryName}: ${preview}`,
    isRead: false,
    createdAt: Date.now(),
  });
}

/** Start the background look through every contact, a page at a time; its first page is scheduled with it. */
async function startScan(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  sender: string,
  kind: "stop" | "reply",
  text: InboundText,
  messageRecorded: boolean,
) {
  const scanId = await ctx.db.insert("textScans", {
    organizationId,
    sender,
    kind,
    ...text,
    messageRecorded,
    revokedByScan: 0,
    cursor: null,
    updatedAt: Date.now(),
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.sms.continueTextScan, { scanId, cursor: null });
}

/**
 * A number asked this workspace for no texts. `sender` is its digits, and it and the workspace have been checked by the
 * caller. `isMessage`: the person's own text, to be put on the Timeline; when it is not, nothing is.
 */
async function applyStop(ctx: MutationCtx, organizationId: Id<"organizations">, sender: string, text: InboundText, isMessage: boolean) {
  const { exact, extension } = await contactsByKey(ctx, organizationId, sender, true);
  // Kept for the number itself first, whether or not a contact has it: no later form turns it back on.
  await recordNumberStop(ctx, organizationId, text.from, "stop_reply", text.receivedAt);
  // A STOP reply withdraws texting consent, and is kept as a record.
  for (const contact of [...exact, ...extension]) {
    await revokeSmsConsent(ctx, { contact, source: "stop_reply", phone: text.from, detail: text.body });
    logger.info(`Contact ${contact.primaryName} opted out of texts via STOP keyword`);
  }
  if (isMessage && exact[0]) await recordText(ctx, exact[0], text);
  // Always: a contact on this number whose keys are missing or stale must be stopped too.
  await startScan(ctx, organizationId, sender, "stop", text, !isMessage || exact.length > 0);
}

/**
 * Handle inbound SMS: match to contact, create record, alert agent.
 *
 * A STOP is kept for the number itself (smsStops), even when no contact has it, and
 * turns texting off for every living contact in the workspace with that
 * number (main or spouse phone, or that number with an extension), each with its
 * own consent record. Contacts are found at once by their stored match keys; a
 * background scan then looks through every contact as well, so one whose keys are
 * missing or stale (saved before contacts:backfillNameKeys finished) is stopped
 * too, within a few minutes. The message and the agent's alert go once, on the
 * oldest contact found at once with exactly that number (until the keys are filled,
 * that can be a newer contact than an older one without keys), or, if none, on the
 * oldest the scan finds.
 *
 * An ordinary reply goes on the oldest contact with exactly that number found by
 * key; when none has it as a key, the background scan files it on the oldest
 * contact with that number, a moment later.
 */
export const handleInboundSMS = internalMutation({
  args: {
    from: v.string(),
    to: v.string(),
    body: v.string(),
    twilioSid: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // Twilio can send the same message again (a retry); it is applied once. Kept in this same transaction, so
    // a first attempt that failed leaves no receipt and its retry is handled in full.
    if (!(await acceptWebhook(ctx, "twilio", args.twilioSid))) {
      logger.info(`Inbound SMS ${args.twilioSid} was already handled, skipping the repeat`);
      return null;
    }

    // The number that was texted tells us whose customer this is. Only that
    // organization's contacts are searched: a reply to one agent must never
    // touch another agent's contact.
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_twilioPhoneNumber", (q) => q.eq("twilioPhoneNumber", args.to))
      .first();
    if (!org) {
      logger.info(`Inbound SMS to unknown number ${args.to}, skipping`);
      return null;
    }

    const sender = normalizeUsPhone(args.from);
    if (!sender) {
      logger.info(`Inbound SMS from unknown number ${args.from}, skipping`);
      return null;
    }
    const text: InboundText = { from: args.from, body: args.body, twilioSid: args.twilioSid, receivedAt: Date.now() };
    if (isStopMessage(args.body)) {
      await applyStop(ctx, org._id, sender, text, true);
      return null;
    }

    const { exact } = await contactsByKey(ctx, org._id, sender, false);
    if (exact[0]) {
      await recordText(ctx, exact[0], text);
      return null;
    }
    // No contact has this number as a key: look through them all, so a reply from a contact saved before the
    // keys still reaches the agent.
    await startScan(ctx, org._id, sender, "reply", text, false);
    return null;
  },
});

/**
 * One page of the background scan for a text. A STOP stops every living contact
 * on that number (or that number with an extension) not already stopped; a reply
 * is filed on the oldest contact with exactly that number. The next page is
 * scheduled in the same transaction, so a page and its continuation commit
 * together; the scan's row is deleted when it is done.
 */
export const continueTextScan = internalMutation({
  args: { scanId: v.id("textScans"), cursor: v.union(v.null(), v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const scan = await ctx.db.get(args.scanId);
    // Done already, or another run of this scan (one resumed after stalling) has moved past this page.
    if (!scan || scan.cursor !== args.cursor) return null;
    const text: InboundText = { from: scan.from, body: scan.body, twilioSid: scan.twilioSid, receivedAt: scan.receivedAt };
    const page = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", scan.organizationId))
      .paginate({ cursor: scan.cursor, numItems: SCAN_PAGE_ROWS, maximumBytesRead: SCAN_PAGE_BYTES });

    let messageRecorded = scan.messageRecorded;
    let revokedByScan = scan.revokedByScan;
    for (const contact of page.page) {
      if (contact.deletedAt) continue;
      const exact = isSameNumber(scan.sender, contact.primaryPhone) || isSameNumber(scan.sender, contact.spousePhone);
      if (scan.kind === "reply") {
        // Contacts come oldest first, so the first with exactly this number is the oldest.
        if (!exact) continue;
        await recordText(ctx, contact, text);
        await ctx.db.delete(scan._id);
        return null;
      }
      const extension = !exact && (isExtensionOf(scan.sender, contact.primaryPhone) || isExtensionOf(scan.sender, contact.spousePhone));
      // Someone marked as agreed after the STOP arrived is stopped too (the rule on stops, lib/smsConsent).
      if ((exact || extension) && contact.smsConsent !== "revoked") {
        // Recorded at the time the STOP arrived, not when the scan reached this contact.
        await revokeSmsConsent(ctx, { contact, source: "stop_reply", phone: scan.from, detail: scan.body, at: scan.receivedAt });
        revokedByScan++;
      }
      if (exact && !messageRecorded) {
        await recordText(ctx, contact, text);
        messageRecorded = true;
      }
    }

    if (page.isDone) {
      if (revokedByScan > 0) {
        logger.warn(`A STOP reached ${revokedByScan} contact(s) only by looking through every contact: their phone match keys are missing or out of date (run contacts:backfillNameKeys)`, {
          organizationId: scan.organizationId,
        });
      }
      if (!messageRecorded) logger.info(`Inbound SMS from unknown number ${scan.from}, skipping`);
      await ctx.db.delete(scan._id);
      return null;
    }
    await ctx.db.patch(scan._id, { cursor: page.continueCursor, messageRecorded, revokedByScan, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.sms.continueTextScan, { scanId: scan._id, cursor: page.continueCursor });
    return null;
  },
});

/** What the agent is told when a scan has failed for good. */
export function failedTextScanMessage(scan: Pick<Doc<"textScans">, "kind" | "from" | "body">): string {
  if (scan.kind === "stop") return `A STOP from ${scan.from} could not be fully applied. Do not text that number.`;
  const characters = Array.from(scan.body);
  const shown = characters.length > 80 ? `${characters.slice(0, 80).join("")}…` : scan.body;
  return `A text from ${scan.from} could not be filed: “${shown}”`;
}

/**
 * Cron: resume any text scan that has stalled (a page that failed, or a
 * deployment that stopped it), from the page it had reached. Logged as an
 * error, since a STOP may be waiting on it. After TEXT_SCAN_MAX_RESUMES tries
 * it is given up: the agent gets an alert, it is logged once, and the row is
 * marked failed so it is not tried again (and is deleted after 30 days).
 */
export const resumeStuckTextScans = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const stuck = await ctx.db
      .query("textScans")
      .withIndex("by_status_and_updatedAt", (q) => q.eq("status", undefined).lt("updatedAt", now - TEXT_SCAN_STUCK_MS))
      .take(50);
    for (const scan of stuck) {
      if (scan.attempts >= TEXT_SCAN_MAX_RESUMES) {
        logger.error("A text scan kept failing and was given up; the agent has been alerted", {
          scanId: scan._id,
          organizationId: scan.organizationId,
          kind: scan.kind,
          attempts: scan.attempts,
        });
        await ctx.db.insert("alerts", {
          organizationId: scan.organizationId,
          type: "system",
          message: failedTextScanMessage(scan),
          isRead: false,
          createdAt: now,
        });
        await ctx.db.patch(scan._id, { status: "failed", updatedAt: now });
        continue;
      }
      logger.error("A text scan stalled and is being resumed", {
        scanId: scan._id,
        organizationId: scan.organizationId,
        kind: scan.kind,
        attempts: scan.attempts + 1,
      });
      await ctx.db.patch(scan._id, { updatedAt: now, attempts: scan.attempts + 1 });
      await ctx.scheduler.runAfter(0, internal.sms.continueTextScan, { scanId: scan._id, cursor: scan.cursor });
    }
    return null;
  },
});

/** Cron: delete failed text scans older than 30 days, so the number and the message are not kept for good. */
export const pruneFailedTextScans = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("textScans")
      .withIndex("by_status_and_updatedAt", (q) => q.eq("status", "failed").lt("updatedAt", Date.now() - FAILED_TEXT_SCAN_KEEP_MS))
      .take(100);
    for (const scan of old) await ctx.db.delete(scan._id);
    if (old.length === 100) await ctx.scheduler.runAfter(0, internal.sms.pruneFailedTextScans, {});
    return null;
  },
});
