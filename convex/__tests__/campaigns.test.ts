import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { REMOVE_RECORDS_MAX, STEP_TEMPLATE_NOT_HERE } from "../campaigns";
import { DUE_PAGE_SIZE, sendMark } from "../dripProcessor";
import { CAMPAIGN_CHANGED_WHILE_SAVING, CAMPAIGNS_MAX, TEXT_STEP_ALERT, campaignVersion, unconfirmedAlert } from "../lib/campaignText";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// The product's own web address, set up (a test may put the stand-in back): without it no campaign email goes.
const platform = vi.hoisted(() => ({ domain: "platform.test" }));
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return platform.domain;
  },
}));

afterEach(() => {
  platform.domain = "platform.test";
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const helper = t.withIdentity(makeIdentity("org_a", "user_helper"));
  const tpl = await a.mutation(api.templates.create, { name: "Welcome", subject: "Hi {{firstName}}", body: "<p>Hello</p>" });
  const theirTpl = await b.mutation(api.templates.create, { name: "B", subject: "Hi", body: "<p>B</p>" });
  return { t, orgA, orgB, a, b, helper, tpl, theirTpl };
}
const email = (templateId: Id<"emailTemplates">, delayDays = 0) => ({ delayDays, templateId, channel: "email" as const });

/** Sending set up, with every email accepted; returns the fetch stub to count sends. */
function sendingWorks() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  let n = 0;
  const fetch = vi.fn(async () => new Response(JSON.stringify({ id: `re_${++n}` }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
type T = Awaited<ReturnType<typeof setup>>["t"];
/** Every function scheduled for now (batches, next pages) run to the end; what is for later (a retry) stays. */
async function settle(t: T) {
  vi.useFakeTimers();
  try {
    await t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1));
  } finally {
    vi.useRealTimers();
  }
}
/** A daily run, with every page it chains. */
const run = async (t: T) => {
  await t.action(internal.dripProcessorActions.processDueEnrollments, {});
  await settle(t);
};

describe("H10a: a campaign's name and emails", () => {
  it("refuses in plain words what cannot be sent, saves the name trimmed, and starts off", async () => {
    const { t, a, tpl } = await setup();
    const bad: Array<[Parameters<typeof a.mutation<typeof api.campaigns.create>>[1], string]> = [
      [{ name: " ", steps: [email(tpl)] }, "Give the campaign a name."],
      [{ name: "x".repeat(101), steps: [email(tpl)] }, "Keep the name to 100 characters."],
      [{ name: "Drip", steps: [] }, "Add at least one email."],
      [{ name: "Drip", steps: Array.from({ length: 21 }, () => email(tpl)) }, "A campaign can have at most 20 emails."],
      [{ name: "Drip", steps: [{ ...email(tpl), channel: "sms" }] }, "Text messages cannot be part of a campaign. Use emails only."],
      [{ name: "Drip", steps: [email(tpl), email(tpl, -1)] }, "Email 2: Wait a whole number of days, from 1 to 365."],
      // Emails after the first wait at least a day: two in one morning is never wanted.
      [{ name: "Drip", steps: [email(tpl), email(tpl, 0)] }, "Email 2: Wait a whole number of days, from 1 to 365."],
      [{ name: "Drip", steps: [email(tpl, -1)] }, "Email 1: Wait a whole number of days, from 0 to 365."],
      [{ name: "Drip", steps: [email(tpl, 1.5)] }, "Email 1: Wait a whole number of days"],
      [{ name: "Drip", steps: [email(tpl, 366)] }, "Email 1: Wait a whole number of days"],
    ];
    for (const [args, words] of bad) await expect(a.mutation(api.campaigns.create, args)).rejects.toThrow(words);
    const id = await a.mutation(api.campaigns.create, { name: "  Buyer welcome ", steps: [email(tpl), email(tpl, 365)] });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ name: "Buyer welcome", isActive: false });
    await expect(a.mutation(api.campaigns.update, { id, steps: [email(tpl, -2)] })).rejects.toThrow("Email 1: Wait");
  });

  it(`at ${CAMPAIGNS_MAX} campaigns a new one is refused; the list shows every one, newest first`, async () => {
    const { t, orgA, a, tpl } = await setup();
    await t.run(async (ctx) => {
      for (let at = 0; at < CAMPAIGNS_MAX; at++) {
        await ctx.db.insert("dripCampaigns", { organizationId: orgA, name: `C${at}`, steps: [email(tpl)], isActive: false, createdAt: at });
      }
    });
    await expect(a.mutation(api.campaigns.create, { name: "One more", steps: [email(tpl)] })).rejects.toThrow(
      `You have ${CAMPAIGNS_MAX} campaigns, the most there can be.`,
    );
    const listed = await a.query(api.campaigns.list, {});
    expect(listed).toHaveLength(CAMPAIGNS_MAX);
    expect(listed[0].name).toBe(`C${CAMPAIGNS_MAX - 1}`);
  });

  it("a save based on an older version is refused and changes nothing", async () => {
    const { t, a, tpl } = await setup();
    const id = await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl)] });
    const seen = campaignVersion((await t.run((ctx) => ctx.db.get(id)))!);
    await a.mutation(api.campaigns.update, { id, name: "Drip 2", basedOn: seen });
    await expect(a.mutation(api.campaigns.update, { id, name: "Mine", basedOn: seen })).rejects.toThrow(CAMPAIGN_CHANGED_WHILE_SAVING);
    const now = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(now.name).toBe("Drip 2");
    expect(now).not.toHaveProperty("basedOn");
    await a.mutation(api.campaigns.update, { id, name: "Mine", basedOn: campaignVersion(now) });
  });

  it("turning on checks it as a save would, catching old data; on: true twice stays on", async () => {
    const { t, orgA, a, tpl, theirTpl } = await setup();
    const ids = await t.run(async (ctx) => [
      await ctx.db.insert("dripCampaigns", { organizationId: orgA, name: "Foreign", steps: [email(theirTpl)], isActive: false, createdAt: 1 }),
      await ctx.db.insert("dripCampaigns", { organizationId: orgA, name: "Texts", steps: [{ ...email(tpl), channel: "sms" }], isActive: false, createdAt: 1 }),
    ]);
    await expect(a.mutation(api.campaigns.toggleActive, { id: ids[0], on: true })).rejects.toThrow(STEP_TEMPLATE_NOT_HERE);
    await expect(a.mutation(api.campaigns.toggleActive, { id: ids[1], on: true })).rejects.toThrow("Text messages cannot be part");
    // Turning off is never refused.
    await t.run((ctx) => ctx.db.patch(ids[0], { isActive: true }));
    expect(await a.mutation(api.campaigns.toggleActive, { id: ids[0], on: false })).toEqual({ isActive: false });
    const good = await a.mutation(api.campaigns.create, { name: "Good", steps: [email(tpl)] });
    expect(await a.mutation(api.campaigns.toggleActive, { id: good, on: true })).toEqual({ isActive: true });
    expect(await a.mutation(api.campaigns.toggleActive, { id: good, on: true })).toEqual({ isActive: true });
    await settle(t);
  });

  it("off takes its people out of the daily send's due list; on puts them back, those added while it was off with their email's full wait from then", async () => {
    const { t, orgA, a, tpl } = await setup();
    const id = await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl, 2), email(tpl, 3)] });
    const contactId = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    // Added while off: not in the due list at all.
    const first = await a.mutation(api.enrollments.enroll, { campaignId: id, contactId });
    const second = await t.run((ctx) =>
      ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId, status: "active", currentStep: 1, enrolledAt: 1 }),
    );
    const paused = await t.run((ctx) =>
      ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId, status: "paused", currentStep: 0, nextActionAt: 7, enrolledAt: 1 }),
    );
    const get = (record: Id<"dripEnrollments">) => t.run((ctx) => ctx.db.get(record));
    expect((await get(first))?.nextActionAt).toBeUndefined();
    const on = Date.now();
    await a.mutation(api.campaigns.toggleActive, { id, on: true });
    await settle(t);
    const DAY = 24 * 60 * 60 * 1000;
    expect((await get(first))?.nextActionAt).toBeGreaterThanOrEqual(on + 2 * DAY);
    expect((await get(first))?.nextActionAt).toBeLessThan(on + 2 * DAY + 60_000);
    expect((await get(second))?.nextActionAt).toBeGreaterThanOrEqual(on + 3 * DAY);
    // A paused person is left as they are.
    expect((await get(paused))?.nextActionAt).toBe(7);
    await a.mutation(api.campaigns.toggleActive, { id, on: false });
    await settle(t);
    expect((await get(first))?.nextActionAt).toBeUndefined();
    expect((await get(second))?.nextActionAt).toBeUndefined();
    expect((await get(paused))?.nextActionAt).toBe(7);
    // Each keeps the wait they had left (how it plays out on real mornings: campaignTiming.test.ts).
    expect(Math.abs((await get(first))!.waitLeftMs! - 2 * DAY)).toBeLessThan(60_000);
    expect(Math.abs((await get(second))!.waitLeftMs! - 3 * DAY)).toBeLessThan(60_000);
  });

  it("turned off while an email is going: the person keeps the next email's wait, not what was left for the one just sent", async () => {
    const { t, orgA, a, tpl } = await setup();
    const id = await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl), email(tpl, 3)] });
    const contactId = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    const record = await t.run((ctx) =>
      ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId, status: "active", currentStep: 0, waitLeftMs: 0, enrolledAt: 1 }),
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    try {
      await t.mutation(internal.dripProcessor.advanceEnrollment, { enrollmentId: record, step: 0, runStartedAt: Date.now() });
      // A second time from the same step (two runs at once) changes nothing.
      await t.mutation(internal.dripProcessor.advanceEnrollment, { enrollmentId: record, step: 0, runStartedAt: Date.now() });
    } finally {
      vi.useRealTimers();
    }
    const after = (await t.run((ctx) => ctx.db.get(record)))!;
    expect(after).toMatchObject({ status: "active", currentStep: 1 });
    expect(after.nextActionAt).toBeUndefined();
    const HOUR = 60 * 60 * 1000;
    expect(after.waitLeftMs).toBe((3 * 24 - 1) * HOUR);
  });

  it("delete: refused while anyone is in it (running or paused); then removes it with the finished records", async () => {
    const { t, orgA, a, tpl } = await setup();
    const id = await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl)] });
    const record = async (status: "active" | "paused" | "completed" | "unsubscribed") => {
      const contactId = await createTestContact(t, orgA, { primaryName: status, primaryEmail: `${status}@example.test` });
      return await t.run((ctx) => ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId, status, currentStep: 0, enrolledAt: 1 }));
    };
    const [one, two] = [await record("active"), await record("paused")];
    await record("completed");
    await record("unsubscribed");
    await expect(a.mutation(api.campaigns.remove, { id })).rejects.toThrow("2 people are still in this campaign. Take them out first, then delete it.");
    await t.run((ctx) => ctx.db.patch(one, { status: "completed" }));
    await expect(a.mutation(api.campaigns.remove, { id })).rejects.toThrow("1 person is still in this campaign.");
    await t.run((ctx) => ctx.db.patch(two, { status: "completed" }));
    expect(await a.mutation(api.campaigns.remove, { id })).toEqual({ done: true });
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("dripEnrollments").collect())).toEqual([]);
  });

  it("take everyone out and delete: goes with people still in it, at once or in batches; an email left without an answer is still settled", async () => {
    const { t, orgA, a, tpl } = await setup();
    const contactId = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    const person = (campaignId: Id<"dripCampaigns">) =>
      t.run((ctx) => ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0, enrolledAt: 1 }));
    const small = await a.mutation(api.campaigns.create, { name: "Small", steps: [email(tpl)] });
    const record = await person(small);
    const row = await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId, channel: "email", direction: "outbound", body: "x", status: "queued",
        externalId: sendMark(record, 0), createdAt: Date.now() - 24 * 60 * 60 * 1000,
      }),
    );
    expect(await a.mutation(api.campaigns.remove, { id: small, takeOut: true })).toEqual({ done: true });
    await settle(t);
    expect((await t.run((ctx) => ctx.db.get(row)))?.status).toBe("unconfirmed");
    // And the agent is told, once, by who it was for: the campaign's name is gone.
    const told = () => t.run(async (ctx) => (await ctx.db.query("alerts").collect()).map((alert) => [alert.message, alert.contactId]));
    const once = [[unconfirmedAlert(null, 1, { name: "Ana", email: 1 }), contactId]];
    expect(await told()).toEqual(once);

    const big = await a.mutation(api.campaigns.create, { name: "Big", steps: [email(tpl)] });
    await t.run(async (ctx) => {
      for (let at = 0; at <= REMOVE_RECORDS_MAX; at++) {
        await ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: big, contactId, status: "active", currentStep: 0, enrolledAt: at });
      }
    });
    expect(await a.mutation(api.campaigns.remove, { id: big, takeOut: true })).toEqual({ done: false });
    expect(await a.query(api.campaigns.get, { id: big })).toBeNull();
    await settle(t);
    expect(await t.run((ctx) => ctx.db.get(big))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("dripEnrollments").collect())).toEqual([]);
    expect(await told()).toEqual(once);
  });

  it(`delete with records for more than ${REMOVE_RECORDS_MAX} people goes in batches; one finding someone still in it stops and says so`, async () => {
    const { t, orgA, a, tpl } = await setup();
    const contactId = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    const big = async (name: string) => {
      const id = await a.mutation(api.campaigns.create, { name, steps: [email(tpl)] });
      await t.run(async (ctx) => {
        for (let at = 0; at <= REMOVE_RECORDS_MAX + 250; at++) {
          await ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId, status: "completed", currentStep: 1, enrolledAt: at });
        }
      });
      return id;
    };
    const id = await big("Old drip");
    const turned = await a.mutation(api.campaigns.create, { name: "Other", steps: [email(tpl)] });
    expect(await a.mutation(api.campaigns.remove, { id })).toEqual({ done: false });
    // Before a single batch has run it reads as gone everywhere: off the list, not opened, changed, turned on or
    // added to, and not a reason to keep a template.
    expect((await a.query(api.campaigns.list, {})).map((campaign) => campaign._id)).toEqual([turned]);
    expect(await a.query(api.campaigns.get, { id })).toBeNull();
    expect(await a.query(api.enrollments.people, { campaignId: id })).toBeNull();
    expect(await a.query(api.enrollments.listByCampaign, { campaignId: id })).toEqual([]);
    expect((await a.query(api.templates.list, {})).templates.find((template) => template._id === tpl)?.usedIn).toEqual(["Other"]);
    const someRecord = (await t.run((ctx) => ctx.db.query("dripEnrollments").first()))!._id;
    for (const attempt of [
      () => a.mutation(api.campaigns.update, { id, name: "Back" }),
      () => a.mutation(api.campaigns.toggleActive, { id, on: true }),
      () => a.mutation(api.campaigns.remove, { id }),
      () => a.mutation(api.enrollments.enroll, { campaignId: id, contactId }),
      () => a.mutation(api.enrollments.enrollMany, { campaignId: id, contactIds: [contactId] }),
      () => a.mutation(api.enrollments.resume, { id: someRecord }),
    ]) {
      await expect(attempt()).rejects.toThrow("Campaign not found");
    }
    await a.mutation(api.campaigns.remove, { id: turned });
    await settle(t);
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("dripEnrollments").collect())).toEqual([]);

    // Someone in it past the records checked at once (the oldest are read first): the batches stop there, the
    // campaign and that person are kept, and the agent is told.
    const kept = await big("Kept drip");
    const newest = (await t.run((ctx) =>
      ctx.db.query("dripEnrollments").withIndex("by_campaignId", (q) => q.eq("campaignId", kept)).order("desc").first(),
    ))!;
    const DAY = 24 * 60 * 60 * 1000;
    await t.run(async (ctx) => {
      await ctx.db.patch(kept, { isActive: true });
      await ctx.db.patch(newest._id, { status: "active", currentStep: 0, nextActionAt: Date.now() + 2 * DAY });
    });
    expect(await a.mutation(api.campaigns.remove, { id: kept })).toEqual({ done: false });
    expect(await a.query(api.campaigns.list, {})).toEqual([]);
    await settle(t);
    // Back on the list, turned off, and the person in it keeps the wait they had left.
    expect((await a.query(api.campaigns.list, {})).map((campaign) => [campaign._id, campaign.isActive, campaign.deletingAt])).toEqual([[kept, false, undefined]]);
    const person = (await t.run((ctx) => ctx.db.get(newest._id)))!;
    expect(person.status).toBe("active");
    expect(person.nextActionAt).toBeUndefined();
    expect(Math.abs(person.waitLeftMs! - 2 * DAY)).toBeLessThan(60_000);
    expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([
      '"Kept drip" was not deleted: people are still in it. It is back in your campaigns, turned off; records of people who had finished it are already cleared. Take out the people still in it, then delete it again.',
    ]);
  });

  it("a campaign being deleted does not count toward the most there can be, nor hide another from the list", async () => {
    const { t, orgA, a, tpl } = await setup();
    await t.run(async (ctx) => {
      for (let at = 0; at < CAMPAIGNS_MAX; at++) {
        await ctx.db.insert("dripCampaigns", {
          organizationId: orgA, name: `C${at}`, steps: [email(tpl)], isActive: false, createdAt: at,
          ...(at === CAMPAIGNS_MAX - 1 ? { deletingAt: 1 } : {}),
        });
      }
    });
    expect(await a.query(api.campaigns.list, {})).toHaveLength(CAMPAIGNS_MAX - 1);
    await a.mutation(api.campaigns.create, { name: "Fits", steps: [email(tpl)] });
    expect(await a.query(api.campaigns.list, {})).toHaveLength(CAMPAIGNS_MAX);
    await expect(a.mutation(api.campaigns.create, { name: "One more", steps: [email(tpl)] })).rejects.toThrow("the most there can be");
  });

  it("another workspace sees and changes nothing; someone who may not edit cannot change", async () => {
    const { a, b, helper, tpl } = await setup();
    const id = await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl)] });
    expect(await b.query(api.campaigns.get, { id })).toBeNull();
    expect(await b.query(api.campaigns.list, {})).toEqual([]);
    for (const attempt of [
      b.mutation(api.campaigns.update, { id, name: "x" }),
      b.mutation(api.campaigns.toggleActive, { id, on: true }),
      b.mutation(api.campaigns.remove, { id }),
    ]) {
      await expect(attempt).rejects.toThrow("Campaign not found");
    }
    expect(await helper.query(api.campaigns.get, { id })).toMatchObject({ name: "Drip" });
    await expect(helper.mutation(api.campaigns.toggleActive, { id, on: true })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.campaigns.remove, { id })).rejects.toThrow("but not change it");
  });

  it("says plainly when nothing can be sent yet, and why", async () => {
    const { t, orgA, a } = await setup();
    vi.stubEnv("RESEND_API_KEY", "");
    stubMarketingEnv();
    expect(await a.query(api.campaigns.sendingProblem, {})).toBe("email_not_set_up");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    expect(await a.query(api.campaigns.sendingProblem, {})).toBeNull();
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: undefined }));
    expect(await a.query(api.campaigns.sendingProblem, {})).toBe("no_mailing_address");
    // And everything at once, for the notice.
    platform.domain = "realplatform.com";
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await a.query(api.campaigns.sendingProblems, {})).toEqual(["email_not_set_up", "web_address_not_set_up", "no_mailing_address"]);
  });
});

