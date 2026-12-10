import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BEFORE_RECORDS_MAX, CAMPAIGN_NOT_FOUND, CONTACT_NOT_FOUND, RECORD_NOT_FOUND } from "../enrollments";
import { ADD_TOO_MANY, PEOPLE_ADD_MAX, PEOPLE_COUNT_MAX, PEOPLE_SHOWN } from "../lib/campaignText";
import { writeAddress } from "../lib/emailOptOut";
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
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const DAY = 24 * 60 * 60 * 1000;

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
  const tplA = await a.mutation(api.templates.create, { name: "Welcome", subject: "Hi {{firstName}}", body: "<p>Hello</p>" });
  const tplB = await b.mutation(api.templates.create, { name: "B", subject: "Hi", body: "<p>B</p>" });
  const steps = (templateId: Id<"emailTemplates">) => [
    { delayDays: 0, templateId, channel: "email" as const },
    { delayDays: 3, templateId, channel: "email" as const },
  ];
  const campaignA = await a.mutation(api.campaigns.create, { name: "Buyer welcome", steps: steps(tplA) });
  const campaignB = await b.mutation(api.campaigns.create, { name: "Theirs", steps: steps(tplB) });
  const ana = await createTestContact(t, orgA, { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" });
  const bo = await createTestContact(t, orgB, { primaryName: "Bo Lee", primaryEmail: "bo@example.test" });
  const get = (id: Id<"dripEnrollments">) => t.run((ctx) => ctx.db.get(id));
  return { t, orgA, orgB, a, b, helper, tplA, campaignA, campaignB, ana, bo, get };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function contact(s: Setup, name: string, fields: Record<string, unknown> = {}) {
  const id = await createTestContact(s.t, s.orgA, { primaryName: name, primaryEmail: `${name.toLowerCase().replace(/ /g, ".")}@example.test` });
  if (Object.keys(fields).length) await s.t.run((ctx) => ctx.db.patch(id, fields));
  return id;
}

/** Sending set up, with every email accepted; returns the fetch stub to count sends. */
function sendingWorks() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  let n = 0;
  const fetch = vi.fn(async () => new Response(JSON.stringify({ id: `re_${++n}` }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
/** Every function scheduled for now (batches, next pages) run to the end. */
async function settle(s: Setup) {
  vi.useFakeTimers();
  try {
    await s.t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1));
  } finally {
    vi.useRealTimers();
  }
}
/** A daily run, with every page it chains. */
const run = async (s: Setup) => {
  await s.t.action(internal.dripProcessorActions.processDueEnrollments, {});
  await settle(s);
};
/** Turn campaign A on, with its people put back in the due list. */
const on = async (s: Setup) => {
  await s.a.mutation(api.campaigns.toggleActive, { id: s.campaignA, on: true });
  await settle(s);
};
const dueNow = (s: Setup, id: Id<"dripEnrollments">) => s.t.run((ctx) => ctx.db.patch(id, { nextActionAt: Date.now() - 1000 }));

describe("H10b: who can be added (the one shared check)", () => {
  it("refuses, in words with the person's name, anyone who cannot get campaign emails or is in it already", async () => {
    const s = await setup();
    const cases: Array<[Id<"contacts">, string]> = [
      [await contact(s, "No Address", { primaryEmail: undefined }), "No Address has no email address."],
      [await contact(s, "Gone Away", { unsubscribed: true }), "Gone Away unsubscribed from your emails."],
      [await contact(s, "Bounced Bill", { emailBounces: [{ address: "bounced.bill@example.test", at: 1, type: "permanent" }] }), "Bounced Bill has an email address that bounced."],
    ];
    const stopped = await contact(s, "Stop Sam");
    await s.t.run((ctx) => writeAddress(ctx, s.orgA, "stop.sam@example.test", { decision: "stopped", source: "agent" }, { createdAt: 1 }));
    cases.push([stopped, "Stop Sam asked not to get your emails."]);
    for (const [contactId, words] of cases) {
      await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId })).rejects.toThrow(words);
    }

    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana })).rejects.toThrow("Ana Ruiz is already in this campaign.");
    await s.a.mutation(api.enrollments.pause, { id });
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana })).rejects.toThrow("Ana Ruiz is already in this campaign.");
    // Taken out, they can be added again, from the first email.
    await s.a.mutation(api.enrollments.cancel, { id });
    const again = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    expect(await s.get(again)).toMatchObject({ status: "active", currentStep: 0 });

    const deleted = await contact(s, "Deleted Dee", { deletedAt: 1 });
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: deleted })).rejects.toThrow(CONTACT_NOT_FOUND);
  });

  it("several at once: adds who can be added, lists the rest with why, counts each person once", async () => {
    const s = await setup();
    const noAddress = await contact(s, "No Address", { primaryEmail: undefined });
    const cy = await contact(s, "Cy Park");
    const result = await s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: [s.ana, cy, s.ana, noAddress] });
    expect(result).toEqual({ added: 2, refused: [{ contactId: noAddress, name: "No Address", problem: "no_email" }] });
    expect(await s.a.query(api.enrollments.listByCampaign, { campaignId: s.campaignA })).toHaveLength(2);
    const again = await s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: [s.ana] });
    expect(again).toEqual({ added: 0, refused: [{ contactId: s.ana, name: "Ana Ruiz", problem: "already_in" }] });

    const many = [];
    for (let at = 0; at <= PEOPLE_ADD_MAX; at++) many.push(await contact(s, `Person ${at}`));
    await expect(s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: many })).rejects.toThrow(ADD_TOO_MANY);
  });

  it("added to a campaign that is on: due its first wait from now; to one that is off: out of the due list", async () => {
    const s = await setup();
    const off = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    expect((await s.get(off))?.nextActionAt).toBeUndefined();
    await on(s);
    const cy = await contact(s, "Cy Park");
    const now = Date.now();
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: cy });
    expect((await s.get(id))?.nextActionAt).toBeGreaterThanOrEqual(now);
    expect((await s.get(id))?.nextActionAt).toBeLessThan(now + 60_000);
    // When the timing of each email is checked through the daily send: campaignTiming.test.ts.
    expect(DAY).toBe(86_400_000);
  });
});

