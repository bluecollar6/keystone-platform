import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { alertOnceADay } from "./dripProcessor";
import { emailServiceReady } from "./lib/marketingReady";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import {
  BACKFILL_BATCH,
  addressStopped,
  EMAIL_NOTE_MAX,
  LINK_RESTART_REFUSAL,
  SPAM_RESTART_REFUSAL,
  agentMayAsk,
  backfillLegacyContact,
  backfillRecord,
  carryEmailStop,
  isOwnRequest,
  SAME_ADDRESS_STOP_NOTE,
  refreshAddressState,
  originalRequest,
  recordEmailRestart,
  recordEmailStop,
  sameAddressContacts,
  standing,
} from "./lib/emailOptOut";
import { bounceFor } from "./lib/emailBounce";
import { logger } from "./lib/logger";
import { incrementUsage } from "./communications";
import { AGAIN_AGENT_MS, linkKeysFromEnv, signAgain } from "./lib/unsubscribeToken";

/** "Ask them to confirm" is sent at most once in this long per contact. */
export const ASK_TO_CONFIRM_EVERY_MS = 30 * 24 * 60 * 60 * 1000;

/** How many first names the confirmation lists of the other contacts that will stop too. */
const NAMES_SHOWN = 3;

/** How many changes the contact page shows in its record. */
const RECORDS_SHOWN = 25;
const RESTART_REASON_MIN = 5;

const recordValidator = v.object({
  _id: v.id("emailOptOutRecords"),
  action: v.union(v.literal("stopped"), v.literal("restarted")),
  source: v.union(v.literal("agent"), v.literal("carried"), v.literal("spam_complaint"), v.literal("link")),
  byName: v.union(v.string(), v.null()),
  note: v.union(v.string(), v.null()),
  createdAt: v.number(),
});

/**
 * Whether a contact asked not to get marketing emails, since when, and the
 * record of every change (newest first). When the stop was carried over from
 * the same address, also the request it came from, so the agent can still show
 * when and how the person asked. Null when the contact is not in this
 * workspace or was deleted. Any member may read it.
 */