describe("H10a: the daily send", () => {
  type Step = { delayDays: number; templateId: Id<"emailTemplates">; channel: "email" | "sms" };
  async function withPerson(on: boolean, steps?: (tpl: Id<"emailTemplates">) => Step[]) {
    const s = await setup();
    const contactId = await createTestContact(s.t, s.orgA, { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" });
    const campaignId = await s.t.run((ctx) =>
      ctx.db.insert("dripCampaigns", {
        organizationId: s.orgA, name: "Drip", steps: steps ? steps(s.tpl) : [email(s.tpl), email(s.tpl, 3)], isActive: on, createdAt: 1,
      }),
    );
    const enrollmentId = await s.t.run((ctx) =>
      ctx.db.insert("dripEnrollments", {
        organizationId: s.orgA, campaignId, contactId, status: "active", currentStep: 0, nextActionAt: Date.now() - 1000, enrolledAt: 1,
      }),
    );
    const enrollment = () => s.t.run((ctx) => ctx.db.get(enrollmentId));
    return { ...s, contactId, campaignId, enrollmentId, enrollment };
  }

  it("a campaign that is off sends nothing and its people wait out of the due list; turned on, the next run sends", async () => {
    const fetch = sendingWorks();
    // Old data: someone in an off campaign with a due time.
    const s = await withPerson(false);
    await run(s.t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await s.enrollment()).toMatchObject({ status: "active", currentStep: 0 });
    expect((await s.enrollment())?.nextActionAt).toBeUndefined();
    await s.a.mutation(api.campaigns.toggleActive, { id: s.campaignId, on: true });
    await settle(s.t);
    await run(s.t);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await s.enrollment()).toMatchObject({ status: "active", currentStep: 1 });
  });

  it("when the campaign now ends before a person's place, they are finished, not stuck", async () => {
    const fetch = sendingWorks();
    const s = await withPerson(true);
    await s.t.run((ctx) => ctx.db.patch(s.enrollmentId, { currentStep: 5 }));
    await run(s.t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await s.enrollment()).toMatchObject({ status: "completed" });
  });

  it("a text-message step, or a person with no email address, is never counted as sent: it waits for the next run; texts are told once a day per campaign", async () => {
    const fetch = sendingWorks();
    const texts = await withPerson(true, (tpl) => [{ ...email(tpl), channel: "sms" }]);
    const started = Date.now();
    await run(texts.t);
    expect(await texts.enrollment()).toMatchObject({ status: "active", currentStep: 0 });
    // Moved to the next run, so waiting people never pile up at the front of the due list.
    // (To the morning after the one nearest to now: at least half a day on, whatever the time is.)
    expect((await texts.enrollment())?.nextActionAt).toBeGreaterThan(started + 10 * 60 * 60 * 1000);
    await texts.t.run((ctx) => ctx.db.patch(texts.enrollmentId, { nextActionAt: Date.now() - 1000 }));
    await run(texts.t);
    expect((await texts.t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([TEXT_STEP_ALERT("Drip")]);
    const noAddress = await withPerson(true);
    await noAddress.t.run((ctx) => ctx.db.patch(noAddress.contactId, { primaryEmail: undefined }));
    await run(noAddress.t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await noAddress.enrollment()).toMatchObject({ status: "active", currentStep: 0 });
    expect((await noAddress.enrollment())?.nextActionAt).toBeGreaterThan(Date.now());
  });

  it("an email marked by a run that stopped before recording it is never sent again nor called sent: unconfirmed, and the person moves on", async () => {
    const fetch = sendingWorks();
    const s = await withPerson(true);
    // What a crash between the hand-over and the record leaves: the step's history row, queued, with its mark.
    await s.t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: s.orgA, contactId: s.contactId, channel: "email", direction: "outbound", status: "queued",
        externalId: sendMark(s.enrollmentId, 0), toEmail: "ana@example.test", createdAt: 1,
      }),
    );
    await run(s.t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await s.enrollment()).toMatchObject({ status: "active", currentStep: 1 });
    expect((await s.t.run((ctx) => ctx.db.query("communications").collect())).map((row) => row.status)).toEqual(["unconfirmed"]);
    // A normal send leaves no mark behind: the row carries the service's id.
    const other = await withPerson(true);
    await run(other.t);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await other.t.run((ctx) => ctx.db.query("communications").collect())).map((row) => [row.status, row.externalId])).toEqual([["sent", "re_1"]]);
  });

  it("people waiting in a campaign that is off never hold up the ones behind them (the run chains every page)", async () => {
    const fetch = sendingWorks();
    const s = await withPerson(false);
    // More waiting people than one page, all due before the one who should be sent.
    const offIds = await s.t.run(async (ctx) => {
      const ids = [];
      for (let at = 0; at < DUE_PAGE_SIZE + 20; at++) {
        ids.push(
          await ctx.db.insert("dripEnrollments", {
            organizationId: s.orgA, campaignId: s.campaignId, contactId: s.contactId, status: "active", currentStep: 0,
            nextActionAt: 1_000 + at, enrolledAt: 1,
          }),
        );
      }
      return ids;
    });
    const onCampaign = await s.t.run((ctx) =>
      ctx.db.insert("dripCampaigns", { organizationId: s.orgA, name: "On", steps: [email(s.tpl)], isActive: true, createdAt: 2 }),
    );
    const sent = await s.t.run((ctx) =>
      ctx.db.insert("dripEnrollments", {
        organizationId: s.orgA, campaignId: onCampaign, contactId: s.contactId, status: "active", currentStep: 0,
        nextActionAt: Date.now() - 10, enrolledAt: 1,
      }),
    );
    await run(s.t);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await s.t.run((ctx) => ctx.db.get(sent))).toMatchObject({ status: "completed" });
    // And they left the due list: the next run does not read them at all.
    for (const id of offIds) expect((await s.t.run((ctx) => ctx.db.get(id)))?.nextActionAt).toBeUndefined();
  });
});

