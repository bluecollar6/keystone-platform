import { submissionLimits } from "./lib/publicForms";
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Check and record a rate limit hit.
 * Returns true if the request should be allowed, false if rate-limited.
 */
export const checkQrScan = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => (await submissionLimits.limit(ctx, "qrScan", { key })).ok,
});

/**
 * One per-IP limit of a public endpoint (CLAUDE.md rule 5), counted: true if the request may go on. The keys
 * are built by the HTTP routes and always include the workspace (lib/publicForms submissionLimits).
 */
export const checkPublicLimit = internalMutation({
  args: {
    name: v.union(v.literal("openHouseIp"), v.literal("openHouseIpAllCodes"), v.literal("contactIp"), v.literal("searchIp")),
    key: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, { name, key }) => (await submissionLimits.limit(ctx, name, { key })).ok,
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
