import { query, mutation } from "./_generated/server";

import { v } from "convex/values";
import { SUBSCRIPTION_TIERS } from "../src/lib/constants";
import { platformDetailRow, platformListRow, platformPerson } from "./lib/workspaceRow";

/**
 * Verify that the caller is a platform admin.
 * Platform admins are identified by their Clerk metadata.
 * For now, we check if the user is the org owner — refine with a
 * dedicated platform-admin Clerk org/role in production.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function requirePlatformAdmin(ctx: any) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not authenticated");
  }

  // Check for platform admin role in Clerk custom claims
  // The `platformAdmin` claim should be set in Clerk dashboard for admin users
  const isPlatformAdmin =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (identity as any).platformAdmin === true ||
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (identity as any).publicMetadata?.platformAdmin === true;

  if (!isPlatformAdmin) {
    throw new Error("Forbidden: platform admin access required");
  }

  return identity;
}

// ─── Admin Query Wrappers ─────────────────────────────────────────────────

export const platformStats = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);

    const allOrgs = await ctx.db.query("organizations").collect();
    const totalOrgs = allOrgs.length;
    const activeOrgs = allOrgs.filter((o) => o.status === "active").length;
    const trialingOrgs = allOrgs.filter((o) => o.status === "trialing").length;
    const canceledOrgs = allOrgs.filter((o) => o.status === "canceled").length;
    const pastDueOrgs = allOrgs.filter((o) => o.status === "past_due").length;
    const soloCount = allOrgs.filter((o) => o.tier === "solo").length;
    const teamCount = allOrgs.filter((o) => o.tier === "team").length;
    const brokerageCount = allOrgs.filter((o) => o.tier === "brokerage").length;

    const activeOrgsList = allOrgs.filter((o) => o.status === "active");
    let mrr = 0;
    for (const org of activeOrgsList) {
      switch (org.tier) {
        case "solo": mrr += SUBSCRIPTION_TIERS.solo.price; break;
        case "team": mrr += SUBSCRIPTION_TIERS.team.basePrice; break;
        case "brokerage": mrr += SUBSCRIPTION_TIERS.brokerage.basePrice; break;
      }
    }

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentSignups = allOrgs.filter((o) => o.createdAt >= thirtyDaysAgo).length;
    const recentCancellations = allOrgs.filter(
      (o) => o.status === "canceled" && o.subscriptionCanceledAt && o.subscriptionCanceledAt >= thirtyDaysAgo
    ).length;

    const allUsers = await ctx.db.query("users").collect();
    const activeUsers = allUsers.length;
    const allListings = await ctx.db.query("listings").collect();
    const totalListings = allListings.length;
    const activeListings = allListings.filter((l) => l.mlsStatus === "active").length;
    const allContacts = await ctx.db.query("contacts").collect();
    const totalContacts = allContacts.filter((c) => !c.deletedAt).length;

    const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
    const allAlerts = await ctx.db.query("alerts").collect();
    const recentErrors = allAlerts.filter(
      (a) => a.type === "system" && a.createdAt >= twentyFourHoursAgo
    ).length;

    return {
      totalOrgs, activeOrgs, trialingOrgs, canceledOrgs, pastDueOrgs,
      soloCount, teamCount, brokerageCount, mrr,
      recentSignups, recentCancellations, activeUsers,
      totalListings, activeListings, totalContacts, recentErrors,
    };
  },
});

export const orgList = query({
  args: {
    search: v.optional(v.string()),
    status: v.optional(v.string()),
    tier: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    let orgs = await ctx.db.query("organizations").collect();
    if (args.status) orgs = orgs.filter((o) => o.status === args.status);
    if (args.tier) orgs = orgs.filter((o) => o.tier === args.tier);
    if (args.search) {
      const term = args.search.toLowerCase();
      orgs = orgs.filter(
        (o) =>
          o.name.toLowerCase().includes(term) ||
          o.subdomain.toLowerCase().includes(term) ||
          (o.customDomain?.toLowerCase().includes(term) ?? false)
      );
    }
    orgs.sort((a, b) => b.createdAt - a.createdAt);
    return orgs.map(platformListRow);
  },
});

export const orgDetail = query({
  args: { orgId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const org = await ctx.db.get(args.orgId);
    if (!org) return null;

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", args.orgId))
      .collect();
    const contactCount = contacts.filter((c) => !c.deletedAt).length;

    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", args.orgId))
      .collect();

    const listings = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", args.orgId))
      .collect();

    const now = Date.now();
    const monthStart = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime();
    const usage = await ctx.db
      .query("usageLedger")
      .withIndex("by_organizationId_billingPeriodStart", (q) =>
        q.eq("organizationId", args.orgId).gte("billingPeriodStart", monthStart)
      )
      .first();

    return {
      ...platformDetailRow(org),
      contactCount,
      userCount: users.length,
      users: users.map(platformPerson),
      listingCount: listings.length,
      activeListingCount: listings.filter((l) => l.mlsStatus === "active").length,
      usage: usage ? {
        emailsSent: usage.emailsSent, emailsLimit: usage.emailsLimit,
        smsSent: usage.smsSent, smsLimit: usage.smsLimit,
      } : null,
    };
  },
});

export const mlsConnections = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);

    const allOrgs = await ctx.db.query("organizations").collect();
    const connections: Array<{
      orgId: string; orgName: string; tier: string;
      mlsConnections: string[]; listingCount: number;
      lastSyncedAt: number | null; status: string;
    }> = [];

    for (const org of allOrgs) {
      if (!org.mlsConnections || org.mlsConnections.length === 0) continue;
      const listings = await ctx.db
        .query("listings")
        .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
        .collect();
      const lastSynced = listings.length ? Math.max(...listings.map((l) => l.lastSyncedAt)) : null;
      connections.push({
        orgId: org._id, orgName: org.name, tier: org.tier,
        mlsConnections: org.mlsConnections, listingCount: listings.length,
        lastSyncedAt: lastSynced, status: org.status,
      });
    }
    return connections;
  },
});

// ─── Feature Flag CRUD Wrappers ───────────────────────────────────────────

export const flagList = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);
    const flags = await ctx.db.query("featureFlags").collect();
    flags.sort((a, b) => a.name.localeCompare(b.name));
    return flags;
  },
});

export const flagGet = query({
  args: { id: v.id("featureFlags") },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    return await ctx.db.get(args.id);
  },
});

export const flagCreate = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    isEnabled: v.boolean(),
    scope: v.union(v.literal("global"), v.literal("tier"), v.literal("org"), v.literal("percentage")),
    tiers: v.optional(v.array(v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")))),
    orgIds: v.optional(v.array(v.id("organizations"))),
    percentage: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const existing = await ctx.db
      .query("featureFlags")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .unique();
    if (existing) throw new Error(`Feature flag "${args.name}" already exists`);
    return await ctx.db.insert("featureFlags", {
      name: args.name, description: args.description, isEnabled: args.isEnabled,
      scope: args.scope, tiers: args.tiers, orgIds: args.orgIds, percentage: args.percentage,
    });
  },
});

export const flagUpdate = mutation({
  args: {
    id: v.id("featureFlags"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    isEnabled: v.optional(v.boolean()),
    scope: v.optional(v.union(v.literal("global"), v.literal("tier"), v.literal("org"), v.literal("percentage"))),
    tiers: v.optional(v.array(v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")))),
    orgIds: v.optional(v.array(v.id("organizations"))),
    percentage: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const flag = await ctx.db.get(args.id);
    if (!flag) throw new Error("Feature flag not found");
    if (args.name && args.name !== flag.name) {
      const name = args.name;
      const existing = await ctx.db.query("featureFlags").withIndex("by_name", (q) => q.eq("name", name)).unique();
      if (existing) throw new Error(`Feature flag "${args.name}" already exists`);
    }
    const { id: _id, ...updates } = args;
    const cleanUpdates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) cleanUpdates[key] = value;
    }
    await ctx.db.patch(args.id, cleanUpdates);
  },
});

export const flagToggle = mutation({
  args: { id: v.id("featureFlags") },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const flag = await ctx.db.get(args.id);
    if (!flag) throw new Error("Feature flag not found");
    await ctx.db.patch(args.id, { isEnabled: !flag.isEnabled });
  },
});

export const flagRemove = mutation({
  args: { id: v.id("featureFlags") },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const flag = await ctx.db.get(args.id);
    if (!flag) throw new Error("Feature flag not found");
    await ctx.db.delete(args.id);
  },
});
