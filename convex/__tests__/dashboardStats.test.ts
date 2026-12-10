import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

// Midday here, whenever this runs: "two hours from now" is tomorrow after 10 PM.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 9, 12) }));
afterEach(() => void vi.useRealTimers());

describe("dashboardStats.get", () => {
  it("should return zero counts for an empty org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_stats" });
    const asOrg = t.withIdentity(makeIdentity("org_stats"));

    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const stats = await asOrg.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    expect(stats.todayShowingsCount).toBe(0);
    expect(stats.activeTransactionCount).toBe(0);
    expect(stats.pendingTransactionValue).toBe(0);
    expect(stats.pendingTransactionCount).toBe(0);
    expect(stats.newLeadsCount).toBe(0);
    expect(stats.upcomingShowings).toHaveLength(0);
    expect(stats.hotLeads).toHaveLength(0);
    expect(stats.recentActivity).toHaveLength(0);
  });

  it("should count new leads created within the last 7 days", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_leads" });
    const asOrg = t.withIdentity(makeIdentity("org_leads"));

    const now = Date.now();
    const day = 86400000;

    // Create 3 contacts: 1 today, 1 three days ago, 1 ten days ago
    await t.run(async (ctx) => {
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "New Today",
        createdAt: now,
        source: "manual",
      });
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Three Days Ago",
        createdAt: now - 3 * day,
        source: "manual",
      });
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Ten Days Ago",
        createdAt: now - 10 * day,
        source: "manual",
      });
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const stats = await asOrg.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    // Only 2 contacts are within 7 days
    expect(stats.newLeadsCount).toBe(2);
  });

  it("should exclude soft-deleted contacts from new leads count", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_deleted" });
    const asOrg = t.withIdentity(makeIdentity("org_deleted"));

    const now = Date.now();

    await t.run(async (ctx) => {
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Active Lead",
        createdAt: now,
        source: "manual",
      });
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Deleted Lead",
        createdAt: now,
        source: "manual",
        deletedAt: now,
      });
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const stats = await asOrg.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    expect(stats.newLeadsCount).toBe(1);
  });

  it("should count active and pending transactions separately", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_txns" });
    const asOrg = t.withIdentity(makeIdentity("org_txns"));

    const now = Date.now();
    const contactId = await createTestContact(t, orgId);

    await t.run(async (ctx) => {
      await ctx.db.insert("transactions", {
        organizationId: orgId,
        contactId,
        propertyAddress: "123 Main St",
        price: 500000,
        type: "buyer",
        status: "active",
        createdAt: now,
      });
      await ctx.db.insert("transactions", {
        organizationId: orgId,
        contactId,
        propertyAddress: "456 Oak Ave",
        price: 300000,
        type: "seller",
        status: "active",
        createdAt: now,
      });
      await ctx.db.insert("transactions", {
        organizationId: orgId,
        contactId,
        propertyAddress: "789 Elm St",
        price: 750000,
        type: "buyer",
        status: "pending",
        createdAt: now,
      });
      await ctx.db.insert("transactions", {
        organizationId: orgId,
        contactId,
        propertyAddress: "321 Pine Rd",
        price: 250000,
        type: "buyer",
        status: "closed",
        createdAt: now,
      });
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const stats = await asOrg.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    expect(stats.activeTransactionCount).toBe(2);
    expect(stats.pendingTransactionCount).toBe(1);
    expect(stats.pendingTransactionValue).toBe(750000);
  });

  it("should count today showings using client-provided timestamps", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_showings" });
    const asOrg = t.withIdentity(makeIdentity("org_showings"));

    const now = Date.now();
    const contactId = await createTestContact(t, orgId);

    // Create a listing for showings
    const listingId = await t.run(async (ctx) => {
      return await ctx.db.insert("listings", {
        organizationId: orgId,
        mlsId: "TEST-001",
        address: "100 Test St",
        city: "Naples",
        state: "FL",
        zip: "34108",
        price: 1000000,
        beds: 3,
        baths: 2,
        sqft: 2000,
        propertyType: "singleFamily",
        mlsStatus: "active",
        lastSyncedAt: now,
      });
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    await t.run(async (ctx) => {
      // Showing today (2 hours from now)
      await ctx.db.insert("showingRequests", {
        organizationId: orgId,
        contactId,
        listingId,
        preferredDateTime: now + 2 * 3600000,
        status: "confirmed",
        createdAt: now,
      });
      // Showing today but canceled
      await ctx.db.insert("showingRequests", {
        organizationId: orgId,
        contactId,
        listingId,
        preferredDateTime: now + 4 * 3600000,
        status: "canceled",
        createdAt: now,
      });
      // Showing tomorrow
      await ctx.db.insert("showingRequests", {
        organizationId: orgId,
        contactId,
        listingId,
        preferredDateTime: todayEnd.getTime() + 86400000,
        status: "pending",
        createdAt: now,
      });
    });

    const stats = await asOrg.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    // Only 1 today showing (confirmed). Canceled excluded. Tomorrow excluded.
    expect(stats.todayShowingsCount).toBe(1);
    // Upcoming: today confirmed + tomorrow pending = 2
    expect(stats.upcomingShowings).toHaveLength(2);
  });

  it("should return hot leads sorted by behavioral score", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_hotleads" });
    const asOrg = t.withIdentity(makeIdentity("org_hotleads"));

    const now = Date.now();

    await t.run(async (ctx) => {
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "High Score",
        behavioralScore: 50,
        createdAt: now,
        source: "website",
      });
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Low Score",
        behavioralScore: 5,
        createdAt: now,
        source: "website",
      });
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "No Score",
        createdAt: now,
        source: "website",
      });
      await ctx.db.insert("contacts", {
        organizationId: orgId,
        primaryName: "Deleted High Score",
        behavioralScore: 99,
        deletedAt: now,
        createdAt: now,
        source: "website",
      });
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const stats = await asOrg.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    // 2 leads with scores > 0 (deleted excluded, no-score excluded)
    expect(stats.hotLeads).toHaveLength(2);
    expect(stats.hotLeads[0].name).toBe("High Score");
    expect(stats.hotLeads[0].score).toBe(50);
    expect(stats.hotLeads[1].name).toBe("Low Score");
    expect(stats.hotLeads[1].score).toBe(5);
  });

  it("should not leak data across organizations", async () => {
    const t = createTestConvex();
    const orgIdA = await createTestOrg(t, { clerkOrgId: "org_iso_a", subdomain: "iso-a" });
    const orgIdB = await createTestOrg(t, { clerkOrgId: "org_iso_b", subdomain: "iso-b" });
    const asOrgA = t.withIdentity(makeIdentity("org_iso_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_iso_b"));

    const now = Date.now();

    // Add data to org A only
    await t.run(async (ctx) => {
      const contactId = await ctx.db.insert("contacts", {
        organizationId: orgIdA,
        primaryName: "Org A Contact",
        behavioralScore: 80,
        createdAt: now,
        source: "manual",
      });
      await ctx.db.insert("transactions", {
        organizationId: orgIdA,
        contactId,
        propertyAddress: "Org A Property",
        price: 1000000,
        type: "buyer",
        status: "active",
        createdAt: now,
      });
    });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const statsB = await asOrgB.query(api.dashboardStats.get, {
      todayStart: todayStart.getTime(),
      todayEnd: todayEnd.getTime(),
    });

    // Org B should see nothing from Org A
    expect(statsB.activeTransactionCount).toBe(0);
    expect(statsB.newLeadsCount).toBe(0);
    expect(statsB.hotLeads).toHaveLength(0);
  });
});