export const forContact = query({
  args: { contactId: v.id("contacts") },
  returns: v.union(
    v.null(),
    v.object({
      unsubscribed: v.boolean(),
      since: v.union(v.number(), v.null()),
      // True when the current stop was carried over from the same address, not asked by this person here.
      carried: v.boolean(),
      // True when a spam complaint holds the contact (at its main address, or its own left at an earlier one):
      // marketing emails stay off. A complaint wins over every other stop.
      spam: v.boolean(),
      // When that complaint was made.
      spamAt: v.union(v.number(), v.null()),
      // True when the person's own unsubscribe link holds the stop (at its main address, or one left on the
      // contact from an earlier address): only they can switch emails back on; the agent may ask them to confirm.
      link: v.boolean(),
      // When the link was used (the press, not a later carry), and whether another contact at the main address
      // pressed it (not this one).
      linkAt: v.union(v.number(), v.null()),
      linkByOther: v.boolean(),
      // True when the agent's (or another) stop stands as well as the person's link: a confirmation lifts both.
      alsoStopped: v.boolean(),
      // "Ask them to confirm": whether it can be sent now, and when it was last sent.
      askToConfirm: v.object({ available: v.boolean(), lastAskedAt: v.union(v.number(), v.null()) }),
      // When the current stop was not this person's own (carried over, or another contact's complaint): the
      // request it came from, on another contact in this workspace with the same address. Null otherwise.
      original: v.union(
        v.null(),
        v.object({
          createdAt: v.number(),
          byName: v.union(v.string(), v.null()),
          note: v.union(v.string(), v.null()),
          spam: v.boolean(),
          link: v.boolean(),
        }),
      ),
      // The current stop was copied from another contact's request at the same address (an agent's stop there).
      copied: v.boolean(),
      // Who that request was from, when it was another contact in this workspace (not deleted): their name.
      stoppedBy: v.union(v.string(), v.null()),
      // The note kept with the current stop when it is this contact's own (the agent's "How did they ask?"), and by whom.
      note: v.union(v.string(), v.null()),
      noteBy: v.union(v.string(), v.null()),
      records: v.array(recordValidator),
      // The other contacts in this workspace with the same main email: how many, of those still getting emails
      // (who would stop too) how many and the first names of the first few, and the full names of the first few
      // of all of them (who share the inbox).
      sameAddress: v.object({ count: v.number(), toStop: v.number(), names: v.array(v.string()), sharing: v.array(v.string()) }),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) return null;
    const rows = await ctx.db
      .query("emailOptOutRecords")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .order("desc")
      .take(RECORDS_SHOWN);
    const records = rows
      .filter((row) => row.organizationId === org._id)
      .map((row) => ({
        _id: row._id,
        action: row.action,
        source: row.source,
        byName: row.byName ?? null,
        note: row.note ?? null,
        createdAt: row.createdAt,
      }));
    const unsubscribed = Boolean(contact.unsubscribed);
    const stoppedRow = unsubscribed ? rows.find((row) => row.organizationId === org._id && row.action === "stopped") : undefined;
    const stopped = stoppedRow ? records.find((row) => row._id === stoppedRow._id) : undefined;
    const from = stoppedRow && !isOwnRequest(stoppedRow) ? await originalRequest(ctx, contact, stoppedRow._creationTime) : null;
    const fromContact = from ? await ctx.db.get(from.contactId) : null;
    const stoppedBy = fromContact && fromContact.organizationId === org._id && !fromContact.deletedAt ? fromContact.primaryName.trim() || null : null;
    const own = stoppedRow && isOwnRequest(stoppedRow) && stoppedRow.source === "agent" ? stoppedRow : null;
    const others = await sameAddressContacts(ctx, contact);
    const toStop = others.filter((other) => !other.unsubscribed);
    // The card follows the lock (a complaint wins), not the newest row.
    const state = await standing(ctx, contact);
    const spam = unsubscribed && state.lock === "spam";
    const link = unsubscribed && state.lock === "link";
    const mainSpam = state.main?.spamRow?.createdAt ?? state.ownSpam?.createdAt ?? state.left.spam?.createdAt ?? null;
    const ownPress = state.main?.links.find((row) => row.contactId === contact._id) ?? null;
    const mainPress = ownPress ?? state.main?.linkRow ?? null;
    const lastAskedAt = contact.emailConfirmAskedAt ?? null;
    return {
      unsubscribed,
      since: stopped?.createdAt ?? null,
      carried: stopped?.source === "carried",
      spam,
      spamAt: spam ? mainSpam : null,
      link,
      linkAt: link ? (mainPress?.createdAt ?? state.left.link?.createdAt ?? null) : null,
      linkByOther: link && !ownPress && Boolean(mainPress?.contactId) && mainPress?.contactId !== contact._id,
      alsoStopped: link && state.otherStop,
      askToConfirm: { available: agentMayAsk(contact, state), lastAskedAt },
      original: from
        ? {
            createdAt: from.createdAt,
            byName: from.byName ?? null,
            note: from.note ?? null,
            spam: from.source === "spam_complaint",
            link: from.source === "link",
          }
        : null,
      copied: Boolean(stoppedRow && stoppedRow.source === "agent" && stoppedRow.note === SAME_ADDRESS_STOP_NOTE),
      stoppedBy,
      note: own?.note?.trim() || null,
      noteBy: own?.note?.trim() ? (own.byName ?? null) : null,
      records,
      sameAddress: {
        count: others.length,
        toStop: toStop.length,
        names: toStop.slice(0, NAMES_SHOWN).map((other) => other.primaryName.trim().split(/\s+/)[0]),
        sharing: others.slice(0, NAMES_SHOWN).map((other) => other.primaryName.trim()).filter(Boolean),
      },
    };
  },
});

/** A writer, and a contact of theirs that is not deleted, with the name to record the change under. */
async function writableContact(ctx: MutationCtx, contactId: Id<"contacts">) {
  const { org, identity } = await getWritableOrg(ctx);
  const contact = await ctx.db.get(contactId);
  if (!contact || contact.organizationId !== org._id || contact.deletedAt) throw new Error("Contact not found");
  const member = await getOrgUser(ctx, org._id, identity.subject);
  return { contact, clerkUserId: identity.subject, byName: member?.name ?? identity.name ?? null };
}

/**
 * Record that a contact asked not to get marketing emails. Agents and above.
 * Nothing is sent to them. Stopping twice writes no second row. The request
 * belongs to the address too (it is kept with the address), so every other
 * contact in this workspace with the same main email that still gets emails
 * stops too, each with its own row under the agent's name and a note saying why.
 */
export const stop = mutation({
  args: { contactId: v.id("contacts"), note: v.optional(v.string()) },
  returns: v.object({ already: v.boolean() }),
  handler: async (ctx, args) => {
    const { contact, clerkUserId, byName } = await writableContact(ctx, args.contactId);
    if (contact.unsubscribed) return { already: true };
    await recordEmailStop(ctx, { contact, clerkUserId, byName, note: args.note });
    return { already: false };
  },
});

/**
 * Switch marketing emails back on for this contact only (other contacts with
 * the same address keep their own state), with a written reason kept alongside the
 * name and date. Agents and above. For now the agent may do this, because
 * there is no form yet through which a person can ask to be emailed again and
 * a mistaken stop needs a way back. A stop from a spam complaint is the
 * person's own act, so only they may ask to be emailed again: the agent is
 * refused. (The same will apply to the unsubscribe link once it exists.)
 */
export const restart = mutation({
  args: { contactId: v.id("contacts"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { contact, clerkUserId, byName } = await writableContact(ctx, args.contactId);
    if (!contact.unsubscribed) throw new Error("Emails are already on for this contact");
    // A complaint or the person's link on either of its addresses, or one left on the contact from an earlier address.
    const { lock } = await standing(ctx, contact);
    if (lock === "spam") throw new Error(SPAM_RESTART_REFUSAL);
    if (lock === "link") throw new Error(LINK_RESTART_REFUSAL);
    const reason = args.reason.trim();
    if (reason.length < RESTART_REASON_MIN) throw new Error("Say why you are switching emails back on");
    await recordEmailRestart(ctx, { contact, clerkUserId, byName, note: reason.slice(0, EMAIL_NOTE_MAX) });
    return null;
  },
});

export const CONFIRM_EMAIL_SERVICE_REFUSAL = "The confirmation email cannot be sent yet: the email service is not set up on the server.";

/**
 * "Ask them to confirm": for a contact who unsubscribed with the link, send
 * one email to their current main address with a link to a page where they
 * can press "Email me again". Nothing changes unless they press it. Agents
 * and above; at most once per 30 days per contact; counted toward the
 * workspace's email usage; refused while that address is bounced, for a spam
 * complaint, and when only an agent's stop stands (the agent can switch that
 * back on). When the agent's stop stands with the person's link, their press
 * lifts both: the agent asking is the agent lifting their own stop.
 */
export const askToConfirm = mutation({
  args: { contactId: v.id("contacts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { contact } = await writableContact(ctx, args.contactId);
    const state = await standing(ctx, contact);
    if (state.lock === "spam") throw new Error(SPAM_RESTART_REFUSAL);
    // The person's link holds the stop. An agent's own stop standing with it is lifted too when they confirm:
    // the agent asking is the agent lifting their own stop.
    const newest = state.newest;
    if (!agentMayAsk(contact, state) || !newest) {
      throw new Error("Only someone who unsubscribed with the link in an email can be asked to confirm.");
    }
    const address = contact.primaryEmail?.trim().toLowerCase();
    if (!address) throw new Error("This contact has no email address to ask.");
    if (bounceFor(contact, address)) throw new Error("Emails to this address bounced, so it cannot be asked. Change the address first.");
    const now = Date.now();
    if (contact.emailConfirmAskedAt && now - contact.emailConfirmAskedAt < ASK_TO_CONFIRM_EVERY_MS) {
      const next = new Date(contact.emailConfirmAskedAt + ASK_TO_CONFIRM_EVERY_MS).toLocaleDateString("en-US", {
        month: "short", day: "numeric", year: "numeric",
      });
      throw new Error(`They were asked recently. You can ask again on ${next}.`);
    }
    const keys = await linkKeysFromEnv();
    if (!keys) throw new Error("The confirmation email cannot be sent yet: the unsubscribe link is not set up on the server.");
    // Before anything is locked or counted: with no email service the email could never go.
    if (!emailServiceReady()) throw new Error(CONFIRM_EMAIL_SERVICE_REFUSAL);
    const againToken = await signAgain(keys, {
      kind: "agent",
      contactId: contact._id,
      stopId: newest._id,
      address,
      expiresAt: now + AGAIN_AGENT_MS,
    });
    await ctx.db.patch(contact._id, { emailConfirmAskedAt: now });
    await incrementUsage(ctx.db, contact.organizationId, "email", 1);
    await ctx.scheduler.runAfter(0, internal.unsubscribeActions.sendAgainEmail, {
      organizationId: contact.organizationId,
      contactId: contact._id,
      to: address,
      againToken,
    });
    return null;
  },
});

/** Contacts read per transaction by the backfill's check of email addresses. */
const EMAIL_CHECK_BATCH = 200;

/** Why the backfill will not start while older contacts' emails are not yet trimmed and lower-cased. */
export const BACKFILL_NEEDS_NORMALIZED_EMAILS =
  'Not started: some contacts have an email address that is not yet trimmed and lower-cased, so the backfill could not see who shares an address. Run contacts:normalizeLegacyEmails with {"cursor":null} (passing the returned cursor until isDone is true) first, then start this backfill again.';

/**
 * One-off, after the release that keeps decisions per email address, in four
 * phases. "emails": every contact is read, EMAIL_CHECK_BATCH per transaction,
 * and the backfill refuses to go on (logged, and returned as `refused`) if any
 * contact's email is not yet trimmed and lower-cased: the next phases find who
 * holds an address by its exact form (run contacts:normalizeLegacyEmails
 * first). Then "records": every existing record gets the address(es) it was
 * about (see recordAddresses in lib/emailOptOut) and each gets the matching
 * decision at the record's own time; "contacts": every contact with the flag
 * set and no record at all gets a stop row and its address an agent's stop;
 * "states": every address with decisions gets its current-state row. Works
 * through its batches and schedules the next itself; start it with
 * {"phase":"emails","cursor":null}. The records phase starts only from a
 * finished check. Safe to run again: rows that already name their address,
 * flagged contacts with a record, and states already right are skipped.
 */
export const backfillAddressDecisions = internalMutation({
  args: {
    phase: v.union(v.literal("emails"), v.literal("records"), v.literal("contacts"), v.literal("states")),
    cursor: v.union(v.string(), v.null()),
    // Set by the check when it finished with every email in order.
    checked: v.optional(v.boolean()),
  },
  returns: v.object({ phase: v.string(), done: v.number(), isDone: v.boolean(), refused: v.optional(v.string()) }),
  handler: async (ctx, args) => {
    if (args.phase === "records" && args.cursor === null && !args.checked) {
      const refused = 'Start with {"phase":"emails","cursor":null}: the contacts\' emails are checked first.';
      logger.error(`backfillAddressDecisions: ${refused}`);
      return { phase: args.phase, done: 0, isDone: true, refused };
    }
    let done = 0;
    let page;
    if (args.phase === "emails") {
      page = await ctx.db.query("contacts").paginate({ cursor: args.cursor, numItems: EMAIL_CHECK_BATCH });
      const unnormalized = page.page.filter((contact) => contact.primaryEmail?.trim().toLowerCase() !== contact.primaryEmail);
      if (unnormalized.length > 0) {
        logger.error(`backfillAddressDecisions: ${BACKFILL_NEEDS_NORMALIZED_EMAILS} (${unnormalized.length} found in this batch)`);
        return { phase: args.phase, done: 0, isDone: true, refused: BACKFILL_NEEDS_NORMALIZED_EMAILS };
      }
      done = page.page.length;
    } else if (args.phase === "records") {
      page = await ctx.db.query("emailOptOutRecords").paginate({ cursor: args.cursor, numItems: BACKFILL_BATCH });
      for (const row of page.page) if (await backfillRecord(ctx, row)) done++;
    } else if (args.phase === "contacts") {
      page = await ctx.db.query("contacts").paginate({ cursor: args.cursor, numItems: BACKFILL_BATCH });
      for (const contact of page.page) if (await backfillLegacyContact(ctx, contact)) done++;
    } else {
      page = await ctx.db.query("emailAddressDecisions").paginate({ cursor: args.cursor, numItems: BACKFILL_BATCH });
      for (const row of page.page) if (await refreshAddressState(ctx, row.organizationId, row.address)) done++;
    }
    const finished = page.isDone && args.phase === "states";
    if (!finished) {
      const following = ({ emails: "records", records: "contacts", contacts: "states", states: "states" } as const)[args.phase];
      const next = page.isDone
        ? { phase: following, cursor: null, ...(args.phase === "emails" ? { checked: true } : {}) }
        : { phase: args.phase, cursor: page.continueCursor };
      await ctx.scheduler.runAfter(0, internal.emailOptOut.backfillAddressDecisions, next);
    }
    logger.info(`backfillAddressDecisions ${args.phase}: ${done} of ${page.page.length} ${args.phase === "emails" ? "checked" : "filled"}`);
    return { phase: args.phase, done, isDone: finished };
  },
});

/** Contacts carried per batch when a send finds stops the flags missed. */
const SEND_CARRY_BATCH = 25;

/**
 * A send found contacts whose flag says they get emails while their main address reads stopped (the send left
 * them out). Each is carried (carryEmailStop) so the stop is recorded, the flag set and the card tells the truth.
 * Batches of SEND_CARRY_BATCH, scheduling the rest. After the last batch, when any were stopped, the agent gets
 * one alert for the whole send (how many, and up to STOPPED_NAMES_SHOWN names), as their cards had said those
 * contacts get emails. Returns the contacts of this batch that read unsubscribed after the carry (a drip ends
 * the enrollment only for those).
 */
export const carryStopsFoundAtSend = internalMutation({
  args: {
    contactIds: v.array(v.id("contacts")),
    send: v.union(v.literal("newsletter"), v.literal("drip")),
    // Carried over from earlier batches of the same send.
    stoppedSoFar: v.optional(v.object({ count: v.number(), names: v.array(v.string()), first: v.optional(v.id("contacts")) })),
    // The send's workspace: taken from its first contact, and passed on to the later batches.
    organizationId: v.optional(v.id("organizations")),
  },
  returns: v.array(v.id("contacts")),
  handler: async (ctx, args) => {
    const now = args.contactIds.slice(0, SEND_CARRY_BATCH);
    const rest = args.contactIds.slice(SEND_CARRY_BATCH);
    const stopped = { count: 0, names: [] as string[], first: undefined as Id<"contacts"> | undefined, ...args.stoppedSoFar };
    const unsubscribed: Id<"contacts">[] = [];
    // One send is one workspace: a contact from any other is skipped (and logged), never carried or named.
    let organizationId: Id<"organizations"> | null = args.organizationId ?? null;
    for (const contactId of now) {
      const before = await ctx.db.get(contactId);
      if (!before) continue;
      organizationId ??= before.organizationId;
      if (before.organizationId !== organizationId) {
        logger.error(`carryStopsFoundAtSend: contact ${contactId} is not in the send's workspace; skipped`);
        continue;
      }
      // Only the address's own stop: the send found it reads stopped.
      const carried = await carryEmailStop(ctx, contactId, null, { newAtAddress: false });
      const contact = await ctx.db.get(contactId);
      if (contact?.unsubscribed) unsubscribed.push(contactId);
      if (!carried || !contact) continue;
      stopped.count++;
      stopped.first ??= contactId;
      if (stopped.names.length < STOPPED_NAMES_SHOWN) stopped.names.push(contact.primaryName);
    }
    if (rest.length > 0) {
      await ctx.scheduler.runAfter(0, internal.emailOptOut.carryStopsFoundAtSend, {
        contactIds: rest,
        send: args.send,
        stoppedSoFar: stopped,
        ...(organizationId ? { organizationId } : {}),
      });
    } else if (stopped.count > 0 && stopped.first) {
      const first = await ctx.db.get(stopped.first);
      if (organizationId) await alertOnceADay(ctx, organizationId, stoppedAtSendAlert(args.send, stopped.count, stopped.names, first), stopped.count === 1 ? stopped.first : undefined);
    }
    if (stopped.count > 0) logger.warn(`A send found contact(s) whose address reads stopped while the contact did not: ${stopped.count} now recorded as stopped`);
    return unsubscribed;
  },
});

/** Names listed in the alert when a send stopped contacts. */
const STOPPED_NAMES_SHOWN = 5;

/** The alert when a send found contacts whose address had asked not to get emails while their cards said they did. */
export function stoppedAtSendAlert(send: "newsletter" | "drip", count: number, names: string[], first: Doc<"contacts"> | null): string {
  const what = send === "newsletter" ? "a newsletter" : "a follow-up email";
  if (count === 1) {
    const address = first?.primaryEmail?.trim().toLowerCase() ?? "their email address";
    return `${names[0]} was left out of ${what} because ${address} asked not to get emails; their record now shows that.`;
  }
  const more = count > names.length ? `, and ${count - names.length} more` : "";
  return `${count} contacts were left out of ${what} because their email addresses asked not to get emails: ${names.join(", ")}${more}. Their records now show that.`;
}

/** Whether an email address reads stopped in a workspace: one-to-one email refuses to copy it in. */
export const addressReadsStopped = internalQuery({
  args: { organizationId: v.id("organizations"), address: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => await addressStopped(ctx, args.organizationId, args.address),
});
