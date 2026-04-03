import { query } from "./_generated/server";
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