describe("an open house sign-in adds people through the same check", () => {
  it("agreed and reachable: added once, due as anyone is; never a bounced or stopped address, someone paused in it, or someone who had it", async () => {
    const s = await setup();
    await on(s);
    await s.t.run((ctx) => ctx.db.patch(s.campaignA, { triggerTag: "Open House" }));
    // Each sign-in is at another open house, a day later, so the sign-in's own limits are not what is tested.
    vi.useFakeTimers({ toFake: ["Date"] });
    const signIn = async (name: string, email: string, marketingConsent = true) => {
      vi.setSystemTime(Date.now() + DAY);
      await s.t.mutation(internal.openHouse.storeRegistration, { organizationId: s.orgA, name, email, phone: "239-555-0100", marketingConsent } as never);
    };
    const records = async (contactId: Id<"contacts">) =>
      (await s.t.run((ctx) => ctx.db.query("dripEnrollments").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect())).map((row) => row.status);

    const before = Date.now();
    await signIn("Ana Ruiz", "ana@example.test");
    await signIn("Ana Ruiz", "ana@example.test");
    expect(await records(s.ana)).toEqual(["active"]);
    const [added] = await s.t.run((ctx) => ctx.db.query("dripEnrollments").collect());
    expect(added).toMatchObject({ campaignId: s.campaignA, currentStep: 0 });
    expect(added.nextActionAt).toBeGreaterThanOrEqual(before);
    // Paused by the agent: signing in again is not a second record that starts the emails over.
    await s.a.mutation(api.enrollments.pause, { id: added._id });
    await signIn("Ana Ruiz", "ana@example.test");
    expect(await records(s.ana)).toEqual(["paused"]);
    await s.a.mutation(api.enrollments.cancel, { id: added._id });
    await signIn("Ana Ruiz", "ana@example.test");
    expect(await records(s.ana)).toEqual(["completed"]);
    // Nor someone past the end of a campaign made shorter: they have had every email.
    const past = await contact(s, "Past End");
    const pastRecord = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: past });
    await s.t.run((ctx) => ctx.db.patch(pastRecord, { currentStep: 99 }));
    await signIn("Past End", "past.end@example.test");
    expect(await records(past)).toEqual(["active"]);

    const bounced = await contact(s, "Bounced Bill", { emailBounces: [{ address: "bounced.bill@example.test", at: 1, type: "permanent" }] });
    await signIn("Bounced Bill", "bounced.bill@example.test");
    const stopped = await contact(s, "Stop Sam");
    await s.t.run((ctx) => writeAddress(ctx, s.orgA, "stop.sam@example.test", { decision: "stopped", source: "agent" }, { createdAt: 1 }));
    await signIn("Stop Sam", "stop.sam@example.test");
    const noConsent = await contact(s, "Not Agreed");
    await signIn("Not Agreed", "not.agreed@example.test", false);
    for (const id of [bounced, stopped, noConsent]) expect(await records(id)).toEqual([]);
  });
});

