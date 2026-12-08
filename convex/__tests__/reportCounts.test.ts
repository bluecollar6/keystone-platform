import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { REPORT_COUNT_CAP, reportCount } from "../lib/reportCounts";
import { contactNameFields } from "../lib/contactPaging";

const DAY = 24 * 60 * 60 * 1000;

type T = ReturnType<typeof createTestConvex>;

async function addContacts(t: T, organizationId: Id<"organizations">, rows: Array<{ name: string; createdAt: number; score?: number; deleted?: boolean }>) {
  return await t.run(async (ctx) => {
    const ids: Id<"contacts">[] = [];
    for (const row of rows) {
      ids.push(
        await ctx.db.insert("contacts", {
          organizationId,
          primaryName: row.name,
          ...contactNameFields(row.name),
          createdAt: row.createdAt,
          ...(row.score !== undefined ? { behavioralScore: row.score } : {}),
          ...(row.deleted ? { deletedAt: row.createdAt } : {}),
        }),
      );
    }
    return ids;
  });
}

async function addMessages(t: T, organizationId: Id<"organizations">, contactId: Id<"contacts">, count: number, createdAt: number, direction: "inbound" | "outbound" = "outbound") {
  await t.run(async (ctx) => {
    for (let i = 0; i < count; i++) {
      await ctx.db.insert("communications", { organizationId, contactId, channel: "email", direction, status: "sent", createdAt });
    }
  });
}

describe("reportCount", () => {
  it("writes a count as the reports show it", () => {
    expect(reportCount(0, false)).toBe("0");
    expect(reportCount(1234, false)).toBe("1,234");
    expect(reportCount(REPORT_COUNT_CAP, true)).toBe("4,000+");
  });
});

describe("weekly report, Friday digest and Today numbers, in a small workspace", () => {
  it("give the same numbers as before: only this week, not deleted, top scores highest first", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
    const now = Date.now();
    const [first] = await addContacts(t, org, [
      { name: "Old Hot", createdAt: now - 30 * DAY, score: 90 },
      { name: "New", createdAt: now - DAY },
      { name: "New Deleted", createdAt: now - DAY, deleted: true, score: 99 },
      { name: "Zed Warm", createdAt: now - 2 * DAY, score: 80 },
      { name: "Amy Warm", createdAt: now - 2 * DAY, score: 80 },
      { name: "Cool", createdAt: now - 40 * DAY, score: 70 },
      { name: "Faint", createdAt: now - 40 * DAY, score: 3 },
    ]);
    await addContacts(t, other, [{ name: "Theirs", createdAt: now - DAY, score: 100 }]);
    await addMessages(t, org, first, 2, now - DAY);
    await addMessages(t, org, first, 1, now - DAY, "inbound");
    await addMessages(t, org, first, 5, now - 20 * DAY); // before the week: not counted

    const stats = await t.query(internal.weeklyReport.getWeeklyStats, { organizationId: org });
    expect(stats).toMatchObject({ newContacts: 3, newContactsMore: false, emailsSent: 2, smsSent: 0, messagesMore: false });
    // Above 70 only, highest first, A to Z on a tie, no deleted contact and nothing from another workspace.
    expect(stats.hotLeads).toEqual([
      { name: "Old Hot", score: 90 },
      { name: "Amy Warm", score: 80 },
      { name: "Zed Warm", score: 80 },
    ]);

    const summary = await t.query(internal.alertEngine.getWeeklyActivitySummary, { organizationId: org, since: now - 7 * DAY });
    expect(summary).toMatchObject({ newContactsCount: 3, newContactsMore: false, communicationsSent: 2, communicationsReceived: 1, messagesMore: false });

    const asA = t.withIdentity(makeIdentity("org_a"));
    const today = await asA.query(api.dashboardStats.get, { todayStart: now - DAY, todayEnd: now + DAY });
    expect(today.newLeadsCount).toBe(3);
    expect(today.newLeadsMore).toBe(false);
    expect(today.hotLeads.map((lead) => lead.name)).toEqual(["Old Hot", "Amy Warm", "Zed Warm", "Cool", "Faint"]);

    const hot = await asA.query(api.scoring.getHotLeads, { limit: 2 });
    expect(hot.map((lead) => lead.primaryName)).toEqual(["Old Hot", "Amy Warm"]);
  });

  it("scoring.getHotLeads lists at most 50", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    await addContacts(t, org, Array.from({ length: 60 }, (_, i) => ({ name: `P ${i}`, createdAt: 1, score: i + 1 })));
    const hot = await t.withIdentity(makeIdentity("org_a")).query(api.scoring.getHotLeads, { limit: 500 });
    expect(hot).toHaveLength(50);
    expect(hot[0].behavioralScore).toBe(60);
  });
});

describe("in a workspace with more than 4,000 new contacts and messages in a week", () => {
  it("each reader stops at 4,000 and says so, and the digest and report read 4,000+", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const ids = await addContacts(t, org, Array.from({ length: REPORT_COUNT_CAP + 1 }, (_, i) => ({ name: `P ${i}`, createdAt: now - DAY })));
    await addMessages(t, org, ids[0], REPORT_COUNT_CAP + 1, now - DAY);

    const stats = await t.query(internal.weeklyReport.getWeeklyStats, { organizationId: org });
    expect(stats).toMatchObject({ newContacts: REPORT_COUNT_CAP, newContactsMore: true, emailsSent: REPORT_COUNT_CAP, messagesMore: true });

    const today = await t.withIdentity(makeIdentity("org_a")).query(api.dashboardStats.get, { todayStart: now - DAY, todayEnd: now + DAY });
    expect(today).toMatchObject({ newLeadsCount: REPORT_COUNT_CAP, newLeadsMore: true });

    await t.action(internal.alertEngineActions.sendWeeklyDigest, {});
    const digest = await t.run((ctx) => ctx.db.query("alerts").withIndex("by_organizationId", (q) => q.eq("organizationId", org)).collect());
    expect(digest).toHaveLength(1);
    expect(digest[0].message).toContain("- 4,000+ new contact(s)");
    expect(digest[0].message).toContain("- 4,000+ messages sent");
  });

  it("exactly 4,000 is not \"more\"", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const ids = await addContacts(t, org, Array.from({ length: REPORT_COUNT_CAP }, (_, i) => ({ name: `P ${i}`, createdAt: now - DAY })));
    await addMessages(t, org, ids[0], REPORT_COUNT_CAP, now - DAY);
    const stats = await t.query(internal.weeklyReport.getWeeklyStats, { organizationId: org });
    expect(stats).toMatchObject({ newContacts: REPORT_COUNT_CAP, newContactsMore: false, emailsSent: REPORT_COUNT_CAP, messagesMore: false });
  });
});
