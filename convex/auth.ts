import { QueryCtx, MutationCtx } from "./_generated/server";

/**
 * Authenticate the current user and resolve their organization.
 *
 * Every Convex query/mutation that accesses tenant data MUST call this first.
 * Cross-org data access is a critical security bug.
 */
export async function getAuthenticatedOrg(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not authenticated");
  }

  const orgId = identity.orgId as string | undefined;
  if (!orgId) {
    throw new Error("No organization selected");
  }

  const org = await ctx.db
    .query("organizations")
    .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", orgId))
    .unique();

  if (!org) {
    throw new Error("Organization not found");
  }

  return { identity, org };
}
