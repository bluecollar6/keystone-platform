import { afterEach, describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { REPORT_COUNT_CAP, reportCount } from "../lib/reportCounts";
import { contactNameFields } from "../lib/contactPaging";
import { buildWeeklyReportHtml } from "../weeklyReportActions";

/** These tests seed hundreds or thousands of rows: on a loaded machine they can take longer than the 5 s default. */
const HEAVY_TEST_MS = 60_000;

const DAY = 24 * 60 * 60 * 1000;

type T = ReturnType<typeof createTestConvex>;

afterEach(() => {
  delete process.env.RESEND_API_KEY;
});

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

type Message = Partial<Pick<Doc<"communications">, "channel" | "direction" | "status" | "body">>;

async function addMessages(t: T, organizationId: Id<"organizations">, contactId: Id<"contacts">, count: number, createdAt: number, message: Message = {}) {
  await t.run(async (ctx) => {
    for (let i = 0; i < count; i++) {
      await ctx.db.insert("communications", {
        organizationId,
        contactId,
        channel: message.channel ?? "email",
        direction: message.direction ?? "outbound",
        ...("status" in message ? (message.status ? { status: message.status } : {}) : { status: "sent" as const }),
        ...(message.body ? { body: message.body } : {}),
        createdAt,
      });
    }
  });
}

async function addActivity(t: T, organizationId: Id<"organizations">, contactId: Id<"contacts">, count: number, timestamp: number, activityType: Doc<"contactActivity">["activityType"]) {
  await t.run(async (ctx) => {
    for (let i = 0; i < count; i++) await ctx.db.insert("contactActivity", { organizationId, contactId, activityType, timestamp });
  });
}

const weeklyStats = (t: T, organizationId: Id<"organizations">) => t.action(internal.weeklyReportActions.getWeeklyStats, { organizationId });

async function digestFor(t: T, organizationId: Id<"organizations">) {
  await t.action(internal.alertEngineActions.sendWeeklyDigest, {});
  const alerts = await t.run((ctx) => ctx.db.query("alerts").withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId)).collect());
  expect(alerts).toHaveLength(1);
  return alerts[0].message;
}

describe("reportCount", () => {
  it("writes a count as the reports show it", () => {
    expect(reportCount(0, false)).toBe("0");
    expect(reportCount(1234, false)).toBe("1,234");
    expect(reportCount(REPORT_COUNT_CAP, true)).toBe("4,000+");
  });
});

