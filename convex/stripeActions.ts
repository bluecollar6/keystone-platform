"use node";

import { action } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import { v } from "convex/values";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

/**
 * Create a Stripe Checkout session for subscription.
 */
export const createCheckoutSession = action({
  args: {
    priceId: v.string(),
    isAnnual: v.optional(v.boolean()),
    seatCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = identity.orgId as string | undefined;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");

    const Stripe = (await import("stripe")).default;
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new Error("STRIPE_SECRET_KEY not set");

    const stripe = new Stripe(secretKey);

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

    const lineItems: Array<{
      price: string;
      quantity?: number;
    }> = [{ price: args.priceId }];

    // Add seat pricing if applicable
    if (args.seatCount && args.seatCount > 1) {
      // Seat price ID would be passed separately
      // For now, the frontend handles this
    }

    const isEligibleForTrial = !org.stripeCustomerId && org.status === "trialing";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: lineItems,
      success_url: `${baseUrl}/dashboard/settings/billing?success=true`,
      cancel_url: `${baseUrl}/dashboard/settings/billing?canceled=true`,
      subscription_data: {
        ...(isEligibleForTrial ? { trial_period_days: 14 } : {}),
        metadata: {
          organizationId: org._id,
          clerkOrgId,
        },
      },
      metadata: {
        organizationId: org._id,
        clerkOrgId,
      },
      customer: org.stripeCustomerId || undefined,
      customer_email: !org.stripeCustomerId ? identity.email ?? undefined : undefined,
    });

    return { url: session.url };
  },
});

/**
 * Create a Stripe Customer Portal session for managing billing.
 */
export const createPortalSession = action({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = identity.orgId as string | undefined;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");

    if (!org.stripeCustomerId) {
      throw new Error("No billing account found. Subscribe first.");
    }

    const Stripe = (await import("stripe")).default;
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new Error("STRIPE_SECRET_KEY not set");

    const stripe = new Stripe(secretKey);
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

    const session = await stripe.billingPortal.sessions.create({
      customer: org.stripeCustomerId,
      return_url: `${baseUrl}/dashboard/settings/billing`,
    });

    return { url: session.url };
  },
});
