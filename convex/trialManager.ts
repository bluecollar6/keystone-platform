import { internalAction, internalMutation } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { billingSetUp } from "./lib/billingCatalog";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

/**
 * Check for expired trial organizations and update their status.
 * Runs daily via cron. Orgs with status "trialing" whose trialEndsAt
 * has passed are moved to "past_due" (no alert; see below), once billing is set up.
 */
export const checkExpiredTrials = internalAction({
  args: {},
  handler: async (ctx) => {
    await ctx.runMutation(internal.trialManager.expireTrials, {});
  },
});

/**
 * While nobody can pay, the end of a trial changes nothing: "past_due" would stop the weekly report, the listing
 * alerts and the digest (they go to active and trialing workspaces) with no way to get them back.
 */
export const expireTrials = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!billingSetUp()) return;
    const now = Date.now();

    const trialingOrgs = await ctx.db
      .query("organizations")
      .filter((q) => q.eq(q.field("status"), "trialing"))
      .collect();

    for (const org of trialingOrgs) {
      if (org.trialEndsAt && org.trialEndsAt < now) {
        // Only expire if no active Stripe subscription
        if (!org.stripeSubscriptionId) {
          // Kept for the billing screen to read, which says what there is to do. No notification.
          await ctx.db.patch(org._id, { status: "past_due" });
        }
      }
    }
  },
});

/** Past due only because the trial ran out: every other way there (a payment that failed) leaves a Stripe customer. */
const onlyTrialEnded = (org: Doc<"organizations">) =>
  org.status === "past_due" && !org.stripeCustomerId && !org.stripeSubscriptionId && org.trialEndsAt !== undefined && org.trialEndsAt < Date.now();

/** Workspaces looked through in one go. */
const WORKSPACES_PER_RUN = 100;

/**
 * One-time repair, run by hand: puts the workspaces that expireTrials marked past_due before billing was set up back to
 * trialing. One page per run: pass `continueCursor` back as `cursor` until `isDone`. Running it again changes nothing
 * more. `dryRun` only counts. Refused once billing is set up, when an ended trial is past_due on purpose.
 */
export const restoreEndedTrials = internalMutation({
  args: { cursor: v.optional(v.string()), dryRun: v.optional(v.boolean()) },
  returns: v.object({ found: v.number(), putBack: v.number(), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    if (billingSetUp()) throw new Error("Billing is set up here, so an ended trial is past due on purpose. Nothing was changed.");
    const { page, continueCursor, isDone } = await ctx.db.query("organizations").paginate({ cursor: args.cursor ?? null, numItems: WORKSPACES_PER_RUN });
    const ended = page.filter(onlyTrialEnded);
    if (!args.dryRun) for (const org of ended) await ctx.db.patch(org._id, { status: "trialing" });
    return { found: ended.length, putBack: args.dryRun ? 0 : ended.length, continueCursor, isDone };
  },
});
