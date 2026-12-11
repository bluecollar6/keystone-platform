import { describe, it, expect } from "vitest";
import { createTestConvex, createTestOrg } from "./helpers.test";

// The platform admin's functions are tested in platformAdmin.test.ts.

// ─── Feature Flag Evaluation (isFeatureEnabled) ─────────────────────────────

describe("featureFlags:isFeatureEnabled", () => {
  it("global scope: returns true for any org when enabled", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      tier: "solo",
    });

    // Insert a global flag directly
    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "global_feature",
        isEnabled: true,
        scope: "global",
      });
    });

    // We test isFeatureEnabled by calling it from within a run block
    const { isFeatureEnabled } = await import("../featureFlags");
    const enabled = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "global_feature");
    });

    expect(enabled).toBe(true);
  });

  it("global scope: returns false when disabled", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      tier: "solo",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "disabled_feature",
        isEnabled: false,
        scope: "global",
      });
    });

    const { isFeatureEnabled } = await import("../featureFlags");
    const enabled = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "disabled_feature");
    });

    expect(enabled).toBe(false);
  });

  it("tier scope: returns true only for matching tiers", async () => {
    const t = createTestConvex();

    const soloOrgId = await createTestOrg(t, {
      clerkOrgId: "org_solo",
      subdomain: "solo",
      tier: "solo",
    });
    const teamOrgId = await createTestOrg(t, {
      clerkOrgId: "org_team",
      subdomain: "team",
      tier: "team",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "team_only_feature",
        isEnabled: true,
        scope: "tier",
        tiers: ["team", "brokerage"],
      });
    });

    const { isFeatureEnabled } = await import("../featureFlags");

    const enabledForSolo = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, soloOrgId, "team_only_feature");
    });
    expect(enabledForSolo).toBe(false);

    const enabledForTeam = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, teamOrgId, "team_only_feature");
    });
    expect(enabledForTeam).toBe(true);
  });

  it("org scope: returns true only for listed org IDs", async () => {
    const t = createTestConvex();

    const orgA = await createTestOrg(t, {
      clerkOrgId: "org_a",
      subdomain: "org-a",
    });
    const orgB = await createTestOrg(t, {
      clerkOrgId: "org_b",
      subdomain: "org-b",
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "org_specific",
        isEnabled: true,
        scope: "org",
        orgIds: [orgA],
      });
    });

    const { isFeatureEnabled } = await import("../featureFlags");

    const enabledForA = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgA, "org_specific");
    });
    expect(enabledForA).toBe(true);

    const enabledForB = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgB, "org_specific");
    });
    expect(enabledForB).toBe(false);
  });

  it("percentage scope: deterministic based on orgId", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_pct",
      subdomain: "pct",
    });

    // 100% rollout should always be true
    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "full_rollout",
        isEnabled: true,
        scope: "percentage",
        percentage: 100,
      });
    });

    const { isFeatureEnabled } = await import("../featureFlags");

    const enabled = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "full_rollout");
    });
    expect(enabled).toBe(true);

    // 0% rollout should always be false
    await t.run(async (ctx) => {
      await ctx.db.insert("featureFlags", {
        name: "zero_rollout",
        isEnabled: true,
        scope: "percentage",
        percentage: 0,
      });
    });

    const disabled = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "zero_rollout");
    });
    expect(disabled).toBe(false);
  });

  it("returns false for nonexistent feature flag", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_a",
    });

    const { isFeatureEnabled } = await import("../featureFlags");

    const enabled = await t.run(async (ctx) => {
      return await isFeatureEnabled(ctx, orgId, "nonexistent_flag");
    });
    expect(enabled).toBe(false);
  });
});
