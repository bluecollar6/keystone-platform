import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
import { isFeatureEnabled } from "../featureFlags";

// ─── Stripe Webhook Handlers ─────────────────────────────────────────────────

describe("Phase 3: stripe.handleCheckoutCompleted", () => {
  it("should update org with Stripe IDs and set status to active", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_checkout",
      status: "trialing",
      tier: "solo",
    });

    await t.mutation(internal.stripe.handleCheckoutCompleted, {
      organizationId: orgId,
      stripeCustomerId: "cus_test_123",
      stripeSubscriptionId: "sub_test_456",
      tier: "team",
    });

    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgId);
      expect(org!.stripeCustomerId).toBe("cus_test_123");
      expect(org!.stripeSubscriptionId).toBe("sub_test_456");
      expect(org!.tier).toBe("team");
      expect(org!.status).toBe("active");
    });
  });
});

describe("Phase 3: stripe.handleInvoicePaid", () => {
  it("should set status to active", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_invoice",
      status: "past_due",
    });

    // Set stripe customer ID so the handler can find the org
    await t.run(async (ctx) => {
      await ctx.db.patch(orgId, { stripeCustomerId: "cus_invoice_123" });
    });

    await t.mutation(internal.stripe.handleInvoicePaid, {
      stripeCustomerId: "cus_invoice_123",
    });

    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgId);
      expect(org!.status).toBe("active");
    });
  });
});

describe("Phase 3: stripe.handlePaymentFailed", () => {
  it("should set status to past_due and create an alert", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_failed",
      status: "active",
    });

    await t.run(async (ctx) => {
      await ctx.db.patch(orgId, { stripeCustomerId: "cus_failed_123" });
    });

    await t.mutation(internal.stripe.handlePaymentFailed, {
      stripeCustomerId: "cus_failed_123",
    });

    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgId);
      expect(org!.status).toBe("past_due");

      // Verify alert was created
      const alerts = await ctx.db
        .query("alerts")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", orgId)
        )
        .collect();
      expect(alerts).toHaveLength(1);
      expect(alerts[0].type).toBe("system");
      expect(alerts[0].message).toContain("Payment failed");
      expect(alerts[0].isRead).toBe(false);
    });
  });
});

describe("Phase 3: stripe.handleSubscriptionDeleted", () => {
  it("should set status to canceled", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_deleted",
      status: "active",
    });

    await t.run(async (ctx) => {
      await ctx.db.patch(orgId, {
        stripeSubscriptionId: "sub_to_delete",
      });
    });

    await t.mutation(internal.stripe.handleSubscriptionDeleted, {
      stripeSubscriptionId: "sub_to_delete",
    });

    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgId);
      expect(org!.status).toBe("canceled");
    });
  });
});

// ─── Usage ───────────────────────────────────────────────────────────────────

describe("Phase 3: usage.getCurrent", () => {
  it("should return correct period data with default limits when no ledger exists", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_usage", tier: "solo" });
    const asOrg = t.withIdentity(makeIdentity("org_usage"));

    const usage = await asOrg.query(api.usage.getCurrent, {});

    expect(usage.emailsSent).toBe(0);
    expect(usage.smsSent).toBe(0);
    expect(usage.emailsLimit).toBe(5000);
    expect(usage.smsLimit).toBe(500);
    expect(usage.tier).toBe("solo");
    expect(usage.billingPeriodStart).toBeGreaterThan(0);
    expect(usage.billingPeriodEnd).toBeGreaterThan(usage.billingPeriodStart);
  });

  it("should return existing ledger data when ledger exists", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_usage2",
      tier: "team",
    });
    const asOrg = t.withIdentity(makeIdentity("org_usage2"));

    // Create a usage ledger for the current month
    const now = Date.now();
    const periodStart = new Date(
      new Date(now).getFullYear(),
      new Date(now).getMonth(),
      1
    ).getTime();
    const periodEnd = new Date(
      new Date(now).getFullYear(),
      new Date(now).getMonth() + 1,
      0,
      23,
      59,
      59,
      999
    ).getTime();

    await t.run(async (ctx) => {
      await ctx.db.insert("usageLedger", {
        organizationId: orgId,
        billingPeriodStart: periodStart,
        billingPeriodEnd: periodEnd,
        emailsSent: 150,
        emailsLimit: 15000,
        smsSent: 25,
        smsLimit: 1500,
      });
    });

    const usage = await asOrg.query(api.usage.getCurrent, {});
    expect(usage.emailsSent).toBe(150);
    expect(usage.smsSent).toBe(25);
    expect(usage.emailsLimit).toBe(15000);
    expect(usage.smsLimit).toBe(1500);
    expect(usage.tier).toBe("team");
  });
});

