import type { UserIdentity } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getOrgUser } from "../auth";

// A contact asking not to get marketing emails, and switching emails back on.
// Every change goes through here, so the flag every sender reads
// (contacts.unsubscribed) never changes without a row in emailOptOutRecords.

export const EMAIL_NOTE_MAX = 300;
const BY_NAME_MAX = 120;

/** Who a carried-over stop is recorded under when no one is signed in (a website form, an open house sign-in). */
export const SYSTEM_ACTOR = "system";
export const CARRIED_NOTE = "Carried over: this email address had already asked to stop.";
export const SPAM_NOTE = "Marked one of your emails as spam.";
export const SPAM_CARRIED_NOTE = "Carried over: this email address marked one of your emails as spam.";
export const SPAM_SAME_ADDRESS_NOTE = "Another contact with this email address marked one of your emails as spam.";
export const SAME_ADDRESS_STOP_NOTE = "Another contact with this email address asked to stop.";
export const SPAM_RESTART_REFUSAL = "This person marked your email as spam, so marketing emails to them stay off.";
/** Bound on the contacts read per address when looking for an earlier stop. */
const SAME_ADDRESS_READ = 50;

type Change = {
  contact: Doc<"contacts">;
  clerkUserId: string;
  byName?: string | null;
  note?: string | null;
};

/** Trimmed and capped; undefined when nothing is left. */
function cleanText(value: string | null | undefined, max: number): string | undefined {
  const text = value?.trim().slice(0, max).trim();
  return text ? text : undefined;
}

type Source = Doc<"emailOptOutRecords">["source"];

async function record(ctx: MutationCtx, change: Change, action: "stopped" | "restarted", source: Source = "agent") {
  await ctx.db.patch(change.contact._id, { unsubscribed: action === "stopped" });
  await ctx.db.insert("emailOptOutRecords", {
    organizationId: change.contact.organizationId,
    contactId: change.contact._id,
    action,
    source,
    clerkUserId: change.clerkUserId,
    byName: cleanText(change.byName, BY_NAME_MAX),
    note: cleanText(change.note, EMAIL_NOTE_MAX),
    createdAt: Date.now(),
  });
}

/** Stop marketing emails to the contact, and record who did it, when and their note. */
export async function recordEmailStop(ctx: MutationCtx, change: Change): Promise<void> {
  await record(ctx, change, "stopped");
}

/** Switch marketing emails back on, and record who did it, when and why. */
export async function recordEmailRestart(ctx: MutationCtx, change: Change): Promise<void> {
  await record(ctx, change, "restarted");
}

/** The newest decision about an address: when it was made, whether it was a stop, and whether that stop was a spam complaint. */
type Decision = { at: number; stopped: boolean; spam: boolean };

/**
 * The newest decision any other contact in this workspace, deleted ones
 * included, holds for this address as its main email: each contact's newest
 * record. A contact with the flag set and no record at all (set before
 * records were kept) counts as a stop older than any record. Null when no such
 * contact ever decided. Uses the main-email index, so another contact's
 * household email is not indexed and is not looked at.
 */
async function newestDecision(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  email: string | undefined,
  except: Id<"contacts">,
): Promise<Decision | null> {
  const address = email?.trim().toLowerCase();
  if (!address) return null;
  const same = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_email", (q) => q.eq("organizationId", organizationId).eq("primaryEmail", address))
    .take(SAME_ADDRESS_READ);
  let newest: Decision | null = null;
  for (const contact of same) {
    if (contact._id === except) continue;
    const row = await ctx.db
      .query("emailOptOutRecords")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .order("desc")
      .first();
    const decision: Decision | null = row
      ? // The system creation time always increases, so two decisions in the same millisecond still order.
        { at: row._creationTime, stopped: row.action === "stopped", spam: row.action === "stopped" && row.source === "spam_complaint" }
      : contact.unsubscribed
        ? { at: 0, stopped: true, spam: false }
        : null;
    if (decision && (!newest || decision.at > newest.at)) newest = decision;
  }
  return newest;
}

/**
 * Call once right after a contact is inserted, or after an existing one is
 * given a main or household email. If the newest decision any other contact
 * in this workspace (deleted ones included) holds for either address is a
 * stop, this contact is stopped too, with a record. A stop belongs to the
 * address as well as to the contact, so deleting someone and adding them again
 * never quietly switches emails back on; and a switch back on with a reason is
 * the newest decision, so it is not undone by the next re-add. `identity` is the
 * signed-in user who added the contact, recorded with their name; a public
 * form passes null and the row is recorded under SYSTEM_ACTOR, with no name.
 */
export async function carryEmailStop(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
  identity: UserIdentity | null,
): Promise<boolean> {
  const contact = await ctx.db.get(contactId);
  if (!contact || contact.unsubscribed) return false;
  const decisions = [
    await newestDecision(ctx, contact.organizationId, contact.primaryEmail, contact._id),
    await newestDecision(ctx, contact.organizationId, contact.spouseEmail, contact._id),
  ];
  // Each address on its own: a stop that is the newest decision for either address carries.
  if (!decisions.some((decision) => decision?.stopped)) return false;
  // A spam complaint carries as a spam complaint, so the copy is locked against a switch back on too.
  const spam = decisions.some((decision) => decision?.spam);
  const member = identity ? await getOrgUser(ctx, contact.organizationId, identity.subject) : null;
  const actor = identity
    ? { clerkUserId: identity.subject, byName: member?.name ?? identity.name ?? null }
    : { clerkUserId: SYSTEM_ACTOR, byName: null };
  if (spam) {
    await record(ctx, { contact, ...actor, note: SPAM_CARRIED_NOTE }, "stopped", "spam_complaint");
  } else {
    await record(ctx, { contact, ...actor, note: CARRIED_NOTE }, "stopped", "carried");
  }
  return true;
}