describe("H10b: every function checks the campaign's workspace and the contact's", () => {
  it("adding refuses another workspace's campaign or contact, one at a time or several, and adds nothing", async () => {
    const s = await setup();
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignB, contactId: s.ana })).rejects.toThrow(CAMPAIGN_NOT_FOUND);
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.bo })).rejects.toThrow(CONTACT_NOT_FOUND);
    await expect(s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignB, contactIds: [s.ana] })).rejects.toThrow(CAMPAIGN_NOT_FOUND);
    await expect(s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: [s.ana, s.bo] })).rejects.toThrow(CONTACT_NOT_FOUND);
    expect(await s.t.run((ctx) => ctx.db.query("dripEnrollments").collect())).toEqual([]);
  });

  it("pause, resume and take out refuse a record of another workspace, or one pointing at another's campaign or contact", async () => {
    const s = await setup();
    const theirs = await s.b.mutation(api.enrollments.enroll, { campaignId: s.campaignB, contactId: s.bo });
    // Bad data: records in A's workspace pointing at B's campaign, or at B's contact.
    const toTheirCampaign = await s.t.run((ctx) =>
      ctx.db.insert("dripEnrollments", { organizationId: s.orgA, campaignId: s.campaignB, contactId: s.ana, status: "paused", currentStep: 0, enrolledAt: 1 }),
    );
    const toTheirContact = await s.t.run((ctx) =>
      ctx.db.insert("dripEnrollments", { organizationId: s.orgA, campaignId: s.campaignA, contactId: s.bo, status: "paused", currentStep: 0, enrolledAt: 1 }),
    );
    for (const name of ["pause", "resume", "cancel"] as const) {
      await expect(s.a.mutation(api.enrollments[name], { id: theirs })).rejects.toThrow(RECORD_NOT_FOUND);
      await expect(s.a.mutation(api.enrollments[name], { id: toTheirCampaign })).rejects.toThrow(CAMPAIGN_NOT_FOUND);
      await expect(s.a.mutation(api.enrollments[name], { id: toTheirContact })).rejects.toThrow(CONTACT_NOT_FOUND);
    }
    expect(await s.get(theirs)).toMatchObject({ status: "active" });
    expect(await s.get(toTheirCampaign)).toMatchObject({ status: "paused" });
    expect(await s.get(toTheirContact)).toMatchObject({ status: "paused" });
    expect(await s.a.query(api.enrollments.people, { campaignId: s.campaignB })).toBeNull();
  });

  it("someone who may not edit can see the people but cannot add, pause, let go on or take out", async () => {
    const s = await setup();
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await expect(s.helper.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana })).rejects.toThrow("but not change it");
    await expect(s.helper.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: [s.ana] })).rejects.toThrow("but not change it");
    for (const name of ["pause", "resume", "cancel"] as const) {
      await expect(s.helper.mutation(api.enrollments[name], { id })).rejects.toThrow("but not change it");
    }
    expect((await s.helper.query(api.enrollments.people, { campaignId: s.campaignA }))?.rows).toHaveLength(1);
  });
});

