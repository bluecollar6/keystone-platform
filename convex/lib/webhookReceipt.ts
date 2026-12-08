import type { MutationCtx } from "../_generated/server";

/**
 * How long a receipt is kept. Longer than any provider retries an event:
 * Stripe for up to 3 days, Svix (Resend, Clerk) for about a day and a half.
 */
export const WEBHOOK_RECEIPT_KEEP_MS = 14 * 24 * 60 * 60 * 1000;

/** Record the receipt in the same transaction as the event's database changes. */
export async function acceptWebhook(ctx: MutationCtx, provider: string, eventId?: string): Promise<boolean> {
  if (!eventId) return true;
  const previous = await ctx.db.query("webhookReceipts").withIndex("by_provider_and_eventId", (q) => q.eq("provider", provider).eq("eventId", eventId)).unique();
  if (previous) return false;
  await ctx.db.insert("webhookReceipts", { provider, eventId, createdAt: Date.now() });
  return true;
}
