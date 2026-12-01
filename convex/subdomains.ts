import { verifiedWebsite } from "./lib/verifiedDomains";
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getWritableOrg } from "./auth";

/**
 * Look up an organization by its subdomain.
 * Used by middleware to resolve subdomain → org.
 * This is a public query (no auth required) for agent site rendering.
 */
export const getBySubdomain = query({
  args: { subdomain: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_subdomain", (q) => q.eq("subdomain", args.subdomain))
      .unique();

    if (!org || org.status === "canceled") return null;

    // Return public-safe org data for agent site rendering
    return {
      _id: org._id,
      name: org.name,
      subdomain: org.subdomain,
      customDomain: org.customDomain,
      customDomainVerified: verifiedWebsite(org),
      logoUrl: org.logoUrl,
      primaryColor: org.primaryColor,
      secondaryColor: org.secondaryColor,
      socialLinks: org.socialLinks,
      tier: org.tier,
      status: org.status,
    };
  },
});

/**
 * Look up an organization by custom domain.
 */
export const getByCustomDomain = query({
  args: { domain: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_customDomain", (q) => q.eq("customDomain", args.domain))
      .unique();

    if (!org || !verifiedWebsite(org) || org.status === "canceled") {
      return null;
    }

    return {
      _id: org._id,
      name: org.name,
      subdomain: org.subdomain,
      customDomain: org.customDomain,
      customDomainVerified: verifiedWebsite(org),
      logoUrl: org.logoUrl,
      primaryColor: org.primaryColor,
      secondaryColor: org.secondaryColor,
      socialLinks: org.socialLinks,
      tier: org.tier,
      status: org.status,
    };
  },
});

/**
 * Check if a subdomain is available.
 */
export const checkAvailability = query({
  args: { subdomain: v.string() },
  handler: async (ctx, args) => {
    const normalized = args.subdomain.toLowerCase().trim();

    // Reserved subdomains
    const reserved = [
      "www",
      "app",
      "admin",
      "api",
      "mail",
      "smtp",
      "ftp",
      "blog",
      "help",
      "support",
      "status",
      "docs",
    ];
    if (reserved.includes(normalized)) {
      return { available: false, reason: "This subdomain is reserved." };
    }

    // Validate format
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(normalized)) {
      return {
        available: false,
        reason:
          "Subdomain must be 3-63 characters, alphanumeric and hyphens only.",
      };
    }

    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_subdomain", (q) => q.eq("subdomain", normalized))
      .unique();

    return {
      available: !existing,
      reason: existing ? "This subdomain is already taken." : undefined,
    };
  },
});

/**
 * Update the org's subdomain (authenticated, org-scoped).
 */
export const setSubdomain = mutation({
  args: { subdomain: v.string() },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    const normalized = args.subdomain.toLowerCase().trim();

    // Re-validate on server
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(normalized)) {
      throw new Error("Invalid subdomain format");
    }

    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_subdomain", (q) => q.eq("subdomain", normalized))
      .unique();

    if (existing && existing._id !== org._id) {
      throw new Error("Subdomain already taken");
    }

    await ctx.db.patch(org._id, { subdomain: normalized });
  },
});