describe("H10b: pausing, letting go on and taking out", () => {
  it("a paused person goes on from where they stopped; letting go on is refused, in words, when they cannot get emails now", async () => {
    const s = await setup();
    await on(s);
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await s.t.run((ctx) => ctx.db.patch(id, { currentStep: 1, nextActionAt: 12345 }));
    await s.a.mutation(api.enrollments.pause, { id });
    await s.t.run((ctx) => ctx.db.patch(s.ana, { unsubscribed: true }));
    await expect(s.a.mutation(api.enrollments.resume, { id })).rejects.toThrow("Ana Ruiz unsubscribed from your emails.");
    await s.t.run((ctx) => ctx.db.patch(s.ana, { unsubscribed: false }));
    await s.a.mutation(api.enrollments.resume, { id });
    expect(await s.get(id)).toMatchObject({ status: "active", currentStep: 1, nextActionAt: 12345 });
    // Taking out twice changes nothing the second time.
    await s.a.mutation(api.enrollments.cancel, { id });
    await s.a.mutation(api.enrollments.cancel, { id });
    const out = await s.get(id);
    expect(out).toMatchObject({ status: "completed" });
    expect(out?.nextActionAt).toBeUndefined();
  });
});

describe("H10b: paused people and a campaign that was off", () => {
  it("added and paused while it was off, let go on once it is on: their first email still waits its full time", async () => {
    const s = await setup();
    await s.a.mutation(api.campaigns.update, {
      id: s.campaignA, steps: [{ delayDays: 5, templateId: s.tplA, channel: "email" }],
    });
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await s.a.mutation(api.enrollments.pause, { id });
    await on(s);
    const now = Date.now();
    await s.a.mutation(api.enrollments.resume, { id });
    expect((await s.get(id))?.nextActionAt).toBeGreaterThanOrEqual(now + 5 * DAY);
  });
});

describe("H10b: someone taken out or unsubscribed mid-campaign never gets another email", () => {
  async function afterFirstEmail() {
    const fetch = sendingWorks();
    const s = await setup();
    await on(s);
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await dueNow(s, id);
    await run(s);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await s.get(id)).toMatchObject({ status: "active", currentStep: 1 });
    return { s, id, fetch };
  }

  it("taken out: the next run sends nothing, even with a due date left on the record", async () => {
    const { s, id, fetch } = await afterFirstEmail();
    await s.a.mutation(api.enrollments.cancel, { id });
    await dueNow(s, id);
    await run(s);
    await run(s);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await s.get(id)).toMatchObject({ status: "completed", currentStep: 1 });
  });

  it("paused: nothing is sent while paused", async () => {
    const { s, id, fetch } = await afterFirstEmail();
    await s.a.mutation(api.enrollments.pause, { id });
    await dueNow(s, id);
    await run(s);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("unsubscribed: the next run sends nothing and their time in the campaign ends", async () => {
    const { s, id, fetch } = await afterFirstEmail();
    await s.t.run((ctx) => ctx.db.patch(s.ana, { unsubscribed: true }));
    await dueNow(s, id);
    await run(s);
    await run(s);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await s.get(id)).toMatchObject({ status: "unsubscribed" });
  });

  it("an address that now reads stopped, or bounced, or a deleted contact: nothing is sent", async () => {
    const { s, id, fetch } = await afterFirstEmail();
    await s.t.run((ctx) => writeAddress(ctx, s.orgA, "ana@example.test", { decision: "stopped", source: "agent" }, { createdAt: 2 }));
    await dueNow(s, id);
    await run(s);
    expect(fetch).toHaveBeenCalledTimes(1);

    const other = await afterFirstEmail();
    await other.s.t.run((ctx) => ctx.db.patch(other.s.ana, { emailBounces: [{ address: "ana@example.test", at: 2, type: "permanent" }] }));
    await dueNow(other.s, other.id);
    await run(other.s);
    expect(other.fetch).toHaveBeenCalledTimes(1);
    expect(await other.s.get(other.id)).toMatchObject({ status: "active", currentStep: 1 });

    const third = await afterFirstEmail();
    await third.s.t.run((ctx) => ctx.db.patch(third.s.ana, { deletedAt: 5 }));
    await dueNow(third.s, third.id);
    await run(third.s);
    expect(third.fetch).toHaveBeenCalledTimes(1);
  });

  it("checked again at the moment of sending: a record no longer running is never read as sendable or moved on", async () => {
    const { s, id } = await afterFirstEmail();
    await s.a.mutation(api.enrollments.cancel, { id });
    expect(await s.t.query(internal.dripProcessor.getEnrollmentData, { enrollmentId: id })).toBeNull();
    await s.t.mutation(internal.dripProcessor.advanceEnrollment, { enrollmentId: id, step: 1, runStartedAt: Date.now() });
    const after = await s.get(id);
    expect(after).toMatchObject({ status: "completed", currentStep: 1 });
    expect(after?.nextActionAt).toBeUndefined();
  });
});

