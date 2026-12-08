import type { UserIdentity } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { getOrgUser } from "../auth";

// A contact asking not to get marketing emails, and switching emails back on.
// Every change goes through here, so the flag every sender reads
// (contacts.unsubscribed) never changes without a row in emailOptOutRecords.

export const EMAIL_NOTE_MAX = 300;
const BY_NAME_MAX = 120;

/** Who a carried-over stop is recorded under when no one is signed in (a website form, an open house sign-in). */
export const SYSTEM_ACTOR = "system";
export const CARRIED_NOTE = "Carried over: this email address had already asked to stop.";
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

async function record(ctx: MutationCtx, change: Change, action: "stopped" | "restarted", source: "agent" | "carried" = "agent") {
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

/**
 * Whether another contact in this workspace, deleted ones included, has this
 * address as its main email and asked to stop. Uses the main-email index, so
 * it finds a stop on another contact's main email only; a household member's
 * email on another contact is not indexed and is not looked at.
 */
async function addressStopped(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  email: string | undefined,
  except: Id<"contacts">,
): Promise<boolean> {
  const address = email?.trim().toLowerCase();
  if (!address) return false;
  const same = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_email", (q) => q.eq("organizationId", organizationId).eq("primaryEmail", address))
    .take(SAME_ADDRESS_READ);
  return same.some((contact) => contact._id !== except && contact.unsubscribed === true);
}

/**
 * Call once right after a new contact is inserted. If its main or household
 * email already asked to stop in this workspace (on any contact, deleted ones
 * included), the new contact starts stopped too, with a record. A stop belongs
 * to the address as well as to the contact, so deleting someone and adding
 * them again never quietly switches emails back on. `identity` is the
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
  const stopped =
    (await addressStopped(ctx, contact.organizationId, contact.primaryEmail, contact._id)) ||
    (await addressStopped(ctx, contact.organizationId, contact.spouseEmail, contact._id));
  if (!stopped) return false;
  const member = identity ? await getOrgUser(ctx, contact.organizationId, identity.subject) : null;
  const actor = identity
    ? { clerkUserId: identity.subject, byName: member?.name ?? identity.name ?? null }
    : { clerkUserId: SYSTEM_ACTOR, byName: null };
  await record(ctx, { contact, ...actor, note: CARRIED_NOTE }, "stopped", "carried");
  return true;
}