describe("the weekly report email", () => {
  it("never turns a name, an address or the workspace's name into markup", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    // A visitor can save this as their name through the public website form.
    const hostile = '<a href="https://evil.example/login">Your account is locked</a><img src=x onerror=alert(1)>';
    await addContacts(t, org, [{ name: hostile, createdAt: Date.now() - DAY, score: 95 }]);
    const stats = await weeklyStats(t, org);
    expect(stats.hotLeads[0].name).toBe(hostile);
    const html = buildWeeklyReportHtml('Acme & "Sons" <b>Realty</b>', {
      ...stats,
      upcomingDeadlines: [{ propertyAddress: '12 Main St <script>steal()</script>', closingDate: Date.now() + DAY }],
    });
    expect(html).not.toContain("<a href=\"https://evil");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Realty</b>");
    expect(html).toContain("&lt;a href=&quot;https://evil.example/login&quot;&gt;Your account is locked&lt;/a&gt;&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("12 Main St &lt;script&gt;steal()&lt;/script&gt;");
    expect(html.match(/Acme &amp; &quot;Sons&quot; &lt;b&gt;Realty&lt;\/b&gt;/g)).toHaveLength(2);
    // The one link in the email is the dashboard's.
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("says Emails Sent includes each newsletter copy", () => {
    const html = buildWeeklyReportHtml("Acme", {
      newContacts: 0, newContactsMore: false, hotLeads: [], upcomingDeadlines: [], qrScans: 0, qrScansMore: false, emailsSent: 3, smsSent: 0, messagesMore: false,
    });
    expect(html).toMatch(/Emails Sent<\/div>\s*<div[^>]*>Includes each newsletter copy\.<\/div>/);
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
    const [theirs] = await addContacts(t, other, [{ name: "Theirs", createdAt: now - DAY, score: 100 }]);
    await addMessages(t, org, first, 2, now - DAY);
    await addMessages(t, org, first, 1, now - DAY, { channel: "sms" });
    await addMessages(t, org, first, 1, now - DAY, { direction: "inbound" });
    await addMessages(t, org, first, 5, now - 20 * DAY); // before the week: not counted
    await addMessages(t, other, theirs, 3, now - DAY);
    // Not counted as sent: a refused or failed email, one still queued, an agent's note, a call.
    await addMessages(t, org, first, 1, now - DAY, { status: "failed" });
    await addMessages(t, org, first, 1, now - DAY, { status: "queued" });
    await addMessages(t, org, first, 1, now - DAY, { channel: "note", status: undefined });
    await addMessages(t, org, first, 1, now - DAY, { channel: "call", status: undefined });
    await addActivity(t, org, first, 2, now - DAY, "qr_scan");
    await addActivity(t, org, first, 3, now - DAY, "listing_view");
    await addActivity(t, org, first, 4, now - 10 * DAY, "qr_scan");

    const stats = await weeklyStats(t, org);
    expect(stats).toMatchObject({
      newContacts: 3, newContactsMore: false, emailsSent: 2, smsSent: 1, messagesMore: false, qrScans: 2, qrScansMore: false,
    });
    // Above 70 only, highest first, A to Z on a tie, no deleted contact and nothing from another workspace.
    expect(stats.hotLeads).toEqual([
      { name: "Old Hot", score: 90 },
      { name: "Amy Warm", score: 80 },
      { name: "Zed Warm", score: 80 },
    ]);

    const digest = await digestFor(t, org);
    expect(digest.split("\n")).toEqual([
      "Weekly Digest for Test Org:",
      "- 3 new contact(s)",
      "- 5 total activities",
      "- 3 messages sent",
      "- 1 messages received",
      "  - listing_view: 3",
      "  - qr_scan: 2",
    ]);

    const asA = t.withIdentity(makeIdentity("org_a"));
    const today = await asA.query(api.dashboardStats.get, { todayStart: now - DAY, todayEnd: now + DAY });
    expect(today.newLeadsCount).toBe(3);
    expect(today.newLeadsMore).toBe(false);
    expect(today.hotLeads.map((lead) => lead.name)).toEqual(["Old Hot", "Amy Warm", "Zed Warm", "Cool", "Faint"]);

    const hot = await asA.query(api.scoring.getHotLeads, { limit: 2 });
    expect(hot.map((lead) => lead.primaryName)).toEqual(["Old Hot", "Amy Warm"]);
  });

  it("lists closings in the next two weeks that are still open, soonest first", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const [contactId] = await addContacts(t, org, [{ name: "Buyer", createdAt: 1 }]);
    await t.run(async (ctx) => {
      const add = (propertyAddress: string, closingDate: number | undefined, status: Doc<"transactions">["status"]) =>
        ctx.db.insert("transactions", { organizationId: org, contactId, propertyAddress, status, type: "buyer", ...(closingDate ? { closingDate } : {}), createdAt: now });
      await add("Later", now + 9 * DAY, "pending");
      await add("Soon", now + 2 * DAY, "active");
      await add("Closed", now + 3 * DAY, "closed");
      await add("Too far", now + 20 * DAY, "active");
      await add("Past", now - DAY, "active");
      await add("No date", undefined, "active");
    });
    const stats = await weeklyStats(t, org);
    expect(stats.upcomingDeadlines.map((d) => d.propertyAddress)).toEqual(["Soon", "Later"]);
  });

  it("lists a deal closing the same Monday the report goes out, and not one that closed the day before or is being deleted", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const [contactId] = await addContacts(t, org, [{ name: "Buyer", createdAt: 1 }]);
    const monday = Date.UTC(2026, 11, 14);
    await t.run(async (ctx) => {
      const add = (propertyAddress: string, closingDate: number, deletingAt?: number) =>
        ctx.db.insert("transactions", { organizationId: org, contactId, propertyAddress, status: "pending", type: "buyer", closingDate, createdAt: 1, ...(deletingAt ? { deletingAt } : {}) });
      await add("Sunday", monday - DAY);
      await add("Today", monday);
      await add("Tomorrow", monday + DAY);
      await add("Being deleted", monday + DAY, 1);
    });
    // The report runs at 08:00 UTC, hours after the midnight the closing date is kept as.
    const listed = await t.query(internal.weeklyReport.upcomingDeadlines, { organizationId: org, now: monday + 8 * 60 * 60 * 1000 });
    expect(listed.map((d) => d.propertyAddress)).toEqual(["Today", "Tomorrow"]);
  });

  it("finds the workspaces that get a report a page at a time", { timeout: HEAVY_TEST_MS }, async () => {
    const t = createTestConvex();
    const expected: Id<"organizations">[] = [];
    for (let i = 0; i < 120; i++) {
      const org = await createTestOrg(t, { clerkOrgId: `org_${i}`, subdomain: `s${i}`, status: i % 7 === 0 ? "canceled" : "active" });
      if (i % 2 === 0) {
        await addContacts(t, org, Array.from({ length: 10 }, (_, n) => ({ name: `P ${n}`, createdAt: 1 })));
        if (i % 7 !== 0) expected.push(org);
      }
    }
    const found: Id<"organizations">[] = [];
    let cursor: string | null = null;
    let pages = 0;
    for (;;) {
      const page: { orgs: { _id: Id<"organizations"> }[]; continueCursor: string; isDone: boolean } = await t.query(internal.weeklyReport.eligibleOrgsPage, { cursor });
      pages++;
      found.push(...page.orgs.map((org) => org._id));
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    expect(pages).toBeGreaterThan(2);
    expect(found).toEqual(expected);
  });

  it("Today reads showings through the date: today's count and the next 5 still open", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const [contactId] = await addContacts(t, org, [{ name: "Buyer", createdAt: 1 }]);
    await t.run(async (ctx) => {
      const listingId = await ctx.db.insert("listings", {
        organizationId: org, mlsId: "T-1", address: "1 Main St", city: "Naples", state: "FL", zip: "34108", price: 1, beds: 3, baths: 2, sqft: 2000,
        propertyType: "singleFamily", mlsStatus: "active", lastSyncedAt: now,
      });
      const add = (offset: number, status: Doc<"showingRequests">["status"]) =>
        ctx.db.insert("showingRequests", { organizationId: org, contactId, listingId, preferredDateTime: now + offset, status, createdAt: now });
      await add(-2 * DAY, "confirmed"); // past
      await add(60_000, "canceled");
      for (let i = 1; i <= 7; i++) await add(i * 60 * 60 * 1000, i % 2 ? "pending" : "confirmed");
    });
    const today = await t.withIdentity(makeIdentity("org_a")).query(api.dashboardStats.get, { todayStart: now - 60_000, todayEnd: now + 3.5 * 60 * 60 * 1000 });
    expect(today.todayShowingsCount).toBe(3);
    expect(today.upcomingShowings.map((s) => s.preferredDateTime)).toEqual([1, 2, 3, 4, 5].map((i) => now + i * 60 * 60 * 1000));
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

describe("in a workspace with more than 4,000 new contacts, messages and activities in a week", () => {
  it("each count stops at 4,000 and says so, and the digest and report read 4,000+", { timeout: HEAVY_TEST_MS }, async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const ids = await addContacts(t, org, Array.from({ length: REPORT_COUNT_CAP + 1 }, (_, i) => ({ name: `P ${i}`, createdAt: now - DAY })));
    await addMessages(t, org, ids[0], REPORT_COUNT_CAP + 1, now - DAY);
    await addActivity(t, org, ids[0], REPORT_COUNT_CAP + 1, now - DAY, "qr_scan");

    const stats = await weeklyStats(t, org);
    expect(stats).toMatchObject({
      newContacts: REPORT_COUNT_CAP, newContactsMore: true, emailsSent: REPORT_COUNT_CAP, messagesMore: true, qrScans: REPORT_COUNT_CAP, qrScansMore: true,
    });

    const today = await t.withIdentity(makeIdentity("org_a")).query(api.dashboardStats.get, { todayStart: now - DAY, todayEnd: now + DAY });
    expect(today).toMatchObject({ newLeadsCount: REPORT_COUNT_CAP, newLeadsMore: true });

    const digest = await digestFor(t, org);
    expect(digest).toContain("- 4,000+ new contact(s)");
    expect(digest).toContain("- 4,000+ total activities");
    expect(digest).toContain("- 4,000+ messages sent");
    expect(digest).toContain("  (kinds counted in the first 4,000 activities)");
  });

  it("exactly 4,000 is not \"more\"", { timeout: HEAVY_TEST_MS }, async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const ids = await addContacts(t, org, Array.from({ length: REPORT_COUNT_CAP }, (_, i) => ({ name: `P ${i}`, createdAt: now - DAY })));
    await addMessages(t, org, ids[0], REPORT_COUNT_CAP, now - DAY);
    const stats = await weeklyStats(t, org);
    expect(stats).toMatchObject({ newContacts: REPORT_COUNT_CAP, newContactsMore: false, emailsSent: REPORT_COUNT_CAP, messagesMore: false });
  });

  it("long emails do not cut the count short: 800 emails of 10 KB each count as 800", { timeout: HEAVY_TEST_MS }, async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const now = Date.now();
    const [contactId] = await addContacts(t, org, [{ name: "P", createdAt: 1 }]);
    await addMessages(t, org, contactId, 800, now - DAY, { body: "x".repeat(10 * 1024) });
    const stats = await weeklyStats(t, org);
    expect(stats).toMatchObject({ emailsSent: 800, messagesMore: false });
    // One page alone stops at its byte budget, well short of 800.
    const one = await t.query(internal.weeklyReport.messagesPage, { organizationId: org, since: now - 7 * DAY, cursor: null, numItems: 500, countAtMost: 500 });
    expect(one.read).toBeLessThan(500);
    expect(one.isDone).toBe(false);
  });
});