describe("H10b: a campaign's people", () => {
  it("lists the newest added first with where each stands and what stops their emails, and counts by state", async () => {
    const s = await setup();
    const cy = await contact(s, "Cy Park");
    const dee = await contact(s, "Dee Fox");
    const eve = await contact(s, "Eve Hart");
    const ids = await s.t.run(async (ctx) => {
      const row = (contactId: Id<"contacts">, status: "active" | "paused" | "completed" | "unsubscribed", currentStep: number, enrolledAt: number) =>
        ctx.db.insert("dripEnrollments", { organizationId: s.orgA, campaignId: s.campaignA, contactId, status, currentStep, enrolledAt });
      return {
        ana: await row(s.ana, "active", 0, 1),
        cy: await row(cy, "completed", 2, 2), // had both emails
        dee: await row(dee, "completed", 1, 3), // taken out after the first
        eve: await row(eve, "paused", 1, 4),
      };
    });
    await s.t.run((ctx) => ctx.db.patch(s.ana, { primaryEmail: undefined }));
    await s.t.run((ctx) => ctx.db.patch(eve, { deletedAt: 9 }));
    sendingWorks();
    const people = await s.a.query(api.enrollments.people, { campaignId: s.campaignA });
    expect(people?.counts).toEqual({ in: 1, paused: 1, finished: 1, taken_out: 1, unsubscribed: 0 });
    expect(people?.waiting).toEqual({ no_email: 1 });
    expect(people?.complete).toBe(true);
    expect(people?.more).toBe(false);
    expect(people?.rows.map((row) => [row._id, row.name, row.state, row.emailNumber, row.problem])).toEqual([
      [ids.eve, null, "paused", 2, "contact_deleted"],
      [ids.dee, "Dee Fox", "taken_out", 2, null],
      [ids.cy, "Cy Park", "finished", 3, null],
      [ids.ana, "Ana Ruiz", "in", 1, "no_email"],
    ]);
  });

  it("counts and lists people, not records: someone taken out and added again is one person, where they stand now", async () => {
    const s = await setup();
    const add = () => s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await s.a.mutation(api.enrollments.cancel, { id: await add() });
    await s.a.mutation(api.enrollments.cancel, { id: await add() });
    const read = async () => (await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!;
    expect((await read()).counts).toEqual({ in: 0, paused: 0, finished: 0, taken_out: 1, unsubscribed: 0 });
    const now = await add();
    expect((await read()).counts).toEqual({ in: 1, paused: 0, finished: 0, taken_out: 0, unsubscribed: 0 });
    expect((await read()).rows.map((row) => row._id)).toEqual([now]);
    // Old data with an older record still running behind a newer closed one: the running one is never hidden.
    await s.a.mutation(api.enrollments.cancel, { id: now });
    const [oldest] = await s.t.run((ctx) => ctx.db.query("dripEnrollments").collect());
    await s.t.run((ctx) => ctx.db.patch(oldest._id, { status: "active", endedAs: undefined }));
    expect((await read()).rows.map((row) => [row._id, row.state])).toEqual([[oldest._id, "in"]]);
  });

  it("finding people to add: by name, by tag or both; those in it are left out, those who were are marked, and the check says who cannot", async () => {
    const s = await setup();
    const buyers = await Promise.all(["Bea Buyer", "Cal Buyer", "Dot Buyer", "Eli Buyer"].map((name) => contact(s, name, { tags: ["Buyer"] })));
    await s.t.run(async (ctx) => {
      await writeAddress(ctx, s.orgA, "eli.buyer@example.test", { decision: "stopped", source: "agent" }, { createdAt: 1 });
    });
    await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: buyers[0] });
    await s.a.mutation(api.enrollments.cancel, {
      id: await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: buyers[1] }),
    });
    const find = async (fields: { search?: string; tag?: string }) => {
      const found = await s.a.query(api.enrollments.toAdd, { campaignId: s.campaignA, ...fields });
      return { people: found!.people.map((one) => [one.name, one.problem, one.before]), more: found!.more };
    };
    expect(await find({ tag: "Buyer" })).toEqual({
      people: [["Cal Buyer", null, true], ["Dot Buyer", null, false], ["Eli Buyer", "stopped", false]], more: false,
    });
    expect((await find({ tag: "Buyer", search: " dot " })).people).toEqual([["Dot Buyer", null, false]]);
    expect((await find({ search: "ana@" })).people).toEqual([["Ana Ruiz", null, false]]);
    // Nothing asked for is nobody, not everybody.
    expect(await find({})).toEqual({ people: [], more: false });
    expect(await find({ search: "  " })).toEqual({ people: [], more: false });
    // Another workspace finds nobody of ours, in its campaign or in this one.
    expect(await s.b.query(api.enrollments.toAdd, { campaignId: s.campaignA, tag: "Buyer" })).toBeNull();
    expect(await s.b.query(api.enrollments.toAdd, { campaignId: s.campaignB, tag: "Buyer" })).toEqual({ people: [], more: false });
  });

  it(`finding people lists at most ${PEOPLE_ADD_MAX}, and once they are added the next ones come up`, async () => {
    const s = await setup();
    for (let at = 0; at < PEOPLE_ADD_MAX + 2; at++) await contact(s, `Buyer ${String(at).padStart(2, "0")}`, { tags: ["Buyer"] });
    const find = async () => (await s.a.query(api.enrollments.toAdd, { campaignId: s.campaignA, tag: "Buyer" }))!;
    const first = await find();
    expect([first.people.length, first.more]).toEqual([PEOPLE_ADD_MAX, true]);
    await s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: first.people.map((one) => one._id) });
    const rest = await find();
    expect([rest.people.map((one) => one.name), rest.more]).toEqual([["Buyer 50", "Buyer 51"], false]);
  });

  it("past the records that are read, someone who was in it long ago is still marked, and someone still in it still left out", { timeout: 120_000 }, async () => {
    const s = await setup();
    const was = await contact(s, "Cal Buyer", { tags: ["Buyer"] });
    const still = await contact(s, "Dot Buyer", { tags: ["Buyer"] });
    await contact(s, "Eli Buyer", { tags: ["Buyer"] });
    await s.a.mutation(api.enrollments.cancel, { id: await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: was }) });
    await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: still });
    const find = async () => (await s.a.query(api.enrollments.toAdd, { campaignId: s.campaignA, tag: "Buyer" }))!;
    const found = [["Cal Buyer", true], ["Eli Buyer", false]];
    expect((await find()).people.map((one) => [one.name, one.before])).toEqual(found);
    // Newer records than are read, all one old person's, push those two out of the ones read.
    const filler = await contact(s, "Zed Other");
    await s.t.run(async (ctx) => {
      for (let at = 0; at <= BEFORE_RECORDS_MAX; at++) {
        await ctx.db.insert("dripEnrollments", {
          organizationId: s.orgA, campaignId: s.campaignA, contactId: filler, status: "completed", endedAs: "finished", currentStep: 2, enrolledAt: at,
        });
      }
    });
    const after = await find();
    expect([after.people.map((one) => [one.name, one.before]), after.more]).toEqual([found, false]);
  });

  it("each row says what would stop the next email, from the check the daily send makes: everything it waits for shows", async () => {
    const s = await setup();
    await on(s);
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    const row = async () => (await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!.rows[0];
    /** What the row says, and that a run with the same thing wrong sends nothing and leaves them on their place. */
    const check = async (problem: string | null, fetch: ReturnType<typeof sendingWorks>) => {
      expect((await row()).problem).toBe(problem);
      const before = fetch.mock.calls.length;
      await dueNow(s, id);
      await run(s);
      expect(fetch.mock.calls.length).toBe(before);
      expect(await s.get(id)).toMatchObject({ status: "active", currentStep: 0 });
      expect((await row()).problem).toBe(problem);
    };
    // The workspace's.
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await row()).problem).toBe("link_not_set_up");
    const fetch = sendingWorks();
    vi.stubEnv("RESEND_API_KEY", "");
    await check("email_not_set_up", fetch);
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    platform.domain = "realplatform.com";
    await check("web_address_not_set_up", fetch);
    platform.domain = "platform.test";
    const address = (await s.t.run((ctx) => ctx.db.get(s.orgA)))!.physicalAddress;
    await s.t.run((ctx) => ctx.db.patch(s.orgA, { physicalAddress: undefined }));
    await check("no_mailing_address", fetch);
    // These are the notice's to say, not the waiting line's.
    expect((await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!.waiting).toEqual({});
    await s.t.run((ctx) => ctx.db.patch(s.orgA, { physicalAddress: address }));
    // The email's.
    await s.t.run((ctx) => ctx.db.patch(s.tplA, { body: "<p>{{propertyAddress}}</p>" }));
    await check("cannot_fill", fetch);
    await s.t.run((ctx) => ctx.db.patch(s.tplA, { body: `<p>${"long ".repeat(40_000)}</p>` }));
    expect((await row()).problem).toBeNull();
    await dueNow(s, id);
    await run(s);
    await check("too_long", fetch);
    await s.t.run((ctx) => ctx.db.patch(s.tplA, { body: "<p>Hello</p>" }));
    const steps = (await s.t.run((ctx) => ctx.db.get(s.campaignA)))!.steps;
    await s.t.run((ctx) => ctx.db.patch(s.campaignA, { steps: steps.map((step) => ({ ...step, channel: "sms" as const })) }));
    await check("text_step", fetch);
    const gone = await s.a.mutation(api.templates.create, { name: "Gone", subject: "Hi", body: "<p>x</p>" });
    await s.t.run(async (ctx) => {
      await ctx.db.patch(s.campaignA, { steps: steps.map((step) => ({ ...step, templateId: gone })) });
      await ctx.db.delete(gone);
    });
    await check("template_missing", fetch);
    await s.t.run((ctx) => ctx.db.patch(s.campaignA, { steps }));
    // The person's.
    await s.t.run((ctx) => ctx.db.patch(s.ana, { deletedAt: 1 }));
    await check("contact_deleted", fetch);
    await s.t.run((ctx) => ctx.db.patch(s.ana, { deletedAt: undefined }));
    // And with nothing wrong, nothing said, and the email goes.
    await dueNow(s, id);
    await run(s);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await row()).toMatchObject({ problem: null, emailNumber: 2, triedAgain: null, unsettled: false, unconfirmed: [] });
  });

  it("a no from the service shows on the row until it goes: not set up as waiting, refused as tried again", async () => {
    const s = await setup();
    sendingWorks();
    await on(s);
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    const row = async () => (await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!.rows[0];
    const says = (status: number, name: string) =>
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name, message: name, statusCode: status }), { status, headers: { "content-type": "application/json" } })));
    says(403, "validation_error");
    await dueNow(s, id);
    await run(s);
    expect(await row()).toMatchObject({ problem: "not_set_up", triedAgain: null });
    says(422, "validation_error");
    await dueNow(s, id);
    await run(s);
    expect(await row()).toMatchObject({ problem: null, triedAgain: "refused" });
    expect((await row()).nextActionAt).toBeGreaterThan(Date.now());
    sendingWorks();
    await dueNow(s, id);
    await run(s);
    expect(await row()).toMatchObject({ problem: null, triedAgain: null, emailNumber: 2 });
  });

  it("the waiting counts are of people still running: not the paused, nor the unsubscribed", async () => {
    const s = await setup();
    sendingWorks();
    const [one, two, three] = [await contact(s, "One"), await contact(s, "Two"), await contact(s, "Three")];
    for (const contactId of [one, two, three]) await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId });
    const records = (await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!.rows;
    await s.a.mutation(api.enrollments.pause, { id: records.find((row) => row.contactId === two)!._id });
    await s.t.run(async (ctx) => {
      await ctx.db.patch(one, { primaryEmail: undefined });
      await ctx.db.patch(two, { primaryEmail: undefined });
      await ctx.db.patch(three, { unsubscribed: true });
    });
    const people = (await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!;
    expect(people.waiting).toEqual({ no_email: 1 });
    expect(people.rows.map((row) => row.problem)).toEqual(["unsubscribed", "no_email", "no_email"]);
  });

  it("how a person's time ended stays as it was when an email is added later (P6); a place past the end has had every email", async () => {
    const s = await setup();
    sendingWorks();
    await on(s);
    const finished = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    for (let email = 0; email < 2; email++) {
      await dueNow(s, finished);
      await run(s);
    }
    const out = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: await contact(s, "Bea Out") });
    await s.a.mutation(api.enrollments.cancel, { id: out });
    const waiting = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: await contact(s, "Cal Wait") });
    await dueNow(s, waiting);
    await run(s);
    const states = async () =>
      Object.fromEntries((await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!.rows.map((row) => [row.name, row.state]));
    expect(await states()).toEqual({ "Ana Ruiz": "finished", "Bea Out": "taken_out", "Cal Wait": "in" });
    const steps = (await s.t.run((ctx) => ctx.db.get(s.campaignA)))!.steps;
    await s.a.mutation(api.campaigns.update, { id: s.campaignA, steps: [...steps, { ...steps[1] }] });
    expect(await states()).toEqual({ "Ana Ruiz": "finished", "Bea Out": "taken_out", "Cal Wait": "in" });
    // Made shorter than Cal's place: what will really happen is that they are finished, and nobody is left in it.
    await s.a.mutation(api.campaigns.update, { id: s.campaignA, steps: steps.slice(0, 1) });
    expect(await states()).toEqual({ "Ana Ruiz": "finished", "Bea Out": "taken_out", "Cal Wait": "finished" });
    expect(await s.a.mutation(api.campaigns.remove, { id: s.campaignA })).toEqual({ done: true });
  });

  it("past the end of a campaign made shorter while off: they can be added again, and their old record is closed as finished", async () => {
    const s = await setup();
    const old = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    await s.t.run((ctx) => ctx.db.patch(old, { currentStep: 1 }));
    // Still an email left: in it already.
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana })).rejects.toThrow("already in this campaign");
    const steps = (await s.t.run((ctx) => ctx.db.get(s.campaignA)))!.steps;
    await s.a.mutation(api.campaigns.update, { id: s.campaignA, steps: steps.slice(0, 1) });
    const fresh = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana });
    expect(await s.get(old)).toMatchObject({ status: "completed", endedAs: "finished" });
    expect(await s.get(fresh)).toMatchObject({ status: "active", currentStep: 0 });
    // Made longer again, they are in it once.
    await s.a.mutation(api.campaigns.update, { id: s.campaignA, steps });
    const rows = (await s.a.query(api.enrollments.people, { campaignId: s.campaignA }))!.rows;
    expect(rows.map((row) => [row._id, row.state])).toEqual([[fresh, "in"]]);
    await expect(s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignA, contactId: s.ana })).rejects.toThrow("already in this campaign");
  });

  it("several added at once, one deleted since they were ticked: named among those not added, the rest are added (Q2)", async () => {
    const s = await setup();
    const gone = await contact(s, "Gil Gone");
    await s.t.run((ctx) => ctx.db.patch(gone, { deletedAt: 1 }));
    expect(await s.a.mutation(api.enrollments.enrollMany, { campaignId: s.campaignA, contactIds: [gone, s.ana] })).toEqual({
      added: 1, refused: [{ contactId: gone, name: "Gil Gone", problem: "deleted" }],
    });
  });

  it(`shows the newest ${PEOPLE_SHOWN} and counts at most ${PEOPLE_COUNT_MAX}, saying when there are more`, async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      for (let at = 0; at <= PEOPLE_COUNT_MAX; at++) {
        const contactId = await ctx.db.insert("contacts", { organizationId: s.orgA, primaryName: `P${at}`, createdAt: at });
        await ctx.db.insert("dripEnrollments", { organizationId: s.orgA, campaignId: s.campaignA, contactId, status: "completed", currentStep: 2, enrolledAt: at });
      }
    });
    const people = await s.a.query(api.enrollments.people, { campaignId: s.campaignA });
    expect(people?.rows).toHaveLength(PEOPLE_SHOWN);
    expect(people?.counts.finished).toBe(PEOPLE_COUNT_MAX);
    expect(people?.complete).toBe(false);
    expect(people?.more).toBe(true);
  });
});