describe("Phase 3: usage.checkLimit", () => {
  it("should return allowed=true when under limit", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_limit",
      tier: "solo",
    });
    const asOrg = t.withIdentity(makeIdentity("org_limit"));

    // No ledger yet: should be allowed
    const result = await asOrg.query(api.usage.checkLimit, {
      channel: "email",
    });
    expect(result.allowed).toBe(true);
  });

  it("should return allowed=false when at limit", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_limit2",
      tier: "solo",
    });
    const asOrg = t.withIdentity(makeIdentity("org_limit2"));

    const now = Date.now();
    const periodStart = new Date(
      new Date(now).getFullYear(),
      new Date(now).getMonth(),
      1
    ).getTime();
    const periodEnd = new Date(
      new Date(now).getFullYear(),
      new Date(now).getMonth() + 1,
      0,
      23,
      59,
      59,
      999
    ).getTime();

    await t.run(async (ctx) => {
      await ctx.db.insert("usageLedger", {
        organizationId: orgId,
        billingPeriodStart: periodStart,
        billingPeriodEnd: periodEnd,
        emailsSent: 5000,
        emailsLimit: 5000,
        smsSent: 500,
        smsLimit: 500,
      });
    });

    const emailResult = await asOrg.query(api.usage.checkLimit, {
      channel: "email",
    });
    expect(emailResult.allowed).toBe(false);
    expect(emailResult.reason).toContain("Email limit reached");

    const smsResult = await asOrg.query(api.usage.checkLimit, {
      channel: "sms",
    });
    expect(smsResult.allowed).toBe(false);
    expect(smsResult.reason).toContain("SMS limit reached");
  });
});

// ─── Feature Gates ───────────────────────────────────────────────────────────

describe("Phase 3: Feature gates - isFeatureEnabled (tier-based access)", () => {
  it("should grant access when org tier is in the flag's tier list", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_feat",
      tier: "team",
    });

    // Create a tier-scoped feature flag
    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "custom_domain",
        isEnabled: true,
        scope: "tier",
        tiers: ["team", "brokerage"],
      });
    });

    // Check access for team org
    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "custom_domain");
    });
    expect(hasAccess).toBe(true);
  });

  it("should deny access when org tier is not in the flag's tier list", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_feat_solo",
      tier: "solo",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "custom_domain",
        isEnabled: true,
        scope: "tier",
        tiers: ["team", "brokerage"],
      });
    });

    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "custom_domain");
    });
    expect(hasAccess).toBe(false);
  });

  it("should deny access when flag is disabled", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_feat_disabled",
      tier: "brokerage",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "beta_feature",
        isEnabled: false,
        scope: "global",
      });
    });

    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "beta_feature");
    });
    expect(hasAccess).toBe(false);
  });

  it("should grant access for global-scope enabled flags", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_feat_global",
      tier: "solo",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "general_feature",
        isEnabled: true,
        scope: "global",
      });
    });

    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "general_feature");
    });
    expect(hasAccess).toBe(true);
  });

  it("should return false for a nonexistent flag", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_feat_none",
      tier: "solo",
    });

    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "nonexistent_feature");
    });
    expect(hasAccess).toBe(false);
  });
});

describe("Phase 3: Feature gates - getEffectiveTier (trial behavior)", () => {
  it("should return the org tier even during trial", async () => {
    const t = createTestConvex();
    // Org is trialing but was created with team tier
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_trial",
      tier: "team",
      status: "trialing",
    });

    // A tier-scoped feature requiring team should work during trial
    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "team_feature",
        isEnabled: true,
        scope: "tier",
        tiers: ["team", "brokerage"],
      });
    });

    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "team_feature");
    });
    expect(hasAccess).toBe(true);

    // Verify the org is indeed in trial
    await t.run(async (ctx) => {
      const org = await ctx.db.get(orgId);
      expect(org!.status).toBe("trialing");
      expect(org!.tier).toBe("team");
    });
  });

  it("should use the tier field for feature access regardless of status", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_trial_solo",
      tier: "solo",
      status: "trialing",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "team_only",
        isEnabled: true,
        scope: "tier",
        tiers: ["team", "brokerage"],
      });
    });

    // Solo org in trial should NOT get team features
    const hasAccess = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "team_only");
    });
    expect(hasAccess).toBe(false);
  });
});