/**
 * Whether marketing emails to this contact must stay off because of a spam
 * complaint: its own newest record is a complaint, or the newest decision
 * another contact in the workspace holds for either of its addresses is one.
 */
export async function spamLocked(ctx: MutationCtx, contact: Doc<"contacts">): Promise<boolean> {
  const own = await newestRecord(ctx, contact._id);
  if (own?.action === "stopped" && own.source === "spam_complaint") return true;
  for (const email of [contact.primaryEmail, contact.spouseEmail]) {
    if ((await newestDecision(ctx, contact.organizationId, email, contact._id))?.spam) return true;
  }
  return false;
}

/** The contact's newest record, or null when none was ever kept. */
export async function newestRecord(ctx: MutationCtx, contactId: Id<"contacts">) {
  return await ctx.db
    .query("emailOptOutRecords")
    .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
    .order("desc")
    .first();
}

/**
 * The email service reported that the person a message went to marked it as
 * spam. The contact comes from our own record of that message, never from an
 * address in the report, so it is always the workspace that sent it. Their
 * marketing emails stop, recorded as a spam complaint, so that an agent cannot
 * switch them back on. A repeat of the same report, or a second complaint
 * while one already stands, writes nothing. A stop the agent recorded earlier
 * gets the complaint on top, because otherwise that stop could be switched
 * back on by the agent. Every other contact in the same workspace with the
 * same main email that still gets emails is stopped too, each with its own
 * complaint row; ones already stopped are held by spamLocked.
 */
export async function recordSpamComplaint(ctx: MutationCtx, message: Doc<"communications">): Promise<boolean> {
  if (message.channel !== "email" || message.direction !== "outbound") return false;
  const contact = await ctx.db.get(message.contactId);
  if (!contact || contact.organizationId !== message.organizationId) return false;
  const newest = await newestRecord(ctx, contact._id);
  const already = contact.unsubscribed && newest?.action === "stopped" && newest.source === "spam_complaint";
  if (!already) {
    await record(ctx, { contact, clerkUserId: SYSTEM_ACTOR, byName: null, note: SPAM_NOTE }, "stopped", "spam_complaint");
  }
  const address = contact.primaryEmail?.trim().toLowerCase();
  if (address) {
    const same = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_email", (q) => q.eq("organizationId", contact.organizationId).eq("primaryEmail", address))
      .take(SAME_ADDRESS_READ);
    for (const other of same) {
      if (other._id === contact._id || other.unsubscribed) continue;
      await record(ctx, { contact: other, clerkUserId: SYSTEM_ACTOR, byName: null, note: SPAM_SAME_ADDRESS_NOTE }, "stopped", "spam_complaint");
    }
  }
  return !already;
}

/** A row that is someone's own request to stop: an agent's record, or the person's own spam complaint. */
export function isOwnRequest(row: Doc<"emailOptOutRecords">): boolean {
  return row.action === "stopped" && (row.source === "agent" || (row.source === "spam_complaint" && row.note === SPAM_NOTE));
}

/** Bound on the records read per other contact when looking for the request a carried stop came from. */
const ORIGINAL_ROWS_READ = 25;

/**
 * The request a stop that was not this contact's own came from: the newest
 * own request to stop (an agent's record or a spam complaint), made before
 * `before` (a _creationTime), by another contact in this workspace, deleted
 * ones included, whose main email is one of this contact's addresses. The
 * same bounded lookup the carry uses: SAME_ADDRESS_READ contacts per address,
 * ORIGINAL_ROWS_READ records each. Null when none is found.
 */
export async function originalRequest(
  ctx: QueryCtx,
  contact: Doc<"contacts">,
  before: number,
): Promise<Doc<"emailOptOutRecords"> | null> {
  let best: Doc<"emailOptOutRecords"> | null = null;
  const seen = new Set<Id<"contacts">>();
  for (const email of [contact.primaryEmail, contact.spouseEmail]) {
    const address = email?.trim().toLowerCase();
    if (!address) continue;
    const same = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_email", (q) => q.eq("organizationId", contact.organizationId).eq("primaryEmail", address))
      .take(SAME_ADDRESS_READ);
    for (const other of same) {
      if (other._id === contact._id || seen.has(other._id)) continue;
      seen.add(other._id);
      const rows = await ctx.db
        .query("emailOptOutRecords")
        .withIndex("by_contactId", (q) => q.eq("contactId", other._id))
        .order("desc")
        .take(ORIGINAL_ROWS_READ);
      // Newest first: the first own request made before the stop is this contact's newest.
      const found = rows.find(
        (row) => row.organizationId === contact.organizationId && row._creationTime < before && isOwnRequest(row),
      );
      if (found && (!best || found._creationTime > best._creationTime)) best = found;
    }
  }
  return best;
}

/**
 * The other contacts in this workspace, not deleted, whose main email is this
 * contact's main email (bounded: SAME_ADDRESS_READ). None when it has no main email.
 */
export async function sameAddressContacts(ctx: QueryCtx, contact: Doc<"contacts">): Promise<Doc<"contacts">[]> {
  const address = contact.primaryEmail?.trim().toLowerCase();
  if (!address) return [];
  const same = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_email", (q) => q.eq("organizationId", contact.organizationId).eq("primaryEmail", address))
    .take(SAME_ADDRESS_READ);
  return same.filter((other) => other._id !== contact._id && !other.deletedAt);
}
