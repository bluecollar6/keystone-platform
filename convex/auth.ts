import { type QueryCtx, type MutationCtx } from "./_generated/server";
import type { Id, Doc } from "./_generated/dataModel";
import { hasMinRole } from "./lib/permissions";
import { refusal } from "./lib/team";
import type { UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";

/**
 * Typed view over the Clerk JWT claims we read in mutations/queries.
 * `pictureUrl` falls back to `picture` for older Clerk JWT templates.
 */
export type ClerkClaims = {
  orgId: string | undefined;
  orgRole: string | undefined;
  email: string | undefined;
  name: string | undefined;
  pictureUrl: string | undefined;
};

export function getClerkClaims(identity: UserIdentity): ClerkClaims {
  const c = identity as unknown as Record<string, unknown>;
  const org = c.o as Record<string, unknown> | undefined;
  return {
    orgId: (c.orgId ?? c.org_id ?? org?.id) as string | undefined,
    orgRole: (c.orgRole ?? c.org_role ?? org?.rol) as string | undefined,
    email: c.email as string | undefined,
    name: c.name as string | undefined,
    pictureUrl: (c.pictureUrl ?? c.picture) as string | undefined,
  };
}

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

  const { orgId } = getClerkClaims(identity);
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
 * Soft variant of `getAuthenticatedOrg` for client guards: returns null
 * instead of throwing when the identity has no orgId or no Convex row.
 */
export async function tryGetAuthenticatedOrg(
  ctx: QueryCtx | MutationCtx
): Promise<{ identity: UserIdentity; org: Doc<"organizations"> } | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const { orgId } = getClerkClaims(identity);
  if (!orgId) return null;
  const org = await ctx.db
    .query("organizations")
    .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", orgId))
    .unique();
  if (!org) return null;
  return { identity, org };
}

/**
 * Look up the user row for a given (org, clerkUserId) pair. A user can
 * belong to multiple orgs, so we filter the by_clerkUserId index by org
 * membership. Returns null when the user has no row for that org yet.
 */
export async function getOrgUser(
  ctx: QueryCtx | MutationCtx,
  orgId: Id<"organizations">,
  clerkUserId: string
): Promise<Doc<"users"> | null> {
  return ctx.db.query("users")
    .withIndex("by_organizationId_and_clerkUserId", (q) => q.eq("organizationId", orgId).eq("clerkUserId", clerkUserId))
    .unique();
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

  // Portal clients are linked via their Clerk token identifier stored in contacts
  const tokenId = identity.tokenIdentifier;
  const contact = await ctx.db
    .query("contacts")
    .withIndex("by_portalClerkUserId", (q) =>
      q.eq("portalClerkUserId", tokenId)
    )
    .first();

  if (!contact || contact.deletedAt) {
    throw new Error("Portal account not found");
  }

  const org = await ctx.db.get(contact.organizationId);
  if (!org) {
    throw new Error("Organization not found");
  }

  return { identity, contact, org };
}

/**
 * Tenant mutations and external side effects require an explicit server-side role. `words` replaces the sentence
 * someone without it is shown (lib/team refusal), where a page has a better one.
 */
export async function getWritableOrg(ctx: QueryCtx | MutationCtx, minimum: Doc<"users">["role"] = "agent", words?: string) {
  const result = await getAuthenticatedOrg(ctx);
  const { identity, org } = result;
  const member = await getOrgUser(ctx, org._id, identity.subject);
  const role = org.ownerId === identity.subject ? "owner" : member?.role;
  if (!role || !hasMinRole(role, minimum)) throw new ConvexError(words ?? refusal(role, minimum));
  return { ...result, role };
}
