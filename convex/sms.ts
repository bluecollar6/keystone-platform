import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { logger } from "./lib/logger";
import type { Doc, Id } from "./_generated/dataModel";
import { revokeSmsConsent } from "./lib/smsConsent";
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

type InboundText = { from: string; body: string; twilioSid: string; receivedAt: number };

/** The phone on file is the number that texted, as texting compares numbers. */
function isSameNumber(sender: string, phone?: string): boolean {
  return !!phone && normalizeUsPhone(phone) === sender;
}

/**
 * The phone on file is the number that texted with more after it, such as an
 * extension ("239-555-0101 x12"), with or without a leading 1. Only for a US
 * number (10 digits), and only ever used to stop texts, never to file a message.
 */
function isExtensionOf(sender: string, phone?: string): boolean {
  if (!phone || sender.length !== 10) return false;
  const digits = normalizeUsPhone(phone);
  return (digits.length > 10 && digits.startsWith(sender)) || (digits.length > 11 && digits.startsWith(`1${sender}`));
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
 * Handle inbound SMS: match to contact, create record, alert agent.
 *
 * A STOP turns texting off for every living contact in the workspace with that
 * number (main or spouse phone, or that number with an extension), each with its
 * own consent record. The message and the agent's alert go once, on the oldest
 * contact with exactly that number. A background scan then looks through every
 * contact as well, so one whose match keys are missing or stale is still reached.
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
    const stop = isStopMessage(args.body);
    const { exact, extension } = await contactsByKey(ctx, org._id, sender, stop);

    if (stop) {
      // A STOP reply withdraws texting consent, and is kept as a record.
      for (const contact of [...exact, ...extension]) {
        await revokeSmsConsent(ctx, { contact, source: "stop_reply", phone: args.from, detail: args.body });
        logger.info(`Contact ${contact.primaryName} opted out of texts via STOP keyword`);
      }
      if (exact[0]) await recordText(ctx, exact[0], text);
      // Always: a contact on this number whose keys are missing or stale must be stopped too.
      await startScan(ctx, org._id, sender, "stop", text, exact.length > 0);
      return null;
    }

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
      if ((exact || extension) && contact.smsConsent !== "revoked") {
        await revokeSmsConsent(ctx, { contact, source: "stop_reply", phone: scan.from, detail: scan.body });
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

/**
 * Cron: resume any text scan that has stalled (a page that failed, or a
 * deployment that stopped it), from the page it had reached. Logged as an
 * error, since a STOP may be waiting on it.
 */
export const resumeStuckTextScans = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const stuck = await ctx.db
      .query("textScans")
      .withIndex("by_updatedAt", (q) => q.lt("updatedAt", now - TEXT_SCAN_STUCK_MS))
      .take(50);
    for (const scan of stuck) {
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
