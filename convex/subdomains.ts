import { verifiedWebsite } from "./lib/verifiedDomains";
import { query } from "./_generated/server";
import { v } from "convex/values";

/**
 * What a stranger gets when they open an agent's web address: which workspace it is and its name, for the page's
 * layout (src/app/(portal)/layout.tsx). Anyone can call these two queries, so nothing else goes here: never the
 * plan, the billing status, the mailing address or the domain setup.
 */
const publicSite = v.union(v.object({ _id: v.id("organizations"), name: v.string() }), v.null());

/** The workspace at a platform subdomain, or null when there is none or it is canceled. Public. */
export const getBySubdomain = query({
  args: { subdomain: v.string() },
  returns: publicSite,
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_subdomain", (q) => q.eq("subdomain", args.subdomain))
      .unique();

    if (!org || org.status === "canceled") return null;

    return { _id: org._id, name: org.name };
  },
});

/** The workspace at a custom domain whose ownership is proven, or null (also when it is canceled). Public. */
export const getByCustomDomain = query({
  args: { domain: v.string() },
  returns: publicSite,
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_customDomain", (q) => q.eq("customDomain", args.domain))
      .unique();

    if (!org || !verifiedWebsite(org) || org.status === "canceled") {
      return null;
    }

    return { _id: org._id, name: org.name };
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
