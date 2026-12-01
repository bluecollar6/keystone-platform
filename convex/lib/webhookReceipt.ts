import type { MutationCtx } from "../_generated/server";

/** Record the receipt in the same transaction as the event's database changes. */
export async function acceptWebhook(ctx: MutationCtx, provider: string, eventId?: string): Promise<boolean> {
  if (!eventId) return true;
  const previous = await ctx.db.query("webhookReceipts").withIndex("by_provider_and_eventId", (q) => q.eq("provider", provider).eq("eventId", eventId)).unique();
  if (previous) return false;
  await ctx.db.insert("webhookReceipts", { provider, eventId, createdAt: Date.now() });
  return true;
}
