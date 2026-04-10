import { v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { getAuthenticatedOrg } from "./auth";

/**
 * Get the current user's organization.
 * Used to verify auth + org scoping is working.
 */
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return org;
  },
});

/**
 * Debug auth state — returns safe identity fields for the debug page.
 * TODO: Remove before go-to-market launch.
 */
export const debugAuth = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return { hasIdentity: false } as const;
    }
    return {
      hasIdentity: true,
      subject: identity.subject,
      issuer: identity.issuer,
      orgId: (identity as Record<string, unknown>).orgId as string | undefined,
      tokenIdentifier: identity.tokenIdentifier,
    } as const;
  },
});

/**
 * Update onboarding progress for the current org.
 * Called when the user completes an activation step.
 */
export const updateOnboardingProgress = mutation({
  args: {
    step: v.union(
      v.literal("contactsImported"),
      v.literal("qrCodeCreated"),
      v.literal("firstEmailSent"),
      v.literal("websiteConfigured")
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const current = org.onboardingProgress ?? {};
    await ctx.db.patch(org._id, {
      onboardingProgress: {
        ...current,
        [args.step]: true,
      },
    });
  },
});

/**
 * Seed an organization for development/testing.
 * Run via: npx convex run organizations:seed
 */
export const seed = internalMutation({
  args: {
    clerkOrgId: v.string(),
    name: v.string(),
    ownerId: v.string(),
    subdomain: v.string(),
  },
  handler: async (ctx, args) => {
    // Check if org already exists
    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId))
      .unique();
    if (existing) {
      return existing._id;
    }
    return await ctx.db.insert("organizations", {
      clerkOrgId: args.clerkOrgId,
      name: args.name,
      ownerId: args.ownerId,
      tier: "solo",
      status: "trialing",
      subdomain: args.subdomain,
      trialEndsAt: Date.now() + 14 * 24 * 60 * 60 * 1000, // 14 days
      createdAt: Date.now(),
    });
  },
});
