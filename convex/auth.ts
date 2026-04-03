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

/**
 * Authenticate a portal client and resolve their contact + organization.
 *
 * Portal clients sign in via Clerk but are NOT Clerk org members.
 * Their org association is stored in the contacts table.
 */
export async function getAuthenticatedPortalClient(
  ctx: QueryCtx | MutationCtx
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not authenticated");
  }

  // Portal clients are linked via their Clerk user ID stored in contacts
  const contact = await ctx.db
    .query("contacts")
    .filter((q) =>
      q.and(
        q.eq(q.field("portalLinked"), true),
        q.eq(q.field("primaryEmail"), identity.email)
      )
    )
    .first();

  if (!contact) {
    throw new Error("Portal account not found");
  }

  const org = await ctx.db.get(contact.organizationId);
  if (!org) {
    throw new Error("Organization not found");
  }

  return { identity, contact, org };
}
