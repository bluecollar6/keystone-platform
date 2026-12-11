import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
import { Id } from "../_generated/dataModel";

// ─── Verification ───────────────────────────────────────────────────────────

describe("verification:storeResult", () => {
  it("should store a verification result and retrieve it", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Alice",
      primaryEmail: "alice@example.com",
    });

    // Store via internal mutation
    const resultId = await t.mutation(internal.verification.storeResult, {
      organizationId: orgId,
      contactId,
      field: "primaryEmail",
      value: "alice@example.com",
      provider: "zerobounce",
      status: "valid",
    });

    expect(resultId).toBeDefined();

    // Retrieve via authenticated query
    const results = await asOrgA.query(api.verification.getForContact, {
      contactId,
    });
    expect(results).toHaveLength(1);
    expect(results[0].field).toBe("primaryEmail");
    expect(results[0].status).toBe("valid");
    expect(results[0].provider).toBe("zerobounce");
  });

  it("should update existing result instead of duplicating", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Bob",
      primaryEmail: "bob@example.com",
    });

    // Store initial result
    await t.mutation(internal.verification.storeResult, {
      organizationId: orgId,
      contactId,
      field: "primaryEmail",
      value: "bob@example.com",
      provider: "zerobounce",
      status: "unknown",
    });

    // Store updated result for the same field
    await t.mutation(internal.verification.storeResult, {
      organizationId: orgId,
      contactId,
      field: "primaryEmail",
      value: "bob@example.com",
      provider: "zerobounce",
      status: "valid",
    });

    // Should still be just one result (updated, not duplicated)
    const results = await asOrgA.query(api.verification.getForContact, {
      contactId,
    });
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe("valid");
  });
});

// ─── Audiences ──────────────────────────────────────────────────────────────

describe("audiences:create segment with filters", () => {
  it("should create a segment and calculate match count", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    // Create contacts with different tags
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Buyer Alice",
      primaryEmail: "alice@example.com",
      tags: ["buyer"],
    });
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Seller Bob",
      primaryEmail: "bob@example.com",
      tags: ["seller"],
    });
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Buyer Carol",
      primaryEmail: "carol@example.com",
      tags: ["buyer"],
    });

    const segmentId = await asOrgA.mutation(api.audiences.create, {
      name: "Active Buyers",
      description: "Contacts tagged as buyers",
      filters: {
        tags: ["buyer"],
      },
    });

    expect(segmentId).toBeDefined();

    const segments = await asOrgA.query(api.audiences.list, {});
    expect(segments).toHaveLength(1);
    expect(segments[0].name).toBe("Active Buyers");
    expect(segments[0].matchCount).toBe(2);
  });
});

describe("audiences:previewMatches", () => {
  it("should return matching contacts for given filters", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    await asOrgA.mutation(api.contacts.create, {
      primaryName: "With Email",
      primaryEmail: "has@example.com",
    });
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "No Email",
    });

    const preview = await asOrgA.query(api.audiences.previewMatches, {
      filters: { hasEmail: true },
    });

    expect(preview.count).toBe(1);
    expect(preview.sample).toHaveLength(1);
    expect(preview.sample[0].primaryName).toBe("With Email");
  });

  it("should filter by tags", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Tagged",
      primaryEmail: "tagged@example.com",
      tags: ["vip"],
    });
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Untagged",
      primaryEmail: "untagged@example.com",
    });

    const preview = await asOrgA.query(api.audiences.previewMatches, {
      filters: { tags: ["vip"] },
    });

    expect(preview.count).toBe(1);
    expect(preview.sample[0].primaryName).toBe("Tagged");
  });
});

// ─── Email Sync ─────────────────────────────────────────────────────────────

describe("emailSync:disconnectAccount", () => {
  it("stops the sync and forgets the tokens", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const userId = await t.run((ctx) =>
      ctx.db.insert("users", { clerkUserId: "user_test_default", organizationId: orgId, role: "owner", email: "agent@example.com", name: "Test Agent", createdAt: 1 }),
    );
    const accountId = await t.run((ctx) =>
      ctx.db.insert("emailSyncAccounts", {
        organizationId: orgId, userId, provider: "outlook", emailAddress: "agent@outlook.com", accessToken: "tok", refreshToken: "ref",
        isConnected: true, syncEnabled: true, syncMode: "contacts_only", connectedAt: 1,
      }),
    );

    await asOrgA.mutation(api.emailSync.disconnectAccount, { id: accountId });

    const accounts = await asOrgA.query(api.emailSync.listAccounts, {});
    expect(accounts).toMatchObject([{ isConnected: false, syncEnabled: false }]);
    const stored = await t.run((ctx) => ctx.db.get(accountId));
    expect([stored?.accessToken, stored?.refreshToken]).toEqual([undefined, undefined]);
  });
});

// ─── Multi-Tenant Isolation ─────────────────────────────────────────────────

describe("phase9:multi-tenant isolation", () => {
  it("Org A cannot see Org B audience segments", async () => {
    const t = createTestConvex();
    await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    await asOrgA.mutation(api.audiences.create, {
      name: "Org A Segment",
      filters: {},
    });
    await asOrgB.mutation(api.audiences.create, {
      name: "Org B Segment",
      filters: {},
    });

    const orgASegments = await asOrgA.query(api.audiences.list, {});
    expect(orgASegments).toHaveLength(1);
    expect(orgASegments[0].name).toBe("Org A Segment");

    const orgBSegments = await asOrgB.query(api.audiences.list, {});
    expect(orgBSegments).toHaveLength(1);
    expect(orgBSegments[0].name).toBe("Org B Segment");
  });

  it("Org A cannot disconnect Org B email sync account", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    const orgBId = await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b", "user_b"));

    // Create users for each org
    const userBId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        clerkUserId: "user_b",
        organizationId: orgBId,
        role: "owner",
        email: "agentb@example.com",
        name: "Agent B",
        createdAt: Date.now(),
      });
    });

    const accountId = await t.run((ctx) =>
      ctx.db.insert("emailSyncAccounts", {
        organizationId: orgBId, userId: userBId, provider: "gmail", emailAddress: "agentb@gmail.com",
        isConnected: true, syncEnabled: true, syncMode: "contacts_only", connectedAt: 1,
      }),
    );

    await expect(
      asOrgA.mutation(api.emailSync.disconnectAccount, { id: accountId })
    ).rejects.toThrow("Account not found");
  });

  it("Org A cannot see Org B verification results", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    const orgBId = await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    // Create contact in Org B
    const contactBId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Org B Contact",
      primaryEmail: "orgb@example.com",
    });

    // Store verification for that contact
    await t.mutation(internal.verification.storeResult, {
      organizationId: orgBId,
      contactId: contactBId,
      field: "primaryEmail",
      value: "orgb@example.com",
      provider: "zerobounce",
      status: "valid",
    });

    // Org A should get empty results when querying Org B's contact
    const results = await asOrgA.query(api.verification.getForContact, {
      contactId: contactBId,
    });
    expect(results).toEqual([]);
  });
});
