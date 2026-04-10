import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

describe("Behavioral Scoring", () => {
  describe("recalculateScore", () => {
    it("should calculate score from activity weights within 30-day window", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_score" });

      const now = Date.now();
      const day = 86400000;
      const contactId = await createTestContact(t, orgId);

      // Insert activities within 30 days
      await t.run(async (ctx) => {
        // showing_request = 10 points
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "showing_request",
          timestamp: now - day,
        });
        // listing_view = 1 point each (x3 = 3)
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "listing_view",
          timestamp: now - 2 * day,
        });
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "listing_view",
          timestamp: now - 3 * day,
        });
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "listing_view",
          timestamp: now - 4 * day,
        });
        // favorite = 3 points
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "favorite",
          timestamp: now - 5 * day,
        });
        // page_view = 0 points
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "page_view",
          timestamp: now - 6 * day,
        });
      });

      // Run recalculation
      const score = await t.mutation(internal.scoring.recalculateScore, {
        contactId,
      });

      // 10 + 1 + 1 + 1 + 3 + 0 = 16
      expect(score).toBe(16);

      // Verify it was persisted
      const contact = await t.run(async (ctx) => {
        return await ctx.db.get(contactId);
      });
      expect(contact!.behavioralScore).toBe(16);
    });

    it("should exclude activity older than 30 days", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_old" });

      const now = Date.now();
      const day = 86400000;
      const contactId = await createTestContact(t, orgId);

      await t.run(async (ctx) => {
        // Within 30 days: showing_request = 10
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "showing_request",
          timestamp: now - 5 * day,
        });
        // Outside 30 days: favorite = 3 (should be excluded)
        await ctx.db.insert("contactActivity", {
          organizationId: orgId,
          contactId,
          activityType: "favorite",
          timestamp: now - 35 * day,
        });
      });

      const score = await t.mutation(internal.scoring.recalculateScore, {
        contactId,
      });

      // Only showing_request counts
      expect(score).toBe(10);
    });

    it("should return 0 for contact with no activity", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_empty" });
      const contactId = await createTestContact(t, orgId);

      const score = await t.mutation(internal.scoring.recalculateScore, {
        contactId,
      });

      expect(score).toBe(0);
    });

    it("should apply correct weight for each activity type", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_weights" });
      const contactId = await createTestContact(t, orgId);

      const now = Date.now();

      const expectedWeights: [string, number][] = [
        ["listing_view", 1],
        ["search", 1],
        ["favorite", 3],
        ["showing_request", 10],
        ["email_open", 1],
        ["email_click", 2],
        ["page_view", 0],
        ["open_house_visit", 5],
        ["qr_scan", 1],
      ];

      // Insert one of each type
      await t.run(async (ctx) => {
        for (const [type] of expectedWeights) {
          await ctx.db.insert("contactActivity", {
            organizationId: orgId,
            contactId,
            activityType: type as any,
            timestamp: now,
          });
        }
      });

      const score = await t.mutation(internal.scoring.recalculateScore, {
        contactId,
      });

      const expectedTotal = expectedWeights.reduce((sum, [, w]) => sum + w, 0);
      // 1 + 1 + 3 + 10 + 1 + 2 + 0 + 5 + 1 = 24
      expect(expectedTotal).toBe(24);
      expect(score).toBe(expectedTotal);
    });
  });

  describe("getHotLeads", () => {
    it("should return contacts sorted by score descending", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_hot" });
      const asOrg = t.withIdentity(makeIdentity("org_hot"));

      const now = Date.now();

      await t.run(async (ctx) => {
        await ctx.db.insert("contacts", {
          organizationId: orgId,
          primaryName: "Medium",
          behavioralScore: 10,
          createdAt: now,
          source: "website",
        });
        await ctx.db.insert("contacts", {
          organizationId: orgId,
          primaryName: "Highest",
          behavioralScore: 50,
          createdAt: now,
          source: "website",
        });
        await ctx.db.insert("contacts", {
          organizationId: orgId,
          primaryName: "Low",
          behavioralScore: 3,
          createdAt: now,
          source: "website",
        });
      });

      const leads = await asOrg.query(api.scoring.getHotLeads, { limit: 10 });

      expect(leads).toHaveLength(3);
      expect(leads[0].primaryName).toBe("Highest");
      expect(leads[1].primaryName).toBe("Medium");
      expect(leads[2].primaryName).toBe("Low");
    });

    it("should exclude deleted contacts", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_del" });
      const asOrg = t.withIdentity(makeIdentity("org_del"));

      const now = Date.now();

      await t.run(async (ctx) => {
        await ctx.db.insert("contacts", {
          organizationId: orgId,
          primaryName: "Active",
          behavioralScore: 20,
          createdAt: now,
          source: "website",
        });
        await ctx.db.insert("contacts", {
          organizationId: orgId,
          primaryName: "Deleted",
          behavioralScore: 99,
          deletedAt: now,
          createdAt: now,
          source: "website",
        });
      });

      const leads = await asOrg.query(api.scoring.getHotLeads, { limit: 10 });

      expect(leads).toHaveLength(1);
      expect(leads[0].primaryName).toBe("Active");
    });

    it("should respect the limit parameter", async () => {
      const t = createTestConvex();
      const orgId = await createTestOrg(t, { clerkOrgId: "org_limit" });
      const asOrg = t.withIdentity(makeIdentity("org_limit"));

      const now = Date.now();

      await t.run(async (ctx) => {
        for (let i = 0; i < 5; i++) {
          await ctx.db.insert("contacts", {
            organizationId: orgId,
            primaryName: `Contact ${i}`,
            behavioralScore: (i + 1) * 10,
            createdAt: now,
            source: "website",
          });
        }
      });

      const leads = await asOrg.query(api.scoring.getHotLeads, { limit: 3 });

      expect(leads).toHaveLength(3);
      expect(leads[0].behavioralScore).toBe(50);
    });
  });
});
