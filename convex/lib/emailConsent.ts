// Marketing emails (newsletters, follow-up emails) go only to people who agreed to them. An agreement is kept
// per contact and address: it counts only while that address is still the contact's main email, it is never
// carried to another contact at the same address, and it never lifts a stop (lib/emailOptOut): a stop always
// wins. Each agreement is one row in emailConsentRecords; contacts.emailAgreedAt/emailAgreedAddress are the
// flag senders read, so a send needs no extra read per person.
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { bounceFor } from "./emailBounce";
import { cleanAddress } from "./emailOptOut";

/** The words beside the box on the open house online sign-in page, stored with each agreement made there. */
export const OPEN_HOUSE_EMAIL_WORDING = "I agree to receive follow-up marketing emails from this agent.";

/** On the record of a tick that did not count: the address had already asked for no marketing emails. */
export const EMAIL_TICKED_AFTER_STOP = "This address had already stopped marketing emails, so this did not count.";

/** The longest note an agent may keep on how they were told. */
export const EMAIL_AGREE_NOTE_MAX = 300;

type Agreeing = Pick<Doc<"contacts">, "primaryEmail" | "emailAgreedAt" | "emailAgreedAddress">;

/** Whether this contact agreed to marketing emails for the main email address they have now. */
export function agreedFor(contact: Agreeing): boolean {
  const address = cleanAddress(contact.primaryEmail);
  return contact.emailAgreedAt !== undefined && address !== undefined && contact.emailAgreedAddress === address;
}

/** Why a marketing email does not go to a contact; null when it may. */
export type MarketingEmailBlock = "deleted" | "no_email" | "not_agreed" | "stopped" | "bounced";

/**
 * The one check every sender of marketing email makes, in this order. `stopped`: addresses known to read stopped
 * (lib/emailOptOut), a backstop to the contact's own flag.
 */
export function marketingEmailBlock(
  contact: Agreeing & Pick<Doc<"contacts">, "deletedAt" | "unsubscribed" | "emailBounces">,
  stopped: ReadonlySet<string>,
): MarketingEmailBlock | null {
  if (contact.deletedAt) return "deleted";
  const address = cleanAddress(contact.primaryEmail);
  if (!address) return "no_email";
  if (contact.unsubscribed || stopped.has(address)) return "stopped";
  if (!agreedFor(contact)) return "not_agreed";
  if (bounceFor(contact, contact.primaryEmail)) return "bounced";
  return null;
}

const clip = (value: string | undefined, max: number) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
};

/**
 * Records that a person agreed to marketing emails for `address`, and marks the contact when that is its main
 * email. A different address (a household one, or one changed since) is recorded and does not mark the contact.
 * A box ticked on a public form by someone whose emails are stopped is recorded as not counting and marks nothing, so
 * it cannot begin to count if the stop is ever lifted: anyone can type another person's address there.
 * Returns false, recording nothing, for a contact outside the workspace or deleted, or with no address given.
 */
export async function recordEmailAgreement(
  ctx: MutationCtx,
  args: {
    organizationId: Id<"organizations">;
    contactId: Id<"contacts">;
    address: string;
    source: Doc<"emailConsentRecords">["source"];
    clerkUserId?: string;
    byName?: string | null;
    note?: string;
    wording?: string;
    pageUrl?: string;
    userAgent?: string;
  },
): Promise<boolean> {
  const contact = await ctx.db.get(args.contactId);
  const address = cleanAddress(args.address);
  if (!contact || contact.organizationId !== args.organizationId || contact.deletedAt || !address) return false;
  const now = Date.now();
  const didNotCount = args.source === "open_house_form" && contact.unsubscribed === true;
  await ctx.db.insert("emailConsentRecords", {
    organizationId: args.organizationId,
    contactId: args.contactId,
    address,
    source: args.source,
    clerkUserId: args.clerkUserId,
    byName: clip(args.byName ?? undefined, 200),
    note: didNotCount ? EMAIL_TICKED_AFTER_STOP : clip(args.note, EMAIL_AGREE_NOTE_MAX),
    wording: args.wording,
    pageUrl: clip(args.pageUrl, 500),
    userAgent: clip(args.userAgent, 500),
    createdAt: now,
  });
  if (!didNotCount && cleanAddress(contact.primaryEmail) === address) {
    await ctx.db.patch(args.contactId, { emailAgreedAt: now, emailAgreedAddress: address });
  }
  return true;
}
