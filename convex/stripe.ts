import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { logger } from "./lib/logger";

/**
 * Set the stripeSetupInProgress mutex flag.
 */
export const setStripeSetupInProgress = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    inProgress: v.boolean(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.organizationId, {
      stripeSetupInProgress: args.inProgress,
    });
  },
});

/**
 * Complete lazy Stripe init — store customer ID and clear mutex.
 */
export const handleLazyStripeInit = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    stripeCustomerId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.organizationId, {
      stripeCustomerId: args.stripeCustomerId,
      stripeSetupInProgress: false,
    });
  },
});

/**
 * Bypass Stripe — activate an org without real Stripe integration.
 * Used during development/demo before legal and accounting are set up.
 * Sets placeholder IDs so the billing UI works correctly.
 */
export const bypassStripeActivation = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    tier: v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")),
  },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org) {
      logger.error(`Organization ${args.organizationId} not found for bypass`);
      return;
    }

    await ctx.db.patch(args.organizationId, {
      stripeCustomerId: `bypass_cus_${args.organizationId}`,
      stripeSubscriptionId: `bypass_sub_${args.organizationId}`,
      tier: args.tier,
      status: "active",
      stripeSetupInProgress: false,
    });

    logger.info(
      `Stripe bypassed for org ${args.organizationId}, set to ${args.tier}/active`
    );
  },
});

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

    if (!org) {
      logger.error(
        `Stripe payment_failed webhook for unknown customer ${args.stripeCustomerId} — orphaned subscription?`
      );
      return;
    }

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

    if (!org) {
      logger.error(
        `Stripe subscription_updated webhook for unknown subscription ${args.stripeSubscriptionId} — orphaned subscription?`
      );
      return;
    }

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
