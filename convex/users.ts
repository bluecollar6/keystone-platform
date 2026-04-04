import { query } from "./_generated/server";
import { getAuthenticatedOrg } from "./auth";

/**
 * Get the current authenticated user's record.
 */
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const { identity, org: _org } = await getAuthenticatedOrg(ctx);

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkUserId", (q) =>
        q.eq("clerkUserId", identity.subject)
      )
      .unique();

    return user;
  },
});

/**
 * List all users in the current organization.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    return await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();
  },
});
