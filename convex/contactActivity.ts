import { query, mutation, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getAuthenticatedPortalClient } from "./auth";

const activityTypeValidator = v.union(
  v.literal("listing_view"),
  v.literal("search"),
  v.literal("favorite"),
  v.literal("showing_request"),
  v.literal("page_view"),
  v.literal("email_open"),
  v.literal("email_click"),
  v.literal("open_house_visit"),
  v.literal("qr_scan")
);

// ─── Portal client mutations (activity logging) ─────────────────────────────

/**
 * Log a portal activity from the client side.
 * Called asynchronously so it doesn't slow down page loads.
 */
export const logPortalActivity = mutation({
  args: {
    activityType: activityTypeValidator,
    sessionId: v.optional(v.string()),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    try {
      const { contact, org } = await getAuthenticatedPortalClient(ctx);

      await ctx.db.insert("contactActivity", {
        organizationId: org._id,
        contactId: contact._id,
        activityType: args.activityType,
        timestamp: Date.now(),
        sessionId: args.sessionId,
        metadata: args.metadata,
      });
    } catch {
      // Silently fail if not authenticated — don't block the UI
    }
  },
});

// ─── Internal mutations (for server-side logging) ────────────────────────────

/**
 * Log activity from server-side (crons, webhooks, etc).
 */
export const logActivity = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    activityType: activityTypeValidator,
    sessionId: v.optional(v.string()),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("contactActivity", {
      organizationId: args.organizationId,
      contactId: args.contactId,
      activityType: args.activityType,
      timestamp: Date.now(),
      sessionId: args.sessionId,
      metadata: args.metadata,
    });
  },
});

// ─── Dashboard queries (agent-side) ──────────────────────────────────────────

/**
 * Get recent activity for a contact.
 */
export const listByContact = query({
  args: {
    contactId: v.id("contacts"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    const activities = await ctx.db
      .query("contactActivity")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .order("desc")
      .take(args.limit ?? 50);

    return activities;
  },
});

/**
 * Get recent activity across the entire org.
 */
export const listByOrg = query({
  args: {
    limit: v.optional(v.number()),
    activityType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let activities = await ctx.db
      .query("contactActivity")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(args.limit ?? 100);

    if (args.activityType) {
      activities = activities.filter((a) => a.activityType === args.activityType);
    }

    return activities;
  },
});

/**
 * Get activity for a contact within a time window (for scoring).
 */
export const getRecentByContact = internalQuery({
  args: {
    contactId: v.id("contacts"),
    since: v.number(),
  },
  handler: async (ctx, args) => {
    const activities = await ctx.db
      .query("contactActivity")
      .withIndex("by_contactId_timestamp", (q) =>
        q.eq("contactId", args.contactId).gte("timestamp", args.since)
      )
      .collect();

    return activities;
  },
});
