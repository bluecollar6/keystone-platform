import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

/**
 * List alerts for the current org.
 */
export const list = query({
  args: {
    unreadOnly: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let alerts = await ctx.db
      .query("alerts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(args.limit ?? 50);

    if (args.unreadOnly) {
      alerts = alerts.filter((a) => !a.isRead);
    }

    return alerts;
  },
});

/**
 * Get unread alert count for the org.
 */
export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const alerts = await ctx.db
      .query("alerts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    return alerts.filter((a) => !a.isRead).length;
  },
});

/**
 * Mark an alert as read.
 */
export const markAsRead = mutation({
  args: { id: v.id("alerts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const alert = await ctx.db.get(args.id);
    if (!alert || alert.organizationId !== org._id) {
      throw new Error("Alert not found");
    }

    await ctx.db.patch(args.id, { isRead: true });
  },
});

/**
 * Mark all alerts as read.
 */
export const markAllAsRead = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const alerts = await ctx.db
      .query("alerts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    const unread = alerts.filter((a) => !a.isRead);
    for (const alert of unread) {
      await ctx.db.patch(alert._id, { isRead: true });
    }

    return { marked: unread.length };
  },
});

/**
 * Dismiss (delete) an alert.
 */
export const dismiss = mutation({
  args: { id: v.id("alerts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const alert = await ctx.db.get(args.id);
    if (!alert || alert.organizationId !== org._id) {
      throw new Error("Alert not found");
    }

    await ctx.db.delete(args.id);
  },
});
