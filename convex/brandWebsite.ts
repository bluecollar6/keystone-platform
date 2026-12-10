import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { getAuthenticatedOrg, getOrgUser } from "./auth";
import { BRAND_READS_PER_HOUR } from "./lib/brandWebsite";
import { canEdit } from "./lib/permissions";

/**
 * The count for "Bring in your brand from your website". Reading a site is
 * free, but each read fetches someone's web page, so a workspace may do it
 * only so often. The reading itself is in brandWebsiteActions.ts.
 */

const brandLimits = new RateLimiter(components.rateLimiter, {
  websiteRead: { kind: "fixed window", rate: BRAND_READS_PER_HOUR, period: HOUR },
});

export const LOOK_ONLY_READ =
  "Reading a website needs edit access to this workspace. Add your logo and colours by hand, or ask the owner or an admin for edit access.";

/** Check the caller and their workspace may have a website read, and count it. */
export const startRead = internalMutation({
  args: {},
  returns: v.union(v.object({ ok: v.literal(false), message: v.string() }), v.object({ ok: v.literal(true) })),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    // Someone who may only look can keep their own style, but not use up the workspace's reads. Said, not thrown: a
    // thrown one reads as "your website could not be read".
    const member = await getOrgUser(ctx, org._id, identity.subject);
    if (org.ownerId !== identity.subject && !(member && canEdit(member.role))) return { ok: false as const, message: LOOK_ONLY_READ };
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
