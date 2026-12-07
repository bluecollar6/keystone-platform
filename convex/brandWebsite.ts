import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { getAuthenticatedOrg } from "./auth";
import { BRAND_READS_PER_HOUR } from "./lib/brandWebsite";

/**
 * The count for "Bring in your brand from your website". Reading a site is
 * free, but each read fetches someone's web page, so a workspace may do it
 * only so often. The reading itself is in brandWebsiteActions.ts.
 */

const brandLimits = new RateLimiter(components.rateLimiter, {
  websiteRead: { kind: "fixed window", rate: BRAND_READS_PER_HOUR, period: HOUR },
});

/** Check the caller's workspace may have a website read, and count it. */
export const startRead = internalMutation({
  args: {},
  returns: v.union(v.object({ ok: v.literal(false), message: v.string() }), v.object({ ok: v.literal(true) })),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const allowed = await brandLimits.limit(ctx, "websiteRead", { key: org._id });
    if (!allowed.ok) {
      return {
        ok: false as const,
        message: `Websites have been looked at ${BRAND_READS_PER_HOUR} times this hour in your workspace. Try again later, or add your logo and colours by hand.`,
      };
    }
    return { ok: true as const };
  },
});