describe("H10a: people's records are read only within the workspace", () => {
  it("listByContact and listByCampaign give nothing for another workspace's contact or campaign; resume refuses a foreign campaign", async () => {
    const { t, orgA, orgB, a, b, tpl } = await setup();
    const ours = await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl)] });
    const ana = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    await t.run((ctx) => ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: ours, contactId: ana, status: "active", currentStep: 0, enrolledAt: 1 }));
    expect(await a.query(api.enrollments.listByCampaign, { campaignId: ours })).toHaveLength(1);
    expect(await a.query(api.enrollments.listByContact, { contactId: ana })).toHaveLength(1);
    expect(await b.query(api.enrollments.listByCampaign, { campaignId: ours })).toEqual([]);
    expect(await b.query(api.enrollments.listByContact, { contactId: ana })).toEqual([]);
    // A paused record of B's pointing at A's campaign (bad data): B cannot resume it into A's campaign.
    const bo = await createTestContact(t, orgB, { primaryName: "Bo", primaryEmail: "bo@example.test" });
    const odd = await t.run((ctx) =>
      ctx.db.insert("dripEnrollments", { organizationId: orgB, campaignId: ours, contactId: bo, status: "paused", currentStep: 0, enrolledAt: 1 }),
    );
    await expect(b.mutation(api.enrollments.resume, { id: odd })).rejects.toThrow("Campaign not found");
  });
});
