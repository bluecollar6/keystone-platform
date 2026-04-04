import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Check and record a rate limit hit.
 * Returns true if the request should be allowed, false if rate-limited.
 */
export const checkRateLimit = internalMutation({
  args: {
    key: v.string(),
    maxRequests: v.number(),
    windowMs: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const windowStart = now - args.windowMs;

    const existing = await ctx.db
      .query("rateLimits")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();

    if (existing) {
      // Filter to timestamps within the window, cap at maxRequests to prevent unbounded growth
      const validTimestamps = existing.timestamps
        .filter((t) => t > windowStart)
        .slice(-args.maxRequests);

      if (validTimestamps.length >= args.maxRequests) {
        // Rate limited — update pruned timestamps but deny
        await ctx.db.patch(existing._id, {
          timestamps: validTimestamps,
          expiresAt: now + args.windowMs,
        });
        return false;
      }

      // Allow — add this request
      validTimestamps.push(now);
      await ctx.db.patch(existing._id, {
        timestamps: validTimestamps,
        expiresAt: now + args.windowMs,
      });
      return true;
    }

    // First request for this key
    await ctx.db.insert("rateLimits", {
      key: args.key,
      timestamps: [now],
      expiresAt: now + args.windowMs,
    });
    return true;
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
