import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { COUNTED_KINDS, phrasesOf, weekNotice, type Counts } from "../lib/recentActivity";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

const DAY = 86_400_000;

/** A workspace, its people and what they did (`ago` ms back). */
async function people() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const settle = async () => {
    vi.useFakeTimers();
    try {
      await t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1));
    } finally {
      vi.useRealTimers();
    }
  };
  return {
    t, org, settle,
    add: (primaryName: string) => createTestContact(t, org, { primaryName }),
    did: (contactId: Id<"contacts">, activityType: Doc<"contactActivity">["activityType"], metadata?: Record<string, string>, ago = 0) =>
      t.run((ctx) => ctx.db.insert("contactActivity", { organizationId: org, contactId, activityType, timestamp: Date.now() - ago, metadata })),
    tick: async () => {
      await t.mutation(internal.scoring.processRecentActivity, {});
      await settle();
    },
    notices: () => t.run(async (ctx) => (await ctx.db.query("alerts").collect()).map((alert) => [alert.message, alert.contactId, alert.type])),
    points: async (id: Id<"contacts">) => (await t.run((ctx) => ctx.db.get(id)))?.behavioralScore,
  };
}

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
        // A mail program opens emails by itself.
        ["email_open", 0],
        ["email_click", 2],
        ["page_view", 0],
        ["open_house_visit", 5],
        // Anyone can scan it.
        ["qr_scan", 0],
        ["open_house_paper_sign_in", 0],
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
      // 1 + 1 + 3 + 10 + 2 + 5 = 22
      expect(expectedTotal).toBe(22);
      expect(score).toBe(expectedTotal);
    });

    it("counts homes, not presses, and a home saved and then un-saved counts for nothing", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      await s.did(ana, "favorite", { listingId: "home_1", action: "add" }, 5);
      await s.did(ana, "favorite", { listingId: "home_1", action: "remove" }, 4);
      expect(await s.t.mutation(internal.scoring.recalculateScore, { contactId: ana })).toBe(0);
      await s.did(ana, "favorite", { listingId: "home_1", action: "add" }, 3);
      await s.did(ana, "favorite", { listingId: "home_2", action: "add" }, 2);
      for (let at = 0; at < 4; at++) await s.did(ana, "listing_view", { listingId: "home_1" }, 1);
      expect(await s.t.mutation(internal.scoring.recalculateScore, { contactId: ana })).toBe(3 + 3 + 1);
    });

    it("writes nothing to a deleted person", async () => {
      const s = await people();
      const gone = await s.add("Gone");
      await s.did(gone, "showing_request");
      await s.t.run((ctx) => ctx.db.patch(gone, { deletedAt: 1 }));
      expect(await s.t.mutation(internal.scoring.recalculateScore, { contactId: gone })).toBeNull();
      expect(await s.points(gone)).toBeUndefined();
    });
  });

  describe("what one person did, for their page", () => {
    it("says it in words, the weightiest first, for the last 30 days only", async () => {
      const s = await people();
      const me = s.t.withIdentity(makeIdentity("org_a"));
      const ana = await s.add("Ana Ruiz");
      const now = Date.now() + 1;
      expect(await me.query(api.scoring.recentFor, { contactId: ana, now })).toEqual([]);
      await s.did(ana, "search");
      await s.did(ana, "favorite", { listingId: "home_1", action: "add" });
      await s.did(ana, "favorite", { listingId: "home_2", action: "add" });
      await s.did(ana, "showing_request", { listingId: "home_1" });
      // Not their own doing, or too long ago.
      await s.did(ana, "email_open");
      await s.did(ana, "listing_view", { listingId: "home_3" }, 31 * 86400000);
      expect(await me.query(api.scoring.recentFor, { contactId: ana, now })).toEqual(["asked to see a home", "saved 2 homes", "searched homes once"]);
    });

    it("says nothing of a deleted person or to another workspace, and refuses someone signed out", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      await s.did(ana, "search");
      await createTestOrg(s.t, { clerkOrgId: "org_b", subdomain: "b" });
      const args = { contactId: ana, now: Date.now() + 1 };
      const mine = s.t.withIdentity(makeIdentity("org_a"));
      expect(await mine.query(api.scoring.recentFor, args)).toHaveLength(1);
      expect(await s.t.withIdentity(makeIdentity("org_b")).query(api.scoring.recentFor, args)).toEqual([]);
      await expect(s.t.query(api.scoring.recentFor, args)).rejects.toThrow("Not authenticated");
      await s.t.run((ctx) => ctx.db.patch(ana, { deletedAt: 1 }));
      expect(await mine.query(api.scoring.recentFor, args)).toEqual([]);
    });

    it("refuses a time that is not one", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      const me = s.t.withIdentity(makeIdentity("org_a"));
      for (const now of [NaN, Infinity, -1, 0, 1e300]) {
        await expect(me.query(api.scoring.recentFor, { contactId: ana, now })).rejects.toThrow("not a time");
      }
    });
  });

  describe("the timer", () => {
    it("tells the agent what the person did, in plain words, once a week", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      await s.did(ana, "showing_request", { listingId: "home_1" });
      await s.did(ana, "favorite", { listingId: "home_1", action: "add" });
      await s.did(ana, "favorite", { listingId: "home_2", action: "add" });
      await s.did(ana, "email_open");
      await s.did(ana, "qr_scan");
      await s.tick();
      const told = [["Ana Ruiz asked to see a home and saved 2 homes in the last 7 days.", ana, "behavioral"]];
      expect(await s.notices()).toEqual(told);
      expect(await s.points(ana)).toBe(16);
      // Run again, and after they did more: not told again this week.
      await s.did(ana, "listing_view", { listingId: "home_3" });
      await s.tick();
      expect(await s.notices()).toEqual(told);
      expect(await s.points(ana)).toBe(17);
    });

    it("a notice the agent dismissed does not come again inside the week, and does after it", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      for (const home of ["1", "2", "3"]) await s.did(ana, "favorite", { listingId: home });
      await s.tick();
      const [notice] = await s.t.run((ctx) => ctx.db.query("alerts").collect());
      await s.t.withIdentity(makeIdentity("org_a")).mutation(api.alerts.dismiss, { id: notice._id });
      await s.did(ana, "favorite", { listingId: "4" });
      await s.tick();
      expect(await s.notices()).toEqual([]);
      await s.t.run((ctx) => ctx.db.patch(ana, { activityToldAt: Date.now() - 7 * DAY - 1 }));
      await s.tick();
      expect(await s.notices()).toEqual([["Ana Ruiz saved 4 homes in the last 7 days.", ana, "behavioral"]]);
    });

    it("says clicks, never how many emails: three clicks can be in one email", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      await s.did(ana, "showing_request", { listingId: "home_1" });
      for (let at = 0; at < 3; at++) await s.did(ana, "email_click");
      await s.tick();
      expect((await s.notices())[0][0]).toBe("Ana Ruiz asked to see a home and clicked links in emails 3 times in the last 7 days.");
    });

    it("starts no further run for what counts for nothing, however much of it there is", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      for (let at = 0; at < 60; at++) await s.did(ana, "page_view");
      await s.did(ana, "email_open");
      const waiting = () => s.t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).length);
      await s.t.mutation(internal.scoring.processRecentActivity, {});
      expect(await waiting()).toBe(0);
      // The last kind in the list is reached past the ones nobody did, and nothing is left to do after it.
      await s.did(ana, "search");
      await s.t.mutation(internal.scoring.processRecentActivity, {});
      expect(await waiting()).toBe(0);
      expect(await s.points(ana)).toBe(1);
    });

    it("says nothing for a little, for what is older than a week, or about a deleted person", async () => {
      const s = await people();
      const little = await s.add("Little");
      for (const home of ["1", "2", "3", "4"]) await s.did(little, "listing_view", { listingId: home });
      const before = await s.add("Before");
      for (const home of ["1", "2", "3", "4", "5"]) await s.did(before, "listing_view", { listingId: home }, 10 * DAY);
      await s.did(before, "search");
      const gone = await s.add("Gone");
      for (const home of ["1", "2", "3", "4", "5"]) await s.did(gone, "listing_view", { listingId: home });
      await s.t.run((ctx) => ctx.db.patch(gone, { deletedAt: 1 }));
      await s.tick();
      expect(await s.notices()).toEqual([]);
      expect([await s.points(little), await s.points(before), await s.points(gone)]).toEqual([4, 6, undefined]);
    });

    it("searches alone never bring a notice, nor tip one over; they are still counted and said", async () => {
      const s = await people();
      const ana = await s.add("Ana Ruiz");
      for (let at = 0; at < 20; at++) await s.did(ana, "search");
      await s.tick();
      expect(await s.notices()).toEqual([]);
      await s.did(ana, "showing_request", { listingId: "1" });
      await s.tick();
      expect(await s.notices()).toEqual([]);
      expect(await s.points(ana)).toBe(30);
      await s.did(ana, "showing_request", { listingId: "2" });
      await s.tick();
      expect((await s.notices())[0][0]).toBe("Ana Ruiz asked to see 2 homes and searched homes 20 times in the last 7 days.");
    });

    it("goes through more people than one run takes, in every workspace, and tells each about its own", async () => {
      const s = await people();
      const orgB = await createTestOrg(s.t, { clerkOrgId: "org_b", subdomain: "b" });
      const names = Array.from({ length: 30 }, (_, at) => `Person ${at}`);
      for (const name of names) {
        const id = await s.add(name);
        await s.did(id, "showing_request", { listingId: "1" });
        await s.did(id, "showing_request", { listingId: "2" });
      }
      const theirs = await createTestContact(s.t, orgB, { primaryName: "Theirs" });
      await s.t.run(async (ctx) => {
        for (const listingId of ["1", "2", "3"]) {
          await ctx.db.insert("contactActivity", { organizationId: orgB, contactId: theirs, activityType: "favorite", timestamp: Date.now(), metadata: { listingId } });
        }
        // Another workspace's row about them never counts.
        await ctx.db.insert("contactActivity", { organizationId: s.org, contactId: theirs, activityType: "showing_request", timestamp: Date.now() });
      });
      await s.tick();
      const told = await s.t.run((ctx) => ctx.db.query("alerts").collect());
      expect(told).toHaveLength(31);
      expect(told.filter((alert) => alert.organizationId === orgB).map((alert) => alert.message)).toEqual(["Theirs saved 3 homes in the last 7 days."]);
      expect(await s.points(theirs)).toBe(9);
    });

    it("once a day, what is over 30 days old comes off, for everyone, and nobody is told anything", async () => {
      const s = await people();
      const ids: Id<"contacts">[] = [];
      for (let at = 0; at < 30; at++) ids.push(await s.add(`Person ${at}`));
      const still = await s.add("Still");
      await s.t.run(async (ctx) => {
        for (const id of ids) await ctx.db.patch(id, { behavioralScore: 40 });
        await ctx.db.patch(still, { behavioralScore: 40 });
      });
      await s.did(ids[0], "showing_request", { listingId: "1" }, 31 * DAY);
      await s.did(still, "showing_request", { listingId: "1" }, 29 * DAY);
      await s.t.mutation(internal.scoring.recountEveryone, {});
      await s.settle();
      for (const id of ids) expect(await s.points(id)).toBe(0);
      expect(await s.points(still)).toBe(10);
      expect(await s.notices()).toEqual([]);
    });

    it("has words for every kind it counts, for one, for several and for more than it reads", () => {
      const counts = (count: number, more = false) => Object.fromEntries(COUNTED_KINDS.map((kind) => [kind, { count, more }])) as Counts;
      expect(phrasesOf(counts(0))).toEqual([]);
      expect(phrasesOf(counts(1))).toEqual([
        "asked to see a home", "signed in at an open house", "saved a home", "clicked a link in an email", "viewed a home", "searched homes once",
      ]);
      expect(phrasesOf(counts(2))).toEqual([
        "asked to see 2 homes", "signed in at 2 open houses", "saved 2 homes", "clicked links in emails 2 times", "viewed 2 homes", "searched homes 2 times",
      ]);
      expect(phrasesOf(counts(100, true))[5]).toBe("searched homes at least 100 times");
      expect(phrasesOf(counts(1, true))[4]).toBe("viewed at least 1 home");
      expect(weekNotice("Ana", counts(1))).toMatch(/^Ana asked to see a home, signed in .*, viewed a home and searched homes once in the last 7 days\.$/);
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
