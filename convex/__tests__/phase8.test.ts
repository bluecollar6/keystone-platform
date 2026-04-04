import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

// ─── Platform Admin Stats ───────────────────────────────────────────────────

describe("admin:platformStats", () => {
  it("should return correct counts for orgs, users, contacts", async () => {
    const t = createTestConvex();

    // Create a few orgs with different tiers and statuses
    const orgAId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Solo Shop",
      subdomain: "solo-shop",
      tier: "solo",
      status: "active",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Team Office",
      subdomain: "team-office",
      tier: "team",
      status: "active",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_c",
      name: "Trialing Agent",
      subdomain: "trialing-agent",
      tier: "solo",
      status: "trialing",
    });

    // Add contacts to org_a
    await createTestContact(t, orgAId, {
      primaryName: "Contact 1",
      primaryEmail: "c1@example.com",
    });
    await createTestContact(t, orgAId, {
      primaryName: "Contact 2",
      primaryEmail: "c2@example.com",
    });

    // platformStats is a public query (admin-only access enforced at API layer)
    const stats = await t.query(internal.admin.platformStats, {});

    expect(stats.totalOrgs).toBe(3);
    expect(stats.activeOrgs).toBe(2);
    expect(stats.trialingOrgs).toBe(1);
    expect(stats.canceledOrgs).toBe(0);
    expect(stats.soloCount).toBe(2);
    expect(stats.teamCount).toBe(1);
    expect(stats.brokerageCount).toBe(0);
    expect(stats.totalContacts).toBe(2);
    // MRR = solo($49) + team($99) = $148
    expect(stats.mrr).toBe(148);
  });
});

// ─── Org List ───────────────────────────────────────────────────────────────

describe("admin:orgList", () => {
  it("should return all orgs and support search/filter", async () => {
    const t = createTestConvex();

    await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Alpha Realty",
      subdomain: "alpha",
      tier: "solo",
      status: "active",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Beta Homes",
      subdomain: "beta",
      tier: "team",
      status: "active",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_c",
      name: "Gamma Group",
      subdomain: "gamma",
      tier: "brokerage",
      status: "canceled",
    });

    // All orgs
    const all = await t.query(internal.admin.orgList, {});
    expect(all).toHaveLength(3);

    // Filter by status
    const active = await t.query(internal.admin.orgList, { status: "active" });
    expect(active).toHaveLength(2);

    // Filter by tier
    const soloOrgs = await t.query(internal.admin.orgList, { tier: "solo" });
    expect(soloOrgs).toHaveLength(1);
    expect(soloOrgs[0].name).toBe("Alpha Realty");

    // Search by name
    const searched = await t.query(internal.admin.orgList, { search: "beta" });
    expect(searched).toHaveLength(1);
    expect(searched[0].name).toBe("Beta Homes");

    // Search by subdomain
    const bySubdomain = await t.query(internal.admin.orgList, { search: "gamma" });
    expect(bySubdomain).toHaveLength(1);
    expect(bySubdomain[0].name).toBe("Gamma Group");
  });
});

// ─── Org Detail ─────────────────────────────────────────────────────────────

describe("admin:orgDetail", () => {
  it("should return full org info with counts", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_detail",
      name: "Detail Org",
      subdomain: "detail",
      tier: "team",
      status: "active",
    });

    // Add contacts
    await createTestContact(t, orgId, {
      primaryName: "Alice",
      primaryEmail: "alice@example.com",
    });
    await createTestContact(t, orgId, {
      primaryName: "Bob",
      primaryEmail: "bob@example.com",
    });
    // Add a soft-deleted contact (should not count)
    await createTestContact(t, orgId, {
      primaryName: "Deleted",
      primaryEmail: "deleted@example.com",
      deletedAt: Date.now(),
    });

    const detail = await t.query(internal.admin.orgDetail, { orgId });

    expect(detail).not.toBeNull();
    expect(detail!.name).toBe("Detail Org");
    expect(detail!.tier).toBe("team");
    expect(detail!.contactCount).toBe(2); // Excludes soft-deleted
  });

  it("should return null for nonexistent org", async () => {
    const t = createTestConvex();
    // Create a dummy org to get a valid-format ID, then delete it
    const orgId = await createTestOrg(t, { clerkOrgId: "org_temp" });
    await t.run(async (ctx) => {
      await ctx.db.delete(orgId);
    });

    const detail = await t.query(internal.admin.orgDetail, { orgId });
    expect(detail).toBeNull();
  });
});

// ─── Feature Flags CRUD ─────────────────────────────────────────────────────

describe("featureFlagsCrud:create/toggle/remove", () => {
  it("should create a feature flag and list it", async () => {
    const t = createTestConvex();

    const flagId = await t.mutation(internal.featureFlagsCrud.create, {
      name: "new_search_ui",
      description: "New property search interface",
      isEnabled: true,
      scope: "global",
    });

    expect(flagId).toBeDefined();

    const flags = await t.query(internal.featureFlagsCrud.list, {});
    expect(flags).toHaveLength(1);
    expect(flags[0].name).toBe("new_search_ui");
    expect(flags[0].isEnabled).toBe(true);
    expect(flags[0].scope).toBe("global");
  });

  it("should toggle a feature flag on and off", async () => {
    const t = createTestConvex();

    const flagId = await t.mutation(internal.featureFlagsCrud.create, {
      name: "beta_feature",
      isEnabled: true,
      scope: "global",
    });

    // Toggle off
    await t.mutation(internal.featureFlagsCrud.toggle, { id: flagId });
    let flag = await t.query(internal.featureFlagsCrud.get, { id: flagId });
    expect(flag!.isEnabled).toBe(false);

    // Toggle back on
    await t.mutation(internal.featureFlagsCrud.toggle, { id: flagId });
    flag = await t.query(internal.featureFlagsCrud.get, { id: flagId });
    expect(flag!.isEnabled).toBe(true);
  });

  it("should remove a feature flag", async () => {
    const t = createTestConvex();

    const flagId = await t.mutation(internal.featureFlagsCrud.create, {
      name: "temp_flag",
      isEnabled: false,
      scope: "global",
    });

    await t.mutation(internal.featureFlagsCrud.remove, { id: flagId });

    const flag = await t.query(internal.featureFlagsCrud.get, { id: flagId });
    expect(flag).toBeNull();
  });
});

describe("featureFlagsCrud:create prevents duplicate names", () => {
  it("should throw when creating a flag with an existing name", async () => {
    const t = createTestConvex();

    await t.mutation(internal.featureFlagsCrud.create, {
      name: "unique_flag",
      isEnabled: true,
      scope: "global",
    });

    await expect(
      t.mutation(internal.featureFlagsCrud.create, {
        name: "unique_flag",
        isEnabled: false,
        scope: "tier",
        tiers: ["solo"],
      })
    ).rejects.toThrow('Feature flag "unique_flag" already exists');
  });
});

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
