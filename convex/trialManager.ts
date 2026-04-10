import { internalAction } from "./_generated/server";
import { internal as _internal } from "./_generated/api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

/**
 * Check for expired trial organizations and update their status.
 * Runs daily via cron. Orgs with status "trialing" whose trialEndsAt
 * has passed are moved to "past_due" with a system alert.
 */
export const checkExpiredTrials = internalAction({
  args: {},
  handler: async (ctx) => {
    await ctx.runMutation(internal.trialManager.expireTrials, {});
  },
});

import { internalMutation } from "./_generated/server";

export const expireTrials = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    const trialingOrgs = await ctx.db
      .query("organizations")
      .filter((q) => q.eq(q.field("status"), "trialing"))
      .collect();

    for (const org of trialingOrgs) {
      if (org.trialEndsAt && org.trialEndsAt < now) {
        // Only expire if no active Stripe subscription
        if (!org.stripeSubscriptionId) {
          await ctx.db.patch(org._id, { status: "past_due" });

          await ctx.db.insert("alerts", {
            organizationId: org._id,
            type: "system",
            message:
              "Your free trial has ended. Subscribe to continue using the platform.",
            isRead: false,
            createdAt: now,
          });
        }
      }
    }
  },
});
