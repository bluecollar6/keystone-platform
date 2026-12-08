import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

// An email address the email service reported as a hard (permanent) bounce.
// Not a request to stop, so contacts.unsubscribed is never touched. Each entry
// is kept by address and counts only while that address is still on the
// contact; changing the address drops it (dropStaleBounces), and an agent can
// clear it by hand once the person confirms the address (emailBounces.clear).

export type EmailBounce = NonNullable<Doc<"contacts">["emailBounces"]>[number];
type WithEmails = Pick<Doc<"contacts">, "primaryEmail" | "spouseEmail" | "emailBounces">;

/** Bound on the other contacts with the same main email that are marked too. */
const SAME_ADDRESS_READ = 50;

const normal = (email: string | undefined) => email?.trim().toLowerCase() || undefined;

/** The contact's main and household email addresses, as stored for matching. */
function addressesOf(contact: WithEmails): string[] {
  return [normal(contact.primaryEmail), normal(contact.spouseEmail)].filter((email): email is string => Boolean(email));
}

/** The hard bounce that stands for this address on this contact, or null (none, or the address is no longer theirs). */
export function bounceFor(contact: WithEmails, address: string | undefined): EmailBounce | null {
  const email = normal(address);
  if (!email || !addressesOf(contact).includes(email)) return null;
  return contact.emailBounces?.find((bounce) => bounce.address === email) ?? null;
}

/** Only a bounce the service calls permanent marks the address. Temporary, transient, undetermined or missing: not. */
export function isPermanentBounce(type: string | undefined): boolean {
  return type?.trim().toLowerCase() === "permanent";
}

/** What a send to a bounced address is refused with, and what the contact page says. */
export function bounceRefusal(bounce: EmailBounce): string {
  const date = new Date(bounce.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `The last email to this address bounced on ${date}. Check the address.`;
}

/**
 * Record the bounce for one address on one contact, dropping entries for addresses it no longer has. A
 * repeat for the same address keeps whether the agent was already told about a waiting follow-up email.
 */
async function mark(ctx: MutationCtx, contact: Doc<"contacts">, address: string, at: number, subType: string | undefined) {
  const current = addressesOf(contact);
  if (!current.includes(address)) return;
  const earlier = contact.emailBounces?.find((bounce) => bounce.address === address);
  const kept = (contact.emailBounces ?? []).filter((bounce) => bounce.address !== address && current.includes(bounce.address));
  await ctx.db.patch(contact._id, {
    emailBounces: [
      ...kept,
      { address, at, type: "permanent" as const, ...(subType ? { subType } : {}), ...(earlier?.dripAlerted ? { dripAlerted: true } : {}) },
    ],
  });
}

/**
 * Drop the bounce entries for addresses the contact no longer has. Call after
 * a contact's main or household email is changed or cleared, so changing an
 * address away and back does not bring an old bounce back.
 */
export async function dropStaleBounces(ctx: MutationCtx, contactId: Id<"contacts">): Promise<void> {
  const contact = await ctx.db.get(contactId);
  if (!contact?.emailBounces?.length) return;
  const current = addressesOf(contact);
  const kept = contact.emailBounces.filter((bounce) => current.includes(bounce.address));
  if (kept.length !== contact.emailBounces.length) await ctx.db.patch(contact._id, { emailBounces: kept.length ? kept : undefined });
}

/**
 * The email service reported that an email we sent bounced. When the bounce
 * is permanent, the address the message went to is marked on its contact, and
 * on every other contact in the same workspace whose main email is that
 * address. The contact and workspace come from our own record of the message,
 * never from the report; an email recorded without its address marks nothing.
 * The service reports one bounce per email, not per recipient, so an email that
 * went to more than one address (a copy to the household) marks nothing: we
 * cannot tell which of them bounced.
 */
export async function recordBounce(
  ctx: MutationCtx,
  message: Doc<"communications">,
  bounce: { type?: string; subType?: string },
): Promise<boolean> {
  if (message.channel !== "email" || message.direction !== "outbound" || !isPermanentBounce(bounce.type)) return false;
  const address = normal(message.toEmail);
  if (!address || (message.ccEmails?.length ?? 0) > 0) return false;
  const contact = await ctx.db.get(message.contactId);
  if (!contact || contact.organizationId !== message.organizationId) return false;
  const at = Date.now();
  await mark(ctx, contact, address, at, bounce.subType);
  const same = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_email", (q) => q.eq("organizationId", contact.organizationId).eq("primaryEmail", address))
    .take(SAME_ADDRESS_READ);
  for (const other of same) {
    if (other._id === contact._id || other.deletedAt) continue;
    await mark(ctx, other, address, at, bounce.subType);
  }
  return true;
}
