import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

/**
 * Get domain settings for the current org.
 */
export const getDomainSettings = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return {
      subdomain: org.subdomain,
      customDomain: org.customDomain ?? null,
      customDomainVerified: org.customDomainVerified ?? false,
      cloudflareHostnameId: org.cloudflareHostnameId ?? null,
      resendDomainId: org.resendDomainId ?? null,
      resendDomainVerified: org.resendDomainVerified ?? false,
    };
  },
});

/**
 * Set a custom domain on the org. Does NOT verify it yet.
 */
export const setCustomDomain = mutation({
  args: {
    domain: v.string(),
    cloudflareHostnameId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const normalized = args.domain.toLowerCase().trim();

    // Basic domain validation
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(normalized)) {
      throw new Error("Invalid domain format");
    }

    // Check no other org uses this domain
    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_customDomain", (q) => q.eq("customDomain", normalized))
      .unique();

    if (existing && existing._id !== org._id) {
      throw new Error("Domain already in use by another organization");
    }

    await ctx.db.patch(org._id, {
      customDomain: normalized,
      customDomainVerified: false,
    });
  },
});

/**
 * Mark the custom domain as verified.
 */
export const verifyCustomDomain = mutation({
  args: {
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    if (!org.customDomain) {
      throw new Error("No custom domain configured");
    }

    await ctx.db.patch(org._id, {
      customDomainVerified: args.verified,
    });
  },
});

/**
 * Remove the custom domain from the org.
 */
export const removeCustomDomain = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    await ctx.db.patch(org._id, {
      customDomain: undefined,
      customDomainVerified: undefined,
    });
  },
});

/**
 * Set the Resend email domain ID and verification status.
 */
export const setEmailDomain = mutation({
  args: {
    resendDomainId: v.string(),
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    await ctx.db.patch(org._id, {
      resendDomainId: args.resendDomainId,
      resendDomainVerified: args.verified,
    });
  },
});

/**
 * Update the Resend email domain verification status.
 */
export const updateEmailDomainStatus = mutation({
  args: {
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    await ctx.db.patch(org._id, {
      resendDomainVerified: args.verified,
    });
  },
});
