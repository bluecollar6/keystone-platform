import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { logger } from "./lib/logger";

/**
 * Handle organization.created webhook from Clerk.
 * Creates the organization record in Convex.
 */
export const handleOrganizationCreated = internalMutation({
  args: {
    clerkOrgId: v.string(),
    name: v.string(),
    createdBy: v.string(), // Clerk user ID of the creator
    slug: v.string(),
  },
  handler: async (ctx, args) => {
    // Check if org already exists (idempotency)
    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId))
      .unique();

    if (existing) {
      logger.info(`Organization ${args.clerkOrgId} already exists, skipping`);
      return existing._id;
    }

    // Guard: max 3 orgs per Clerk user to prevent trial abuse
    const existingOrgs = await ctx.db
      .query("organizations")
      .filter((q) => q.eq(q.field("ownerId"), args.createdBy))
      .collect();

    if (existingOrgs.length >= 3) {
      logger.error(
        `User ${args.createdBy} already owns ${existingOrgs.length} orgs, rejecting org creation`
      );
      return null;
    }

    const orgId = await ctx.db.insert("organizations", {
      clerkOrgId: args.clerkOrgId,
      name: args.name,
      ownerId: args.createdBy,
      tier: "solo",
      status: "trialing",
      subdomain: args.slug,
      trialEndsAt: Date.now() + 14 * 24 * 60 * 60 * 1000, // 14-day trial
      createdAt: Date.now(),
    });

    return orgId;
  },
});

/**
 * Handle user.created webhook from Clerk.
 * Stores the Clerk user info. The user is linked to an org
 * when the organizationMembership.created event fires.
 */
export const handleUserCreated = internalMutation({
  args: {
    clerkUserId: v.string(),
    email: v.string(),
    name: v.string(),
    phone: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Check if user already exists (idempotency)
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkUserId", (q) =>
        q.eq("clerkUserId", args.clerkUserId)
      )
      .unique();

    if (existing) {
      logger.info(`User ${args.clerkUserId} already exists, skipping`);
      return existing._id;
    }

    // User created without org — they'll be linked when membership event fires.
    // We can't insert into users yet because organizationId is required.
    // Store in a temporary holding pattern — the membership event will create
    // the full user record.
    logger.info(
      `User ${args.clerkUserId} created, waiting for org membership`
    );
    return null;
  },
});

/**
 * Handle organizationMembership.created webhook from Clerk.
 * Links a user to an organization in Convex.
 */
export const handleMembershipCreated = internalMutation({
  args: {
    clerkOrgId: v.string(),
    clerkUserId: v.string(),
    role: v.string(), // Clerk role string (e.g., "org:admin", "org:member")
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Find the org
    const orgResults = await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId))
      .collect();

    const org = orgResults.find((o) => o.clerkOrgId === args.clerkOrgId);

    if (!org) {
      logger.error(
        `Organization ${args.clerkOrgId} not found for membership`
      );
      return null;
    }

    // Check if user already exists in this org
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkUserId", (q) =>
        q.eq("clerkUserId", args.clerkUserId)
      )
      .collect();

    const existingInOrg = existing.find((u) => u.organizationId === org._id);
    if (existingInOrg) {
      logger.info(
        `User ${args.clerkUserId} already linked to org, skipping`
      );
      return existingInOrg._id;
    }

    // Map Clerk role to our role system
    const role = mapClerkRole(args.role, org.ownerId === args.clerkUserId);

    const userId = await ctx.db.insert("users", {
      clerkUserId: args.clerkUserId,
      organizationId: org._id,
      role,
      email: args.email ?? "",
      name: args.name ?? "",
      agentPhoto: args.imageUrl,
      createdAt: Date.now(),
    });

    return userId;
  },
});

/**
 * Handle organizationMembership.deleted webhook from Clerk.
 * Removes a user's access to an organization.
 */
export const handleMembershipDeleted = internalMutation({
  args: {
    clerkOrgId: v.string(),
    clerkUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkUserId", (q) =>
        q.eq("clerkUserId", args.clerkUserId)
      )
      .unique();

    if (!user) {
      logger.info(`User ${args.clerkUserId} not found, skipping delete`);
      return;
    }

    // Verify this user belongs to the correct org before deleting
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId))
      .unique();

    if (org && user.organizationId === org._id) {
      await ctx.db.delete(user._id);
    }
  },
});

/**
 * Map Clerk's role string to our internal role system.
 */
function mapClerkRole(
  clerkRole: string,
  isOwner: boolean
): "owner" | "admin" | "agent" | "assistant" {
  if (isOwner) return "owner";

  switch (clerkRole) {
    case "org:admin":
      return "admin";
    case "org:member":
      return "agent";
    default:
      return "agent";
  }
}
