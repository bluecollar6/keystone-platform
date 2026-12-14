import { MINUTE } from "@convex-dev/rate-limiter";
import { visitorKey, visitorLimits } from "./lib/publicForms";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Check and record a rate limit hit.
 * Returns true if the request should be allowed, false if rate-limited.
 */
export const checkQrScan = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => (await visitorLimits.limit(ctx, "qrScan", { key: visitorKey(key) })).ok,
});

/**
 * One per-IP limit of a public endpoint (CLAUDE.md rule 5), counted: true if the request may go on. The keys
 * are built by the HTTP routes and always include the workspace; they are counted in lib/publicForms visitorLimits,
 * under the day (visitorKey).
 */
export const checkPublicLimit = internalMutation({
  args: {
    name: v.union(v.literal("openHouseIp"), v.literal("openHouseIpAllCodes"), v.literal("contactIp"), v.literal("searchIp")),
    key: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, { name, key }) => (await visitorLimits.limit(ctx, name, { key: visitorKey(key) })).ok,
});

/**
 * Daily: deletes the visitor limits' counts of earlier days, so visitors' addresses, emails and phones are not kept for
 * good. A UTC day's counts go at 00:30 the next day, except one first made in that day's last minute: it outlives that
 * clear and goes with the one after, 48.5 hours after its day began. So a count is kept from about half an hour to
 * about 24.5 hours after it was first made. Only
 * rows of that copy's own table made before the last minute of yesterday (UTC) go; each has an earlier
 * day in its key, never used again, so no count in force is touched. The copy deletes 100 at a time and schedules
 * itself again until done. Nothing else is cleared: not the shared limiter, not any table of the app.
 */
export const clearOldVisitorCounts = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const today = Date.parse(`${new Date(Date.now()).toISOString().slice(0, 10)}T00:00:00Z`);
    await ctx.runMutation(components.visitorLimits.lib.clearAll, { before: today - MINUTE });
    return null;
  },
});

/**
 * Clean up expired rate limit entries. Called by cron.
 */
export const cleanupExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db.query("rateLimits").collect();
    let cleaned = 0;

    for (const entry of expired) {
      if (entry.expiresAt < now) {
        await ctx.db.delete(entry._id);
        cleaned++;
      }
    }

    return { cleaned };
  },
});
