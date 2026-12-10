import { type MutationCtx, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { getOrgUser } from "./auth";
import { logger } from "./lib/logger";
import { WORKSPACES_OWNED_MAX, inviteOver, ownerGoneAlert, roleFor, teamEmail } from "./lib/team";

// Retain the latest event even after deletion. For equal timestamps prefer less access.
async function acceptMembershipEvent(ctx: MutationCtx, args: { clerkOrgId: string; clerkUserId: string; timestamp: number }, accessRank: number) {
  const { clerkOrgId, clerkUserId, timestamp } = args;
  const previous = await ctx.db.query("membershipEvents").withIndex("by_membership", q =>
    q.eq("clerkOrgId", clerkOrgId).eq("clerkUserId", clerkUserId)
  ).unique();
  if (previous && (previous.timestamp > timestamp || (previous.timestamp === timestamp && previous.accessRank <= accessRank))) return false;
  if (previous) await ctx.db.patch(previous._id, { timestamp, accessRank });
  else await ctx.db.insert("membershipEvents", { clerkOrgId, clerkUserId, timestamp, accessRank });
  return true;
}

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

    // Guard: a most per Clerk user, to prevent trial abuse
    const existingOrgs = await ctx.db
      .query("organizations")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", args.createdBy))
      .take(WORKSPACES_OWNED_MAX);

    if (existingOrgs.length >= WORKSPACES_OWNED_MAX) {
      logger.error(
        `User ${args.createdBy} already owns ${WORKSPACES_OWNED_MAX} orgs, rejecting org creation`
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
    // Check if user already exists (idempotency). They have a row in each workspace they are in.
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkUserId", (q) =>
        q.eq("clerkUserId", args.clerkUserId)
      )
      .first();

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
 * Handle user.updated webhook from Clerk: the new sign-in email is kept, in every workspace they are in. Their name
 * and photo only fill what is empty: a name typed here (sign-up) is what goes on their emails, and stays.
 */
export const handleUserUpdated = internalMutation({
  args: {
    clerkUserId: v.string(),
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("users").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", args.clerkUserId)).take(50);
    for (const row of rows) await ctx.db.patch(row._id, detailsFrom(args, row));
    return null;
  },
});

/** What the sign-in service says about a person, over what is kept: see handleUserUpdated. */
function detailsFrom(said: { email?: string; name?: string; imageUrl?: string }, row: Doc<"users">) {
  return {
    email: said.email || row.email,
    name: row.name || said.name || "",
    agentPhoto: row.agentPhoto ?? said.imageUrl,
  };
}

/**
 * Handle organizationMembership.created and .updated webhooks from Clerk.
 * Links a user to an organization in Convex, with the role worked out from
 * Clerk's (admin or member) and what an admin chose for them when inviting
 * them (lib/team roleFor). Someone whose address has no invitation here, or one
 * that had run out, can only look until an admin chooses.
 */
export const handleMembershipCreated = internalMutation({
  args: {
    timestamp: v.number(),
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
      throw new Error("Membership organization is not ready");
    }

    const existing = await getOrgUser(ctx, org._id, args.clerkUserId);
    const email = teamEmail(args.email ?? existing?.email ?? "");
    const kept = email
      ? await ctx.db
          .query("teamInvites")
          .withIndex("by_organizationId_and_email", (q) => q.eq("organizationId", org._id).eq("email", email))
          .unique()
      : null;
    // Its link had run out when they joined: they came another way, and nobody has chosen for that.
    const invite = kept && !inviteOver(kept.createdAt, args.timestamp) ? kept : null;
    const viewOnly = existing?.viewOnly ?? (invite && invite.access !== "admin" ? invite.access === "look" : undefined);
    const role = roleFor(args.role, org.ownerId === args.clerkUserId, viewOnly, existing?.role);
    if (!await acceptMembershipEvent(ctx, args, { assistant: 1, agent: 2, admin: 3, owner: 4 }[role])) return null;
    // Used, or run out: they have joined.
    if (kept) await ctx.db.delete(kept._id);
    if (existing) {
      await ctx.db.patch(existing._id, { role, viewOnly, ...detailsFrom(args, existing) });
      return existing._id;
    }

    const userId = await ctx.db.insert("users", {
      clerkUserId: args.clerkUserId,
      organizationId: org._id,
      role,
      viewOnly,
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
 * Removes a user's access to an organization. The owner's row stays (the
 * workspace is still theirs, and its emails still carry their name), and the
 * workspace is told.
 */
export const handleMembershipDeleted = internalMutation({
  args: {
    timestamp: v.number(),
    clerkOrgId: v.string(),
    clerkUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const org = await ctx.db.query("organizations").withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId)).unique();
    if (!await acceptMembershipEvent(ctx, args, 0) || !org) return;
    const user = await getOrgUser(ctx, org._id, args.clerkUserId);
    if (org.ownerId === args.clerkUserId) {
      await ctx.db.insert("alerts", {
        organizationId: org._id, type: "system", message: ownerGoneAlert(user?.name ?? ""), isRead: false, createdAt: Date.now(),
      });
      return;
    }
    if (user) await ctx.db.delete(user._id);
  },
});
