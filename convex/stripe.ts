import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { logger } from "./lib/logger";

/**
 * Handle successful checkout — update org with Stripe IDs and active status.
 */
export const handleCheckoutCompleted = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    tier: v.string(),
  },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org) {
      logger.error(`Organization ${args.organizationId} not found`);
      return;
    }

    const validTiers = ["solo", "team", "brokerage"] as const;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tier = validTiers.includes(args.tier as any)
      ? (args.tier as (typeof validTiers)[number])
      : org.tier;

    await ctx.db.patch(args.organizationId, {
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      tier,
      status: "active",
    });
  },
});

/**
 * Handle invoice paid — confirm active status.
 */
export const handleInvoicePaid = internalMutation({
  args: { stripeCustomerId: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", args.stripeCustomerId))
      .first();

    if (org && org.status !== "active") {
      await ctx.db.patch(org._id, { status: "active" });
    }
  },
});

/**
 * Handle payment failure — set past_due and create alert.
 */
export const handlePaymentFailed = internalMutation({
  args: { stripeCustomerId: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", args.stripeCustomerId))
      .first();

    if (!org) return;

    await ctx.db.patch(org._id, { status: "past_due" });

    await ctx.db.insert("alerts", {
      organizationId: org._id,
      type: "system",
      message:
        "Payment failed. Please update your payment method to avoid service interruption.",
      isRead: false,
      createdAt: Date.now(),
    });
  },
});

/**
 * Handle subscription update — sync tier changes.
 */
export const handleSubscriptionUpdated = internalMutation({
  args: {
    stripeSubscriptionId: v.string(),
    tier: v.optional(v.string()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeSubscriptionId", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .first();

    if (!org) return;

    const patch: Record<string, unknown> = {};

    if (args.tier) {
      const validTiers = ["solo", "team", "brokerage"];
      if (validTiers.includes(args.tier)) {
        patch.tier = args.tier;
      }
    }

    if (args.cancelAtPeriodEnd) {
      patch.subscriptionCanceledAt = Date.now();
    }

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(org._id, patch);
    }
  },
});

/**
 * Handle subscription deleted — set canceled.
 */
export const handleSubscriptionDeleted = internalMutation({
  args: { stripeSubscriptionId: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeSubscriptionId", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .first();

    if (org) {
      await ctx.db.patch(org._id, { status: "canceled" });
    }
  },
});
