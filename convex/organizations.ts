import { v } from "convex/values";
import { query, internalMutation } from "./_generated/server";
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
