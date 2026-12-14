import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg, tryGetAuthenticatedOrg } from "./auth";
import type { Doc } from "./_generated/dataModel";

/** The most notifications one list returns. */
export const ALERTS_LIST_MAX = 200;
/** The unread count stops here: past it the bell says "99+". */
export const UNREAD_SHOWN = 99;
/** The most one "Mark all as read" marks, so one press stays one small write. */
export const MARK_ALL_MAX = 500;
/**
 * Rows read past a list's limit or the count's, so the notices left out (outOfSight) do not make the list short or the
 * count low. Such a notice is written at most a few times a day, and only until the agent fixes its cause.
 */
const OUT_OF_SIGHT_ROOM = 100;

/**
 * Whether a notice is out of sight because the agent has fixed its cause: the mailing address notice once the address
 * is filled in. It stays stored, so emptying the address again shows it again; the next morning's run writes a new one
 * if something of ours still stops emails going.
 */
function outOfSight(org: Doc<"organizations">) {
  const addressIn = Boolean(org.physicalAddress?.trim());
  return (alert: Doc<"alerts">) => alert.kind === "mailing_address" && addressIn;
}

/**
 * The workspace's notifications, newest first (they are shared by everyone in it). With unreadOnly, only unread
 * ones, read from the unread index so the list is never cut short by read ones in between.
 */
export const list = query({
  args: {
    unreadOnly: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const limit = Math.max(1, Math.min(Math.floor(args.limit ?? 50), ALERTS_LIST_MAX));
    const hidden = outOfSight(org);

    const rows = args.unreadOnly
      ? await ctx.db
          .query("alerts")
          .withIndex("by_organizationId_isRead", (q) => q.eq("organizationId", org._id).eq("isRead", false))
          .order("desc")
          .take(limit + OUT_OF_SIGHT_ROOM)
      : await ctx.db
          .query("alerts")
          .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
          .order("desc")
          .take(limit + OUT_OF_SIGHT_ROOM);
    return rows.filter((alert) => !hidden(alert)).slice(0, limit);
  },
});

/**
 * How many notifications are unread, up to 99, and whether there are more (the bell then says "99+"). One bounded
 * read of the by_organizationId_isRead index: at most 100 rows. The bell asks on every dashboard page, including
 * sign-up's, before there is a workspace: then there are none, and it must not throw.
 */
export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const found = await tryGetAuthenticatedOrg(ctx);
    if (!found) return { count: 0, more: false };
    const { org } = found;

    const hidden = outOfSight(org);
    const unread = (
      await ctx.db
        .query("alerts")
        .withIndex("by_organizationId_isRead", (q) => q.eq("organizationId", org._id).eq("isRead", false))
        .take(UNREAD_SHOWN + 1 + OUT_OF_SIGHT_ROOM)
    ).filter((alert) => !hidden(alert));

    return { count: Math.min(unread.length, UNREAD_SHOWN), more: unread.length > UNREAD_SHOWN };
  },
});

/**
 * Mark an alert as read.
 */
export const markAsRead = mutation({
  args: { id: v.id("alerts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const alert = await ctx.db.get(args.id);
    // Gone (removed in another tab) or another workspace's: nothing to do, and nothing said about whether the id exists.
    if (!alert || alert.organizationId !== org._id) return;

    await ctx.db.patch(args.id, { isRead: true });
  },
});

/**
 * Mark unread notifications as read, up to 500 a press; `more` says some are still unread.
 */
export const markAllAsRead = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getWritableOrg(ctx);

    const unread = await ctx.db
      .query("alerts")
      .withIndex("by_organizationId_isRead", (q) => q.eq("organizationId", org._id).eq("isRead", false))
      .take(MARK_ALL_MAX + 1);

    const marking = unread.slice(0, MARK_ALL_MAX);
    for (const alert of marking) {
      await ctx.db.patch(alert._id, { isRead: true });
    }

    return { marked: marking.length, more: unread.length > MARK_ALL_MAX };
  },
});

/**
 * Dismiss (delete) an alert. One already gone (removed in another tab) and one that is not this workspace's both
 * return without doing anything, alike, so the answer never tells whether an id exists elsewhere.
 */
export const dismiss = mutation({
  args: { id: v.id("alerts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const alert = await ctx.db.get(args.id);
    if (!alert || alert.organizationId !== org._id) return;

    await ctx.db.delete(args.id);
  },
});
