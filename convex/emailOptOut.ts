import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import {
  EMAIL_NOTE_MAX,
  SAME_ADDRESS_STOP_NOTE,
  SPAM_RESTART_REFUSAL,
  isOwnRequest,
  originalRequest,
  recordEmailRestart,
  recordEmailStop,
  sameAddressContacts,
  spamLocked,
} from "./lib/emailOptOut";

/** How many first names the confirmation lists of the other contacts that will stop too. */
const NAMES_SHOWN = 3;

/** How many changes the contact page shows in its record. */
const RECORDS_SHOWN = 25;
const RESTART_REASON_MIN = 5;

const recordValidator = v.object({
  _id: v.id("emailOptOutRecords"),
  action: v.union(v.literal("stopped"), v.literal("restarted")),
  source: v.union(v.literal("agent"), v.literal("carried"), v.literal("spam_complaint")),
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
      // True when the current stop is a spam complaint (its own or carried): marketing emails stay off.
      spam: v.boolean(),
      // When the current stop was not this person's own (carried over, or another contact's complaint): the
      // request it came from, on another contact in this workspace with the same address. Null otherwise.
      original: v.union(
        v.null(),
        v.object({
          createdAt: v.number(),
          byName: v.union(v.string(), v.null()),
          note: v.union(v.string(), v.null()),
          spam: v.boolean(),
        }),
      ),
      records: v.array(recordValidator),
      // The other contacts in this workspace with the same main email: how many, and of those still getting
      // emails (who would stop too) how many and the first names of the first few.
      sameAddress: v.object({ count: v.number(), toStop: v.number(), names: v.array(v.string()) }),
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
    const others = await sameAddressContacts(ctx, contact);
    const toStop = others.filter((other) => !other.unsubscribed);
    return {
      unsubscribed,
      since: stopped?.createdAt ?? null,
      carried: stopped?.source === "carried",
      spam: stopped?.source === "spam_complaint",
      original: from
        ? { createdAt: from.createdAt, byName: from.byName ?? null, note: from.note ?? null, spam: from.source === "spam_complaint" }
        : null,
      records,
      sameAddress: {
        count: others.length,
        toStop: toStop.length,
        names: toStop.slice(0, NAMES_SHOWN).map((other) => other.primaryName.trim().split(/\s+/)[0]),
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
 * belongs to the address, so every other contact in this workspace with the
 * same main email that still gets emails stops too, each with its own row
 * under the agent's name and a note saying why.
 */
export const stop = mutation({
  args: { contactId: v.id("contacts"), note: v.optional(v.string()) },
  returns: v.object({ already: v.boolean() }),
  handler: async (ctx, args) => {
    const { contact, clerkUserId, byName } = await writableContact(ctx, args.contactId);
    if (contact.unsubscribed) return { already: true };
    await recordEmailStop(ctx, { contact, clerkUserId, byName, note: args.note });
    for (const other of await sameAddressContacts(ctx, contact)) {
      if (!other.unsubscribed) await recordEmailStop(ctx, { contact: other, clerkUserId, byName, note: SAME_ADDRESS_STOP_NOTE });
    }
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
    // Its own complaint, a complaint carried to it, or a complaint that is the newest decision for one of its addresses.
    if (await spamLocked(ctx, contact)) throw new Error(SPAM_RESTART_REFUSAL);
    const reason = args.reason.trim();
    if (reason.length < RESTART_REASON_MIN) throw new Error("Say why you are switching emails back on");
    await recordEmailRestart(ctx, { contact, clerkUserId, byName, note: reason.slice(0, EMAIL_NOTE_MAX) });
    return null;
  },
});
