import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";

/**
 * Create an alert for an organization.
 */
export const createAlert = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    contactId: v.optional(v.id("contacts")),
    type: v.union(
      v.literal("system"),
      v.literal("activity"),
      v.literal("behavioral")
    ),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("alerts", {
      organizationId: args.organizationId,
      contactId: args.contactId,
      type: args.type,
      message: args.message,
      isRead: false,
      createdAt: Date.now(),
    });
  },
});

/**
 * Get all active organizations for digest processing.
 */
export const getActiveOrganizations = internalQuery({
  args: {},
  handler: async (ctx) => {
    const orgs = await ctx.db.query("organizations").collect();
    return orgs.filter(
      (org) => org.status === "active" || org.status === "trialing"
    );
  },
});

/**
 * Get weekly activity summary for an org.
 */
export const getWeeklyActivitySummary = internalQuery({
  args: {
    organizationId: v.id("organizations"),
    since: v.number(),
  },
  handler: async (ctx, args) => {
    const activities = await ctx.db
      .query("contactActivity")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const recentActivities = activities.filter(
      (a) => a.timestamp >= args.since
    );

    // Summarize by type
    const summary: Record<string, number> = {};
    for (const activity of recentActivities) {
      summary[activity.activityType] =
        (summary[activity.activityType] ?? 0) + 1;
    }

    // Get new contacts this week
    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const newContacts = contacts.filter(
      (c) => c.createdAt >= args.since && !c.deletedAt
    );

    // Get communications sent
    const communications = await ctx.db
      .query("communications")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const recentComms = communications.filter(
      (c) => c.createdAt >= args.since
    );

    return {
      totalActivities: recentActivities.length,
      activityBreakdown: summary,
      newContactsCount: newContacts.length,
      communicationsSent: recentComms.filter((c) => c.direction === "outbound")
        .length,
      communicationsReceived: recentComms.filter(
        (c) => c.direction === "inbound"
      ).length,
    };
  },
});

/**
 * Get saved searches with new matching listings since last alert.
 */
export const getSavedSearchesWithNewMatches = internalQuery({
  args: {
    organizationId: v.id("organizations"),
  },
  handler: async (ctx, args) => {
    const searches = await ctx.db
      .query("savedSearches")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const results = [];

    for (const search of searches) {
      const since = search.lastAlertAt ?? search.createdAt;

      // Get listings that match criteria and were synced after last alert
      const listings = await ctx.db
        .query("listings")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", args.organizationId)
        )
        .collect();

      const newMatches = listings.filter((listing) => {
        if (listing.lastSyncedAt <= since) return false;
        if (listing.mlsStatus !== "active") return false;

        const c = search.criteria;
        if (c.minPrice && listing.price < c.minPrice) return false;
        if (c.maxPrice && listing.price > c.maxPrice) return false;
        if (c.minBeds && (listing.beds ?? 0) < c.minBeds) return false;
        if (c.maxBeds && (listing.beds ?? 0) > c.maxBeds) return false;
        if (c.minBaths && (listing.baths ?? 0) < c.minBaths) return false;
        if (c.maxBaths && (listing.baths ?? 0) > c.maxBaths) return false;
        if (c.minSqft && (listing.sqft ?? 0) < c.minSqft) return false;
        if (c.maxSqft && (listing.sqft ?? 0) > c.maxSqft) return false;
        if (
          c.zips &&
          c.zips.length > 0 &&
          listing.zip &&
          !c.zips.includes(listing.zip)
        )
          return false;

        return true;
      });

      if (newMatches.length > 0) {
        results.push({
          search,
          newMatches,
        });
      }
    }

    return results;
  },
});

/**
 * Update lastAlertAt on a saved search.
 */
export const markSearchAlerted = internalMutation({
  args: {
    searchId: v.id("savedSearches"),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.searchId, { lastAlertAt: Date.now() });
  },
});
