import { internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { SUBSCRIPTION_TIERS } from "../src/lib/constants";
import { platformDetailRow, platformListRow, platformPerson } from "./lib/workspaceRow";

/**
 * Platform-level admin queries.
 *
 * These queries are NOT scoped to a single org — they read across all orgs.
 * Access control must be enforced at the API/middleware layer (Clerk platform admin role).
 *
 * internalQuery functions — only callable from server-side code
 */

// ─── Platform Stats ─────────────────────────────────────────────────────────

export const platformStats = internalQuery({
  args: {},
  handler: async (ctx) => {
    const allOrgs = await ctx.db.query("organizations").collect();

    const totalOrgs = allOrgs.length;
    const activeOrgs = allOrgs.filter((o) => o.status === "active").length;
    const trialingOrgs = allOrgs.filter((o) => o.status === "trialing").length;
    const canceledOrgs = allOrgs.filter((o) => o.status === "canceled").length;
    const pastDueOrgs = allOrgs.filter((o) => o.status === "past_due").length;

    // Tier breakdown
    const soloCount = allOrgs.filter((o) => o.tier === "solo").length;
    const teamCount = allOrgs.filter((o) => o.tier === "team").length;
    const brokerageCount = allOrgs.filter((o) => o.tier === "brokerage").length;

    // MRR calculation (active orgs only)
    const activeOrgsList = allOrgs.filter((o) => o.status === "active");
    let mrr = 0;
    for (const org of activeOrgsList) {
      switch (org.tier) {
        case "solo":
          mrr += SUBSCRIPTION_TIERS.solo.price;
          break;
        case "team":
          mrr += SUBSCRIPTION_TIERS.team.basePrice;
          break;
        case "brokerage":
          mrr += SUBSCRIPTION_TIERS.brokerage.basePrice;
          break;
      }
    }

    // Recent activity (last 30 days)
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentSignups = allOrgs.filter(
      (o) => o.createdAt >= thirtyDaysAgo
    ).length;
    const recentCancellations = allOrgs.filter(
      (o) =>
        o.status === "canceled" &&
        o.subscriptionCanceledAt &&
        o.subscriptionCanceledAt >= thirtyDaysAgo
    ).length;

    // Active users count
    const allUsers = await ctx.db.query("users").collect();
    const activeUsers = allUsers.length;

    // Listing count
    const allListings = await ctx.db.query("listings").collect();
    const totalListings = allListings.length;
    const activeListings = allListings.filter(
      (l) => l.mlsStatus === "active"
    ).length;

    // Contact count
    const allContacts = await ctx.db.query("contacts").collect();
    const totalContacts = allContacts.filter((c) => !c.deletedAt).length;

    // System health: errors in 24h (alerts with type=system)
    const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
    const allAlerts = await ctx.db.query("alerts").collect();
    const recentErrors = allAlerts.filter(
      (a) => a.type === "system" && a.createdAt >= twentyFourHoursAgo
    ).length;

    return {
      totalOrgs,
      activeOrgs,
      trialingOrgs,
      canceledOrgs,
      pastDueOrgs,
      soloCount,
      teamCount,
      brokerageCount,
      mrr,
      recentSignups,
      recentCancellations,
      activeUsers,
      totalListings,
      activeListings,
      totalContacts,
      recentErrors,
    };
  },
});

// ─── Org List ───────────────────────────────────────────────────────────────

export const orgList = internalQuery({
  args: {
    search: v.optional(v.string()),
    status: v.optional(v.string()),
    tier: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let orgs = await ctx.db.query("organizations").collect();

    // Filter by status
    if (args.status) {
      orgs = orgs.filter((o) => o.status === args.status);
    }

    // Filter by tier
    if (args.tier) {
      orgs = orgs.filter((o) => o.tier === args.tier);
    }

    // Search by name or subdomain
    if (args.search) {
      const term = args.search.toLowerCase();
      orgs = orgs.filter(
        (o) =>
          o.name.toLowerCase().includes(term) ||
          o.subdomain.toLowerCase().includes(term) ||
          (o.customDomain?.toLowerCase().includes(term) ?? false)
      );
    }

    // Sort newest first
    orgs.sort((a, b) => b.createdAt - a.createdAt);

    return orgs.map(platformListRow);
  },
});

// ─── Single Org Detail ──────────────────────────────────────────────────────

export const orgDetail = internalQuery({
  args: { orgId: v.id("organizations") },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.orgId);
    if (!org) return null;

    // Get counts
    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.orgId)
      )
      .collect();
    const contactCount = contacts.filter((c) => !c.deletedAt).length;

    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.orgId)
      )
      .collect();

    const listings = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.orgId)
      )
      .collect();

    // Current usage
    const now = Date.now();
    const monthStart = new Date(
      new Date(now).getFullYear(),
      new Date(now).getMonth(),
      1
    ).getTime();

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
      activeListingCount: listings.filter((l) => l.mlsStatus === "active")
        .length,
      usage: usage
        ? {
            emailsSent: usage.emailsSent,
            emailsLimit: usage.emailsLimit,
            smsSent: usage.smsSent,
            smsLimit: usage.smsLimit,
          }
        : null,
    };
  },
});

// ─── MLS Connections (cross-org view) ───────────────────────────────────────

export const mlsConnections = internalQuery({
  args: {},
  handler: async (ctx) => {
    const allOrgs = await ctx.db.query("organizations").collect();

    const connections: Array<{
      orgId: string;
      orgName: string;
      tier: string;
      mlsConnections: string[];
      listingCount: number;
      lastSyncedAt: number | null;
      status: string;
    }> = [];

    for (const org of allOrgs) {
      if (!org.mlsConnections || org.mlsConnections.length === 0) continue;

      const listings = await ctx.db
        .query("listings")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", org._id)
        )
        .collect();

      const lastSynced = listings.length
        ? Math.max(...listings.map((l) => l.lastSyncedAt))
        : null;

      connections.push({
        orgId: org._id,
        orgName: org.name,
        tier: org.tier,
        mlsConnections: org.mlsConnections,
        listingCount: listings.length,
        lastSyncedAt: lastSynced,
        status: org.status,
      });
    }

    return connections;
  },
});
