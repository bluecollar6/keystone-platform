import { internalAction, internalMutation } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { billingSetUp, neverPaid, trialPassed } from "./lib/billingCatalog";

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

/** Ended trials looked at in one go; the next page is scheduled. */
const TRIALS_PER_RUN = 100;

/**
 * While nobody can pay, the end of a trial changes nothing: "past_due" would stop the weekly report, the listing
 * alerts and the digest (they go to active and trialing workspaces) with no way to get them back.
 *
 * Reads only trialing workspaces whose trial ended before `before` (fixed on the first call, so every page asks the
 * same question), a page at a time, and schedules the next page. A row it marks leaves the range, so a second run
 * meanwhile finds only what is still to do.
 */
export const expireTrials = internalMutation({
  args: { cursor: v.optional(v.string()), before: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!billingSetUp()) return null;
    const before = args.before ?? Date.now();

    const { page, continueCursor, isDone } = await ctx.db
      .query("organizations")
      .withIndex("by_status_and_trialEndsAt", (q) => q.eq("status", "trialing").gt("trialEndsAt", 0).lt("trialEndsAt", before))
      .paginate({ cursor: args.cursor ?? null, numItems: TRIALS_PER_RUN });

    for (const org of page) {
      // Only expire if no active Stripe subscription
      if (!org.stripeSubscriptionId) {
        // Kept for the billing screen to read, which says what there is to do. No notification.
        await ctx.db.patch(org._id, { status: "past_due" });
      }
    }

    if (!isDone) await ctx.scheduler.runAfter(0, internal.trialManager.expireTrials, { cursor: continueCursor, before });
    return null;
  },
});

/** Past due only because the trial ran out: every other way there (a payment that failed) leaves a Stripe customer. */
const onlyTrialEnded = (org: Doc<"organizations">) => org.status === "past_due" && neverPaid(org) && trialPassed(org, Date.now());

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
