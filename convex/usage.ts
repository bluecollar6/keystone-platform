import { query, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";
import { billingSetUp, neverPaid } from "./lib/billingCatalog";

/**
 * What the workspace has sent since the first of the month (UTC), and whether anyone can pay here: the settings page
 * shows a plan or a price only when `billingSetUp` is true. No limits here: nothing is stopped at one. `now` is the
 * asker's clock, as a query must not read one: it only picks the month, and says nothing about the trial.
 */
export const getSent = query({
  args: { now: v.number() },
  returns: v.object({
    emailsSent: v.number(), smsSent: v.number(), since: v.number(), billingSetUp: v.boolean(),
    /** The trial's end, past or to come: the page compares it with its own clock. Null when there is none, or once paying. */
    trialEndsAt: v.union(v.number(), v.null()),
    /** Nothing was ever paid, so no payment can have failed. */
    neverPaid: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const since = getMonthStart(args.now);
    if (Number.isNaN(since)) throw new Error("That is not a time.");
    const ledger = await ctx.db
      .query("usageLedger")
      .withIndex("by_organizationId_billingPeriodStart", (q) => q.eq("organizationId", org._id).gte("billingPeriodStart", since))
      .first();
    return {
      emailsSent: ledger?.emailsSent ?? 0,
      smsSent: ledger?.smsSent ?? 0,
      since,
      billingSetUp: billingSetUp(),
      trialEndsAt: org.status === "trialing" || org.status === "past_due" ? (org.trialEndsAt ?? null) : null,
      neverPaid: neverPaid(org),
    };
  },
});

/**
 * Get current billing period usage for the org.
 */
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const now = Date.now();
    const periodStart = getMonthStart(now);

    const ledger = await ctx.db
      .query("usageLedger")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .filter((q) => q.gte(q.field("billingPeriodStart"), periodStart))
      .first();

    if (!ledger) {
      const limits = getUsageLimits(org.tier);
      return {
        emailsSent: 0,
        emailsLimit: limits.emailsLimit,
        smsSent: 0,
        smsLimit: limits.smsLimit,
        billingPeriodStart: periodStart,
        billingPeriodEnd: getMonthEnd(now),
        tier: org.tier,
      };
    }

    return {
      emailsSent: ledger.emailsSent,
      emailsLimit: ledger.emailsLimit,
      smsSent: ledger.smsSent,
      smsLimit: ledger.smsLimit,
      billingPeriodStart: ledger.billingPeriodStart,
      billingPeriodEnd: ledger.billingPeriodEnd,
      tier: org.tier,
    };
  },
});

/**
 * Check if sending is allowed (under limit).
 * Returns { allowed, reason? }
 */
export const checkLimit = query({
  args: {
    channel: v.union(v.literal("email"), v.literal("sms")),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const now = Date.now();
    const periodStart = getMonthStart(now);

    const ledger = await ctx.db
      .query("usageLedger")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .filter((q) => q.gte(q.field("billingPeriodStart"), periodStart))
      .first();

    if (!ledger) return { allowed: true };

    if (args.channel === "email") {
      if (ledger.emailsSent >= ledger.emailsLimit) {
        return {
          allowed: false,
          reason: `Email limit reached (${ledger.emailsSent}/${ledger.emailsLimit}). Upgrade your plan for more.`,
        };
      }
    } else {
      if (ledger.smsSent >= ledger.smsLimit) {
        return {
          allowed: false,
          reason: `SMS limit reached (${ledger.smsSent}/${ledger.smsLimit}). Upgrade your plan for more.`,
        };
      }
    }

    return { allowed: true };
  },
});

/**
 * Create usage warning alerts at 80% and 100%.
 * Called after incrementing usage.
 * Not called anywhere yet, on purpose: its words ("Sends are blocked until you upgrade") become true only once sends
 * are really blocked at the plan limit (B29), which is what will call it.
 */
export const checkAndAlert = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    channel: v.union(v.literal("email"), v.literal("sms")),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const periodStart = getMonthStart(now);

    const ledger = await ctx.db
      .query("usageLedger")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .filter((q) => q.gte(q.field("billingPeriodStart"), periodStart))
      .first();

    if (!ledger) return;

    const sent =
      args.channel === "email" ? ledger.emailsSent : ledger.smsSent;
    const limit =
      args.channel === "email" ? ledger.emailsLimit : ledger.smsLimit;
    const label = args.channel === "email" ? "emails" : "SMS messages";
    const pct = limit > 0 ? sent / limit : 0;

    // Check for 80% warning (only alert once per period per channel)
    if (pct >= 0.8 && pct < 1.0) {
      const existingAlert = await ctx.db
        .query("alerts")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", args.organizationId)
        )
        .filter((q) =>
          q.and(
            q.eq(q.field("type"), "system"),
            q.gte(q.field("createdAt"), periodStart)
          )
        )
        .collect();

      const already = existingAlert.find((a) =>
        a.message.includes(`80% of your ${label}`)
      );

      if (!already) {
        await ctx.db.insert("alerts", {
          organizationId: args.organizationId,
          type: "system",
          message: `You've used 80% of your ${label} this month (${sent}/${limit}). Consider upgrading your plan.`,
          isRead: false,
          createdAt: Date.now(),
        });
      }
    }

    // Check for 100% limit reached
    if (pct >= 1.0) {
      const existingAlert = await ctx.db
        .query("alerts")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", args.organizationId)
        )
        .filter((q) =>
          q.and(
            q.eq(q.field("type"), "system"),
            q.gte(q.field("createdAt"), periodStart)
          )
        )
        .collect();

      const already = existingAlert.find((a) =>
        a.message.includes(`${label} limit reached`)
      );

      if (!already) {
        await ctx.db.insert("alerts", {
          organizationId: args.organizationId,
          type: "system",
          message: `Your ${label} limit reached (${sent}/${limit}). Sends are blocked until you upgrade.`,
          isRead: false,
          createdAt: Date.now(),
        });
      }
    }
  },
});

function getUsageLimits(tier: string) {
  switch (tier) {
    case "team":
      return { emailsLimit: 15000, smsLimit: 1500 };
    case "brokerage":
      return { emailsLimit: 50000, smsLimit: 5000 };
    default:
      return { emailsLimit: 5000, smsLimit: 500 };
  }
}

function getMonthStart(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function getMonthEnd(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(
    d.getFullYear(),
    d.getMonth() + 1,
    0,
    23,
    59,
    59,
    999
  ).getTime();
}
