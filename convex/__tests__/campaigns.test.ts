import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { REMOVE_RECORDS_MAX, STEP_TEMPLATE_NOT_HERE } from "../campaigns";
import { DUE_PAGE_SIZE, sendMark } from "../dripProcessor";
import {
  CAMPAIGN_CHANGED_WHILE_SAVING,
  CAMPAIGNS_MAX,
  PEOPLE_COUNT_MAX,
  TEXT_STEP_ALERT,
  campaignVersion,
  unconfirmedAlert,
  type PeopleInItRefusal,
} from "../lib/campaignText";
import { OTHER_WORKSPACE, isOtherWorkspace } from "../lib/otherWorkspace";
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

  describe("a save that moves emails while people are in it", () => {
    /** A campaign of two emails, with ways to put people in it, save over it, and see what it is now. */
    async function withPeople() {
      const s = await setup();
      const other = await s.a.mutation(api.templates.create, { name: "Second", subject: "Hi", body: "<p>2</p>" });
      const steps = [email(s.tpl), email(other, 3)];
      const id = await s.a.mutation(api.campaigns.create, { name: "Drip", steps });
      let n = 0;
      const add = async (status: "active" | "paused" | "completed" | "unsubscribed", currentStep = 0, contactId?: Id<"contacts">) => {
        n += 1;
        const who = contactId ?? (await createTestContact(s.t, s.orgA, { primaryName: `P${n}`, primaryEmail: `p${n}@example.test` }));
        const record = await s.t.run((ctx) =>
          ctx.db.insert("dripEnrollments", { organizationId: s.orgA, campaignId: id, contactId: who, status, currentStep, enrolledAt: n }),
        );
        return { who, record };
      };
      const save = (args: {
        name?: string;
        steps?: typeof steps;
        basedOn?: string;
        peopleKnown?: boolean;
        peopleShown?: { moved: number; returning: number; more: boolean };
      }) => s.a.mutation(api.campaigns.update, { id, ...args });
      const now = async () => (await s.t.run((ctx) => ctx.db.get(id)))!;
      /** What the form gets: the refusal's own data, never only its words. */
      const refused = async (args: Parameters<typeof save>[0]) => {
        const error = await save(args).then(() => null, (cause: unknown) => cause);
        expect(error).toBeInstanceOf(ConvexError);
        return (error as ConvexError<PeopleInItRefusal>).data;
      };
      return { ...s, other, steps, id, add, save, now, refused };
    }

    it("is refused, saying how many, until the agent was told; nothing is saved by the refused one", async () => {
      const { steps, add, save, now, refused } = await withPeople();
      const { who } = await add("active");
      // Two records of one person are one person.
      await add("active", 1, who);
      expect(await refused({ name: "New name", steps: [steps[1]] })).toEqual({
        code: "people_in_it",
        message: "1 person is in it, waiting for their next email. Removing or moving emails changes which email they get next. Nothing was saved.",
        people: 1,
        returning: 0,
        moved: true,
        more: false,
      });
      await add("paused", 1);
      const removed = [steps[0]];
      const moved = [email(steps[1].templateId), email(steps[0].templateId, 3)];
      const swapped = [steps[0], email(steps[0].templateId, 3)];
      for (const next of [removed, moved, swapped]) expect(await refused({ steps: next, peopleKnown: false })).toMatchObject({ code: "people_in_it", people: 2 });
      expect(await now()).toMatchObject({ name: "Drip", steps });
      await save({ name: "New name", steps: removed, peopleShown: { moved: 2, returning: 0, more: false } });
      expect(await now()).toMatchObject({ name: "New name", steps: removed });
      expect(await now()).not.toHaveProperty("peopleKnown");
      expect(await now()).not.toHaveProperty("peopleShown");
    });

    it("a yes covers only what was shown: more of either kind found than that is refused again, with what is found now", async () => {
      const { tpl, other, steps, add, save, now, refused } = await withPeople();
      // One at the first email, and one still running past the last one, who reads as finished.
      await add("active", 0);
      await add("active", 2);
      const next = [email(other), email(tpl, 3), email(tpl, 2)];
      const both = {
        code: "people_in_it",
        message:
          "1 person is in it, waiting for their next email. Removing or moving emails changes which email they get next. 1 person who had finished would start getting emails again. Nothing was saved.",
        people: 1,
        returning: 1,
        moved: true,
        more: false,
      };
      // Asked about the part-way one only: the one coming back was never shown, so it is not covered.
      expect(await refused({ steps: next, peopleShown: { moved: 1, returning: 0, more: false } })).toEqual(both);
      // Asked about the one coming back only.
      expect(await refused({ steps: next, peopleShown: { moved: 0, returning: 1, more: false } })).toEqual(both);
      // Someone added since they were asked.
      await add("paused", 1);
      expect(await refused({ steps: next, peopleShown: { moved: 1, returning: 1, more: false } })).toMatchObject({ people: 2, returning: 1 });
      expect(await now()).toMatchObject({ steps });
      // Shown it all, or more than there is now: saved.
      await save({ steps: next, peopleShown: { moved: 3, returning: 1, more: false } });
      expect((await now()).steps).toEqual(next);
    });

    it("a bare yes from an older page counts as shown nobody: refused while anyone is affected, saved when nobody is", async () => {
      const { steps, add, save, now, refused } = await withPeople();
      await save({ steps: [steps[1]], peopleKnown: true });
      expect((await now()).steps).toEqual([steps[1]]);
      await add("active", 0);
      expect(await refused({ steps, peopleKnown: true })).toMatchObject({ code: "people_in_it", people: 1, returning: 0, moved: true });
      expect((await now()).steps).toEqual([steps[1]]);
    });

    it("what moves nobody is saved as it is: a name, a wait, an email added at the end, the same emails again", async () => {
      const { steps, add, save, now } = await withPeople();
      await add("active");
      await save({ name: "Renamed" });
      await save({ steps });
      await save({ steps: [steps[0], { ...steps[1], delayDays: 9 }] });
      const longer = [steps[0], steps[1], email(steps[0].templateId, 5)];
      await save({ steps: longer });
      expect(await now()).toMatchObject({ name: "Renamed", steps: longer });
    });

    it("with nobody in it any more, it is saved: finished, taken out, unsubscribed, and past the last email", async () => {
      const { steps, add, save, now } = await withPeople();
      await add("completed", 2);
      await add("completed");
      await add("unsubscribed");
      await add("active", 2);
      await save({ steps: [steps[1]].map((step) => ({ ...step, delayDays: 0 })) });
      expect((await now()).steps).toHaveLength(1);
    });

    it("people in another campaign do not count, and another workspace cannot get past it with the flag", async () => {
      const { t, orgA, a, b, tpl, id, steps, add, now } = await withPeople();
      const free = await a.mutation(api.campaigns.create, { name: "Free", steps });
      await add("active");
      await a.mutation(api.campaigns.update, { id: free, steps: [email(tpl)] });
      expect((await t.run((ctx) => ctx.db.get(free)))?.organizationId).toBe(orgA);
      await expect(
        b.mutation(api.campaigns.update, { id, steps: [email(tpl)], peopleShown: { moved: 9, returning: 9, more: true } }),
      ).rejects.toThrow("Campaign not found");
      expect((await now()).steps).toEqual(steps);
    });

    it("someone added after the form last looked is caught", async () => {
      const { a, t, orgA, id, steps, now, refused } = await withPeople();
      const basedOn = campaignVersion(await now());
      const contactId = await createTestContact(t, orgA, { primaryName: "Late", primaryEmail: "late@example.test" });
      await a.mutation(api.enrollments.enroll, { campaignId: id, contactId });
      expect(await refused({ steps: [steps[0]], basedOn })).toMatchObject({ code: "people_in_it", people: 1 });
    });

    it(`with more than ${PEOPLE_COUNT_MAX} records it cannot see them all, so it is refused even when none it saw is in it`, async () => {
      const { t, orgA, id, steps, add, save, now, refused } = await withPeople();
      const { who } = await add("completed", 2);
      await t.run(async (ctx) => {
        for (let at = 1; at < PEOPLE_COUNT_MAX; at++) {
          await ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId: who, status: "completed", currentStep: 2, enrolledAt: at });
        }
      });
      // Exactly as many as it reads: all seen, and nobody in it.
      await save({ steps: [steps[0]] });
      await save({ steps });
      await add("completed", 2, who);
      expect(await refused({ steps: [steps[0]] })).toEqual({
        code: "people_in_it",
        message:
          "People may be in it, waiting for their next email: this campaign has more records than can be checked at once. Removing or moving emails changes which email they get next. Nothing was saved.",
        people: 0,
        returning: 0,
        moved: true,
        more: true,
      });
      // Told there may be people it could not count: that is not covered by a yes to nobody.
      expect(await refused({ steps: [steps[0]], peopleShown: { moved: 0, returning: 0, more: false } })).toMatchObject({ more: true });
      await save({ steps: [steps[0]], peopleShown: { moved: 0, returning: 0, more: true } });
      expect((await now()).steps).toEqual([steps[0]]);
      // Nor can it see whether anyone past the last email would get one added at the end.
      expect(await refused({ steps })).toEqual({
        code: "people_in_it",
        message:
          "People who had finished may start getting emails again: this campaign has more records than can be checked at once. Nothing was saved.",
        people: 0,
        returning: 0,
        moved: false,
        more: true,
      });
    });

    it("someone still running past the last email reads as finished: an email put at their place asks first, said as it is for them", async () => {
      const { tpl, other, steps, add, save, now, refused } = await withPeople();
      // Left there when the campaign was made shorter while it was off, or before the next morning's send.
      await add("active", 2);
      // Past even the longer one, and one who really finished: nothing changes for them.
      await add("paused", 4);
      await add("completed", 2);
      const atTheEnd = [...steps, email(tpl, 2)];
      const reordered = [email(other), email(tpl, 3), email(tpl, 2)];
      const back = "1 person who had finished would start getting emails again. Nothing was saved.";
      expect(await refused({ steps: atTheEnd })).toEqual({ code: "people_in_it", message: back, people: 0, returning: 1, moved: false, more: false });
      expect(await refused({ steps: reordered })).toEqual({ code: "people_in_it", message: back, people: 0, returning: 1, moved: true, more: false });
      expect(await now()).toMatchObject({ steps });
      // With someone part-way too, and two coming back: both are said.
      await add("active", 0);
      await add("paused", 3);
      expect((await refused({ steps: [...reordered, email(tpl, 2)] })).message).toBe(
        "1 person is in it, waiting for their next email. Removing or moving emails changes which email they get next. 2 people who had finished would start getting emails again. Nothing was saved.",
      );
      await save({ steps: atTheEnd, peopleShown: { moved: 0, returning: 1, more: false } });
      expect((await now()).steps).toEqual(atTheEnd);
    });

    it("a text-message step (old data) saved as an email, with someone waiting at it, asks first", async () => {
      const { t, id, steps, add, now, refused } = await withPeople();
      const old = [{ ...steps[0], channel: "sms" as const }, steps[1]];
      await t.run((ctx) => ctx.db.patch(id, { steps: old }));
      await add("active", 0);
      expect(await refused({ steps })).toMatchObject({ code: "people_in_it", people: 1, moved: true });
      expect((await now()).steps).toEqual(old);
    });

    it(`counts at most the ${PEOPLE_COUNT_MAX.toLocaleString("en-US")} records it reads, and says "more than" that`, async () => {
      const { t, orgA, id, steps, refused } = await withPeople();
      await t.run(async (ctx) => {
        for (let at = 0; at <= PEOPLE_COUNT_MAX; at++) {
          const contactId = await ctx.db.insert("contacts", { organizationId: orgA, primaryName: `P${at}`, primaryEmail: `p${at}@example.test`, createdAt: at });
          await ctx.db.insert("dripEnrollments", { organizationId: orgA, campaignId: id, contactId, status: "active", currentStep: 0, enrolledAt: at });
        }
      });
      expect(await refused({ steps: [steps[0]] })).toMatchObject({
        message: "More than 1,000 people are in it, each waiting for their next email. Removing or moving emails changes which email they get next. Nothing was saved.",
        people: PEOPLE_COUNT_MAX,
        more: true,
      });
    });

    it("one saved somewhere else since is refused as that, before anyone in it is counted, even when told about them", async () => {
      const { steps, add, save, now } = await withPeople();
      await add("active");
      const stale = campaignVersion(await now());
      await save({ name: "Theirs" });
      for (const peopleShown of [undefined, { moved: 1, returning: 0, more: false }]) {
        const error = await save({ steps: [steps[1]], basedOn: stale, peopleShown }).then(() => null, (cause: unknown) => cause);
        expect(error).not.toBeInstanceOf(ConvexError);
        expect((error as Error).message).toContain(CAMPAIGN_CHANGED_WHILE_SAVING);
      }
      expect(await now()).toMatchObject({ name: "Theirs", steps });
    });
  });

  describe("a new campaign made from a page opened in another workspace", () => {
    const made = (t: T) => t.run((ctx) => ctx.db.query("dripCampaigns").collect());

    it("is refused with its own code, before what they may do there is looked at, and neither workspace gets one", async () => {
      const { t, orgA, orgB, b, helper, tpl } = await setup();
      for (const [who, openedIn] of [[b, orgA], [helper, orgB]] as const) {
        const error = await who.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl)], workspace: openedIn }).then(() => null, (cause: unknown) => cause);
        expect(error).toBeInstanceOf(ConvexError);
        expect(isOtherWorkspace(error)).toBe(true);
        expect((error as ConvexError<{ message: string }>).data.message).toBe(OTHER_WORKSPACE);
      }
      expect(await made(t)).toEqual([]);
    });

    it("in its own workspace it is made as before, and so is one that does not say; the workspace given is not kept", async () => {
      const { t, orgA, a, helper, tpl } = await setup();
      await a.mutation(api.campaigns.create, { name: "Drip", steps: [email(tpl)], workspace: orgA });
      await a.mutation(api.campaigns.create, { name: "Drip 2", steps: [email(tpl)] });
      // Someone who may only look is still told that.
      const role = await helper.mutation(api.campaigns.create, { name: "Drip 3", steps: [email(tpl)], workspace: orgA }).then(() => null, (cause: unknown) => cause);
      expect(isOtherWorkspace(role)).toBe(false);
      expect(role).toBeInstanceOf(Error);
      const rows = await made(t);
      expect(rows.map((row) => row.name)).toEqual(["Drip", "Drip 2"]);
      for (const row of rows) {
        expect(row.organizationId).toBe(orgA);
        expect(row).not.toHaveProperty("workspace");
      }
    });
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
