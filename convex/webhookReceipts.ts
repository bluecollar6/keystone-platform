import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { WEBHOOK_RECEIPT_KEEP_MS } from "./lib/webhookReceipt";

const PRUNE_BATCH = 500;

/**
 * Delete webhook receipts older than WEBHOOK_RECEIPT_KEEP_MS, a batch at a
 * time, scheduling the next batch while there are more. Run daily by cron.
 */
export const prune = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const before = Date.now() - WEBHOOK_RECEIPT_KEEP_MS;
    const old = await ctx.db
      .query("webhookReceipts")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", before))
      .take(PRUNE_BATCH);
    for (const receipt of old) await ctx.db.delete(receipt._id);
    if (old.length === PRUNE_BATCH) await ctx.scheduler.runAfter(0, internal.webhookReceipts.prune, {});
    return old.length;
  },
});
