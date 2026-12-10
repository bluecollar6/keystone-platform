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
