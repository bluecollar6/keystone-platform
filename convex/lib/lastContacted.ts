import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

type Message = Pick<Doc<"communications">, "channel" | "direction" | "status" | "newsletterId">;

/** A note or a logged call, for the boxes and the server alike. */
export const LOG_LIMITS = {
  /** The longest note, or notes of a call, in characters. */
  words: 5_000,
  /** A call's date is a real one: nobody logs a call from before this. */
  earliestCall: Date.UTC(2000, 0, 1),
} as const;

const WENT_THROUGH = new Set(["sent", "delivered", "opened", "clicked"]);

/** The message actually went out or arrived: not queued, failed, bounced or unknown. */
export function wentThrough(status: Doc<"communications">["status"]): boolean {
  return status !== undefined && WENT_THROUGH.has(status);
}

/**
 * Whether a communication counts as being in touch with the contact.
 *
 * A call, or an email or text that actually went out or came in. A note does
 * not count, and neither does a send that is still queued, failed or bounced,
 * nor a recipient's copy of a newsletter (it goes to everyone at once).
 * An outgoing email or text with no status is not known to have gone, so it
 * does not count; a call or an incoming message with no status did happen.
 */
export function countsAsContact(message: Message): boolean {
  if (message.channel === "note" || message.newsletterId) return false;
  if (message.status === undefined) {
    return message.channel === "call" || message.direction === "inbound";
  }
  return wentThrough(message.status);
}

/**
 * Move the contact's "Last contacted" date to `at`, only forwards.
 *
 * Keeps the later of the stored date and `at`, and never sets a date in the
 * future. Does nothing when the contact is gone or belongs to another
 * organization, so a caller can never touch another agent's contact.
 */
export async function markContacted(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  contactId: Id<"contacts">,
  at: number,
): Promise<void> {
  const contact = await ctx.db.get(contactId);
  if (!contact || contact.organizationId !== organizationId) return;
  const when = Math.min(at, Date.now());
  if (contact.lastContactedAt !== undefined && contact.lastContactedAt >= when) return;
  await ctx.db.patch(contactId, { lastContactedAt: when });
}
