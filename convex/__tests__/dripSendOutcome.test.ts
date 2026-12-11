import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { DUE_PAGE_SIZE, RUN_DEAD_MS, sendMark } from "../dripProcessor";
import { MORNING_HELD_ALERT, unconfirmedAlert, unconfirmedCount } from "../lib/campaignText";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// The product's own web address, set up: while it is the stand-in, no marketing email goes.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

/**
 * What the daily send does when the email service's answer never comes, when a run dies, and when two runs meet: no
 * email twice, none called sent that may not have gone, nobody skipped. The clock is fake and every scheduled retry
 * runs at its own time; the email service is a small copy of Resend's documented rules (keys kept 24 hours, the two
 * 409s: https://resend.com/docs/dashboard/emails/idempotency-keys and .../api-reference/errors).
 */
const realSetTimeout = globalThis.setTimeout;
const tick = () => new Promise<void>((resolve) => realSetTimeout(resolve, 0));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Wait for `work` while the fake clock moves on, `step` milliseconds at a time. */
async function moving<R>(work: Promise<R>, step = 250): Promise<R> {
  let done = false;
  const watched = work.finally(() => {
    done = true;
  });
  watched.catch(() => undefined);
  while (!done) {
    await tick();
    if (!done) vi.advanceTimersByTime(step);
  }
  return await watched;
}

type Mode =
  | "ok"
  /** Takes the email, then the connection drops before the answer. */
  | "taken_then_dropped"
  /** The connection drops before the email arrives. */
  | "dropped"
  | "down"
  | "busy"
  | "refuses"
  | "bad_key"
  | "still_working"
  /** Never answers; gives up only when the caller does. */
  | "hangs"
  /** Never answers and cannot be stopped: the action it is in is as good as dead. */
  | "dead";

/** The email service. `modes` is what each request meets in turn; the last one stays. */
function service(...modes: Mode[]) {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  const kept = new Map<string, { body: string; id: string; at: number }>();
  const delivered: Array<{ to: string; subject: string; html: string }> = [];
  const asked: Array<{ key: string; at: number }> = [];
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const error = (status: number, name: string) => answer(status, { name, message: name, statusCode: status });
  const on = { request: async () => {} };
  const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const key = new Headers(init?.headers).get("Idempotency-Key") ?? "";
    const body = String(init?.body);
    asked.push({ key, at: Date.now() });
    const mode = modes.length > 1 ? modes.shift()! : modes[0];
    await on.request();
    if (mode === "dropped") throw new TypeError("fetch failed: connection refused");
    if (mode === "dead") return await new Promise<Response>(() => {});
    if (mode === "hangs") {
      return await new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
      );
    }
    if (mode === "down") return error(500, "internal_server_error");
    if (mode === "busy") return error(429, "rate_limit_exceeded");
    if (mode === "bad_key") return error(401, "invalid_api_key");
    if (mode === "refuses") return error(422, "validation_error");
    if (mode === "still_working") return error(409, "concurrent_idempotent_requests");
    const before = kept.get(key);
    if (before && Date.now() - before.at < DAY) {
      if (before.body !== body) return error(409, "invalid_idempotent_request");
      if (mode === "taken_then_dropped") throw new TypeError("fetch failed: connection reset");
      return answer(200, { id: before.id });
    }
    const email = JSON.parse(body) as { to: string[] | string; subject: string; html: string };
    delivered.push({ to: [email.to].flat()[0], subject: email.subject, html: email.html });
    const id = `re_${delivered.length}`;
    kept.set(key, { body, id, at: Date.now() });
    if (mode === "taken_then_dropped") throw new TypeError("fetch failed: connection reset");
    return answer(200, { id });
  });
  vi.stubGlobal("fetch", fetch);
  return {
    delivered,
    asked,
    on,
    kept,
    subjects: () => delivered.map((email) => email.subject),
    /** What requests meet from now on. */
    now: (...next: Mode[]) => {
      modes.length = 0;
      modes.push(...next);
    },
  };
}

/** A campaign with an email per wait given, on, and Ana in it, added the Monday before the first run. */
async function campaign(delays: number[] = [0, 3]) {
  vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const templates: Id<"emailTemplates">[] = [];
  for (let at = 0; at < delays.length; at++) {
    templates.push(await a.mutation(api.templates.create, { name: `T${at + 1}`, subject: `Email ${at + 1}`, body: `<p>Words ${at + 1}</p>` }));
  }
  const campaignId = await t.run((ctx) =>
    ctx.db.insert("dripCampaigns", {
      organizationId: orgA, name: "Drip", isActive: true, createdAt: 1,
      steps: delays.map((delayDays, at) => ({ delayDays, templateId: templates[at], channel: "email" as const })),
    }),
  );
  const add = async (name: string) => {
    const contactId = await createTestContact(t, orgA, { primaryName: name, primaryEmail: `${name.split(" ")[0].toLowerCase()}@example.test` });
    const enrollmentId = await a.mutation(api.enrollments.enroll, { campaignId, contactId });
    return { contactId, enrollmentId };
  };
  const ana = await add("Ana Ruiz");
  const person = async (id = ana.enrollmentId) => (await t.run((ctx) => ctx.db.get(id)))!;
  const rows = () => t.run((ctx) => ctx.db.query("communications").collect());
  const alerts = async () => (await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message);
  const counted = async () => (await t.run((ctx) => ctx.db.query("usageLedger").collect())).reduce((sum, row) => sum + row.emailsSent, 0);
  const lastContacted = async () => (await t.run((ctx) => ctx.db.get(ana.contactId)))?.lastContactedAt;
  const shown = async () => (await a.query(api.enrollments.people, { campaignId }))!.rows;
  /** Everything scheduled for now (a chain of pages), run to the end. */
  const settle = async (step?: number) => {
    for (let chained = 0; chained < 8; chained++) {
      vi.advanceTimersByTime(1);
      await moving(t.finishInProgressScheduledFunctions(), step);
    }
  };
  /** The daily send, started at this time (nothing scheduled runs on the way there). */
  const runAt = async (when: string, step?: number) => {
    vi.setSystemTime(new Date(when));
    await moving(t.action(internal.dripProcessorActions.processDueEnrollments, {}), step);
    await settle(step);
  };
  /** Let this much time pass; everything scheduled runs when it is due. */
  const pass = async (hours: number) => {
    for (let half = 0; half < hours * 2; half++) {
      vi.advanceTimersByTime(HOUR / 2);
      await settle();
    }
  };
  return { t, a, orgA, templates, campaignId, ...ana, add, person, rows, alerts, counted, lastContacted, shown, runAt, pass };
}

const UNCONFIRMED = unconfirmedAlert("Drip", 1, { name: "Ana Ruiz", email: 1 });

describe("the email service never answers", () => {
  it("it had taken the email: the same one again an hour later is not a second email, and it is recorded as sent", async () => {
    const s = await campaign();
    const mail = service("taken_then_dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(mail.asked).toHaveLength(3);
    // Not called sent, and not called failed: nobody knows yet.
    expect((await s.rows()).map((row) => row.status)).toEqual(["queued"]);
    expect(await s.counted()).toBe(0);
    expect(await s.person()).toMatchObject({ status: "active", currentStep: 0, retrying: { step: 0 } });
    expect((await s.shown())[0]).toMatchObject({ unsettled: true, problem: null });

    mail.now("ok");
    await s.pass(1);
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect(new Set(mail.asked.map((request) => request.key)).size).toBe(1);
    expect((await s.rows()).map((row) => [row.status, row.externalId])).toEqual([["sent", "re_1"]]);
    expect(await s.counted()).toBe(1);
    const moved = await s.person();
    expect(moved).toMatchObject({ status: "active", currentStep: 1, nextActionAt: Date.parse("2026-12-11T13:00:00Z") });
    expect(moved.retrying).toBeUndefined();

    // The later retry and the end of the retries find it settled.
    const asked = mail.asked.length;
    await s.pass(8);
    expect(mail.asked).toHaveLength(asked);
    expect((await s.rows()).map((row) => row.status)).toEqual(["sent"]);
    expect(await s.alerts()).toEqual([]);
    await s.runAt("2026-12-11T14:00:00Z");
    expect(mail.subjects()).toEqual(["Email 1", "Email 2"]);
  });

  it.each(["dropped", "down", "taken_then_dropped"] as const)("all day (%s): tried after 1 and 6 hours, then unconfirmed, never sent, one notification, and they move on", async (mode) => {
    const s = await campaign();
    const mail = service(mode);
    await s.runAt("2026-12-08T14:00:00Z");
    await s.pass(12);
    const hours = [...new Set(mail.asked.map((request) => Math.round((request.at - Date.parse("2026-12-08T14:00:00Z")) / HOUR)))];
    expect(hours).toEqual([0, 1, 6]);
    expect(new Set(mail.asked.map((request) => request.key)).size).toBe(1);
    expect((await s.rows()).map((row) => [row.status, row.externalId])).toEqual([["unconfirmed", undefined]]);
    expect(await s.counted()).toBe(0);
    expect(await s.lastContacted()).toBeUndefined();
    expect(await s.alerts()).toEqual([UNCONFIRMED]);
    expect(await s.person()).toMatchObject({ status: "active", currentStep: 1, unconfirmedSteps: [0], nextActionAt: Date.parse("2026-12-11T13:00:00Z") });
    expect((await s.shown())[0]).toMatchObject({ state: "in", emailNumber: 2, unsettled: false, unconfirmed: [1] });

    // The next mornings, with the key long gone: email 1 is never handed over again, and email 2 goes on its day.
    mail.now("ok");
    const before = mail.delivered.length;
    await s.runAt("2026-12-09T14:00:08Z");
    await s.runAt("2026-12-10T14:00:00Z");
    expect(mail.delivered).toHaveLength(before);
    await s.runAt("2026-12-11T14:00:00Z");
    expect(mail.subjects().slice(before)).toEqual(["Email 2"]);
    expect(mail.subjects().filter((subject) => subject === "Email 1").length).toBeLessThanOrEqual(1);
  });

  it("the template, the sender's name and the footer are changed between the tries: the retry is the same email to the letter", async () => {
    const s = await campaign();
    const mail = service("taken_then_dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    await s.t.run(async (ctx) => {
      await ctx.db.patch(s.templates[0], { subject: "Changed", body: "<p>Changed</p>" });
      await ctx.db.patch(s.orgA, { name: "Another Name", physicalAddress: "1 Other Street" });
      await ctx.db.patch(s.contactId, { primaryName: "Anna Ruiz" });
    });
    mail.now("ok");
    await s.pass(1);
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect((await s.rows()).map((row) => [row.status, row.subject])).toEqual([["sent", "Email 1"]]);
  });

  it("the key was used for other content (409): the service has an email under it, so it is never sent under a new one", async () => {
    const s = await campaign();
    const mail = service("ok");
    // What an older version of this send left: the key used, with other words.
    mail.kept.set(`drip-${s.enrollmentId}-step-0-try-0`, { body: "other words", id: "re_old", at: Date.parse("2026-12-08T13:59:00Z") });
    await s.runAt("2026-12-08T14:00:00Z");
    expect(mail.delivered).toEqual([]);
    expect(mail.asked).toHaveLength(1);
    expect((await s.rows()).map((row) => row.status)).toEqual(["unconfirmed"]);
    expect(await s.alerts()).toEqual([UNCONFIRMED]);
    const after = await s.person();
    expect(after).toMatchObject({ status: "active", currentStep: 1 });
    // Not a refusal: nothing counts against the person.
    expect(after.failedSends).toBeUndefined();
    await s.pass(12);
    expect(mail.asked).toHaveLength(1);
  });

  it("the first request is still being worked on (409): tried again later with the same key, and nothing counts against them", async () => {
    const s = await campaign();
    const mail = service("still_working");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(await s.person()).toMatchObject({ currentStep: 0, retrying: { step: 0 } });
    expect((await s.person()).failedSends).toBeUndefined();
    mail.now("ok");
    await s.pass(1);
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect(new Set(mail.asked.map((request) => request.key)).size).toBe(1);
    expect((await s.rows()).map((row) => row.status)).toEqual(["sent"]);
  });

  it.each(["refuses", "busy", "bad_key", "still_working"] as const)("a try dropped after it was taken, then a no (%s): the no says nothing about the first, so the key never changes", async (then) => {
    const s = await campaign();
    const mail = service("taken_then_dropped", then);
    await s.runAt("2026-12-08T14:00:00Z");
    expect((await s.rows()).map((row) => row.status)).toEqual(["queued"]);
    expect((await s.person()).failedSends).toBeUndefined();
    mail.now("ok");
    await s.pass(1);
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect(new Set(mail.asked.map((request) => request.key)).size).toBe(1);
    expect((await s.rows()).map((row) => row.status)).toEqual(["sent"]);
  });

  it("a request that hangs is given up after 30 seconds, three times, and the page goes on to the next person", async () => {
    const s = await campaign();
    const bo = await s.add("Bo Lee");
    const mail = service("hangs", "hangs", "hangs", "ok");
    await s.runAt("2026-12-08T14:00:00Z", 1000);
    expect(mail.asked).toHaveLength(4);
    const waits = [1, 2].map((at) => mail.asked[at].at - mail.asked[at - 1].at);
    for (const wait of waits) expect(wait).toBeGreaterThanOrEqual(30_000);
    for (const wait of waits) expect(wait).toBeLessThan(40_000);
    expect(await s.person()).toMatchObject({ currentStep: 0, retrying: { step: 0 } });
    expect(await s.person(bo.enrollmentId)).toMatchObject({ currentStep: 1 });
  });

  it("three people the same day: one notification a day for the campaign, with the count", async () => {
    const s = await campaign();
    await s.add("Bo Lee");
    await s.add("Cy Park");
    service("down");
    await s.runAt("2026-12-08T14:00:00Z");
    await s.pass(8);
    expect(await s.alerts()).toEqual([unconfirmedAlert("Drip", 3, { name: "", email: 1 })]);
    expect((await s.alerts())[0]).toContain("3 emails");
    expect(unconfirmedCount("Drip", unconfirmedAlert("Drip", 1200, { name: "", email: 1 }))).toBe(1200);
    expect(unconfirmedCount("Other", unconfirmedAlert("Drip", 2, { name: "", email: 1 }))).toBeNull();
  });
});

describe("between the tries, the same last gate as any send", () => {
  const changes: Array<[string, (s: Awaited<ReturnType<typeof campaign>>) => Promise<unknown>, Record<string, unknown>]> = [
    ["the campaign was turned off", (s) => s.a.mutation(api.campaigns.toggleActive, { id: s.campaignId, on: false }), { status: "active", currentStep: 1 }],
    ["they were paused", (s) => s.a.mutation(api.enrollments.pause, { id: s.enrollmentId }), { status: "paused", currentStep: 1 }],
    ["they were taken out", (s) => s.a.mutation(api.enrollments.cancel, { id: s.enrollmentId }), { status: "completed", currentStep: 0, endedAs: "taken_out" }],
    ["they unsubscribed", (s) => s.t.run((ctx) => ctx.db.patch(s.contactId, { unsubscribed: true })), { status: "active", currentStep: 1 }],
    ["their address was corrected", (s) => s.t.run((ctx) => ctx.db.patch(s.contactId, { primaryEmail: "ana.new@example.test" })), { status: "active", currentStep: 1 }],
  ];
  it.each(changes)("%s: no more tries, and the email is left unconfirmed", async (_what, change, after) => {
    const s = await campaign();
    const mail = service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    const asked = mail.asked.length;
    await change(s);
    mail.now("ok");
    await s.pass(8);
    expect(mail.asked).toHaveLength(asked);
    expect(mail.delivered).toEqual([]);
    expect((await s.rows()).map((row) => row.status)).toEqual(["unconfirmed"]);
    expect(await s.person()).toMatchObject(after);
    expect((await s.person()).retrying).toBeUndefined();
    expect(await s.alerts()).toEqual([UNCONFIRMED]);
  });

  it("the campaign was deleted: no more tries, and the agent is told without its name; two people that day are one notification", async () => {
    const s = await campaign();
    const mail = service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    const asked = mail.asked.length;
    await s.a.mutation(api.campaigns.remove, { id: s.campaignId, takeOut: true });
    mail.now("ok");
    await s.pass(8);
    expect(mail.asked).toHaveLength(asked);
    expect((await s.rows()).map((row) => row.status)).toEqual(["unconfirmed"]);
    expect(await s.alerts()).toEqual([
      "We could not confirm email 1 to Ana Ruiz, from a campaign that was being deleted. It may or may not have gone. It is not sent again, so nobody gets it twice.",
    ]);

    const two = await campaign();
    await two.add("Bo Lee");
    service("dropped");
    await two.runAt("2026-12-08T14:00:00Z");
    await two.a.mutation(api.campaigns.remove, { id: two.campaignId, takeOut: true });
    await two.pass(8);
    expect(await two.alerts()).toEqual([
      "We could not confirm 2 emails from campaigns that were being deleted. They may or may not have gone. They are not sent again, so nobody gets one twice. The history on each person's page says so.",
    ]);
  });

  it("the count for deleted campaigns and a campaign's own are never taken for each other, whatever the campaign is called", () => {
    const odd = "x, from a campaign that was being deleted. It may or may not have gone.";
    for (const count of [1, 1200]) {
      expect(unconfirmedCount(null, unconfirmedAlert(null, count, { name: 'Ana "Annie" Ruiz', email: 1 }))).toBe(count);
      expect(unconfirmedCount("Drip", unconfirmedAlert(null, count, { name: "Ana", email: 1 }))).toBeNull();
      for (const name of ["Drip", odd]) expect(unconfirmedCount(null, unconfirmedAlert(name, count, { name: "Ana", email: 1 }))).toBeNull();
    }
  });

  it("a notice about deleted campaigns in the words used before is still counted, so it is raised and not followed by a second", () => {
    const one = "We could not confirm email 1 to Ana Ruiz, from a campaign that has since been deleted. It may or may not have gone. It is not sent again, so nobody gets it twice.";
    const many = "We could not confirm 1,200 emails from campaigns that have since been deleted. They may or may not have gone. They are not sent again, so nobody gets one twice. The history on each person's page says so.";
    expect([unconfirmedCount(null, one), unconfirmedCount(null, many)]).toEqual([1, 1200]);
    expect([unconfirmedCount("Drip", one), unconfirmedCount("Drip", many)]).toEqual([null, null]);
  });

  it("the 24-hour edge: nothing is tried again past 12 hours, whatever the scheduler did, and the next run settles it", async () => {
    const s = await campaign();
    const mail = service("taken_then_dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    const asked = mail.asked.length;
    const [job] = await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect()).then((jobs) =>
      jobs.filter((one) => one.name.includes("retryDripSend")),
    );
    mail.now("ok");
    // A retry that only got to run 23 hours and 59 minutes on: the key is as good as gone.
    vi.setSystemTime(new Date("2026-12-09T13:59:00Z"));
    await moving(s.t.action(internal.dripProcessorActions.retryDripSend, job.args[0]));
    expect(mail.asked).toHaveLength(asked);
    expect((await s.rows()).map((row) => row.status)).toEqual(["unconfirmed"]);

    // And with no retry having run at all (the clock jumps past them), the next morning's run never sends it.
    const other = await campaign();
    const second = service("taken_then_dropped");
    await other.runAt("2026-12-08T14:00:00Z");
    second.now("ok");
    await other.runAt("2026-12-09T14:00:00Z");
    expect(second.subjects()).toEqual(["Email 1"]);
    expect((await other.rows()).map((row) => row.status)).toEqual(["unconfirmed"]);
    expect(await other.person()).toMatchObject({ currentStep: 1, unconfirmedSteps: [0] });
  });

  it("a run while the email is being tried again leaves the person exactly as they are", async () => {
    const s = await campaign();
    const mail = service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    await s.t.run((ctx) => ctx.db.patch(s.enrollmentId, { nextActionAt: 1 }));
    const before = await s.person();
    const asked = mail.asked.length;
    await s.runAt("2026-12-08T14:20:00Z");
    await s.runAt("2026-12-08T17:00:00Z");
    expect(mail.asked).toHaveLength(asked);
    expect(await s.person()).toEqual(before);
    expect((await s.rows()).map((row) => row.status)).toEqual(["queued"]);
  });

  it("the prepared email is not kept on our tables, only with the scheduled tries", async () => {
    const s = await campaign();
    service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(JSON.stringify([await s.person(), await s.rows()])).not.toContain("unsubscribe");
  });
});

describe("a run that stopped, and two runs at once", () => {
  it("stopped between the mark and the service: unconfirmed, not sent, not counted, and told (the reviewer's P3)", async () => {
    const s = await campaign();
    const mail = service("ok");
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    await s.t.mutation(internal.dripProcessor.startDripSend, {
      enrollmentId: s.enrollmentId, step: 0, subject: "Email 1", body: "<p>Words 1</p>", toEmail: "ana@example.test", runStartedAt: Date.now(),
    });
    await s.runAt("2026-12-09T14:00:00Z");
    expect(mail.asked).toEqual([]);
    expect((await s.rows()).map((row) => [row.status, row.externalId])).toEqual([["unconfirmed", undefined]]);
    expect(await s.counted()).toBe(0);
    expect(await s.lastContacted()).toBeUndefined();
    expect(await s.alerts()).toEqual([UNCONFIRMED]);
    expect(await s.person()).toMatchObject({ currentStep: 1, nextActionAt: Date.parse("2026-12-12T13:00:00Z") });
  });

  const closings: Array<[string, (s: Awaited<ReturnType<typeof campaign>>) => Promise<unknown>, string]> = [
    ["taken out", (s) => s.a.mutation(api.enrollments.cancel, { id: s.enrollmentId }), "completed"],
    ["marked unsubscribed", (s) => s.t.mutation(internal.dripProcessor.markUnsubscribed, { enrollmentId: s.enrollmentId }), "unsubscribed"],
    ["closed by being added again after the campaign was made shorter", async (s) => {
      await s.t.run(async (ctx) => {
        const steps = (await ctx.db.get(s.campaignId))!.steps;
        await ctx.db.patch(s.campaignId, { steps: steps.slice(0, 1) });
      });
      await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaignId, contactId: s.contactId });
    }, "completed"],
  ];
  it.each(closings)("stopped between the mark and the service, then %s: the email does not stay queued for good", async (_how, close, status) => {
    const s = await campaign();
    const mail = service("ok");
    // On the second email, so a campaign cut to one email is past its end for them.
    await s.t.run((ctx) => ctx.db.patch(s.enrollmentId, { currentStep: 1, nextActionAt: Date.parse("2026-12-08T13:00:00Z") }));
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    await s.t.mutation(internal.dripProcessor.startDripSend, {
      enrollmentId: s.enrollmentId, step: 1, subject: "Email 2", body: "<p>Words 2</p>", toEmail: "ana@example.test", runStartedAt: Date.now(),
    });
    vi.setSystemTime(new Date("2026-12-08T14:10:00Z"));
    await close(s);
    // Not yet: for all anyone knows it is going out right now.
    await s.pass(0.5);
    expect((await s.rows()).map((row) => row.status)).toEqual(["queued"]);
    await s.pass(0.5);
    expect((await s.rows()).map((row) => [row.status, row.externalId])).toEqual([["unconfirmed", undefined]]);
    expect(await s.person()).toMatchObject({ status, currentStep: 1, unconfirmedSteps: [1] });
    expect(await s.alerts()).toEqual([unconfirmedAlert("Drip", 1, { name: "Ana Ruiz", email: 2 })]);
    expect(await s.counted()).toBe(0);
    expect(mail.asked).toEqual([]);
  });

  it("left marked days ago, then taken out: settled at once", async () => {
    const s = await campaign();
    service("ok");
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    await s.t.mutation(internal.dripProcessor.startDripSend, {
      enrollmentId: s.enrollmentId, step: 0, subject: "Email 1", body: "<p>Words 1</p>", toEmail: "ana@example.test", runStartedAt: Date.now(),
    });
    vi.setSystemTime(new Date("2026-12-11T09:00:00Z"));
    await s.a.mutation(api.enrollments.cancel, { id: s.enrollmentId });
    await s.pass(0.5);
    expect((await s.rows()).map((row) => row.status)).toEqual(["unconfirmed"]);
  });

  it.each([["ok", "sent", 1], ["refuses", "failed", 0]] as const)(
    "taken out while the email is on its way (%s): the real answer is what is kept, with nothing to tell",
    async (mode, status, counted) => {
      const s = await campaign();
      const mail = service(mode);
      mail.on.request = async () => void (await s.a.mutation(api.enrollments.cancel, { id: s.enrollmentId }));
      await s.runAt("2026-12-08T14:00:00Z");
      await s.pass(2);
      expect(mail.asked).toHaveLength(1);
      expect((await s.rows()).map((row) => row.status)).toEqual([status]);
      expect(await s.counted()).toBe(counted);
      expect((await s.person()).unconfirmedSteps).toBeUndefined();
      expect(await s.alerts()).not.toContain(UNCONFIRMED);
    },
  );

  it.each([[1, "taken out"], [6, "taken out"], [1, "deleted"]] as const)(
    "its %i-hour retry is on its way when they are %s: recorded as sent once the answer comes, and no false alarm",
    async (hour, how) => {
      const s = await campaign();
      const mail = service("dropped");
      await s.runAt("2026-12-08T14:00:00Z");
      await s.pass(hour - 0.5);
      mail.now("ok");
      mail.on.request = async () => {
        mail.on.request = async () => {};
        if (how === "deleted") await s.a.mutation(api.campaigns.remove, { id: s.campaignId, takeOut: true });
        else await s.a.mutation(api.enrollments.cancel, { id: s.enrollmentId });
        // What closing them schedules gets its turn before the answer does.
        vi.advanceTimersByTime(5);
        for (let turn = 0; turn < 20; turn++) await tick();
      };
      await s.pass(8);
      expect(mail.subjects()).toEqual(["Email 1"]);
      expect((await s.rows()).map((row) => row.status)).toEqual(["sent"]);
      expect(await s.counted()).toBe(1);
      expect(await s.alerts()).toEqual([]);
      if (how === "deleted") return;
      const after = await s.person();
      expect(after).toMatchObject({ status: "completed", endedAs: "taken_out", currentStep: 0 });
      expect([after.retrying, after.unconfirmedSteps]).toEqual([undefined, undefined]);
    },
  );

  it("a second run started while one is going stops at once (P2)", async () => {
    const s = await campaign([0, 3, 3]);
    const mail = service("ok");
    let second = false;
    mail.on.request = async () => {
      if (second) return;
      second = true;
      await s.t.action(internal.dripProcessorActions.processDueEnrollments, {});
    };
    await s.runAt("2026-12-08T14:00:00Z");
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect(await s.person()).toMatchObject({ currentStep: 1 });
    expect((await s.rows()).map((row) => [row.status, row.externalId])).toEqual([["sent", "re_1"]]);
    expect(await s.counted()).toBe(1);
    expect(await s.t.run((ctx) => ctx.db.query("dripRuns").collect())).toEqual([]);
  });

  it.each(["ok", "refuses"] as const)("even if two did run, the one that finds the other's fresh mark leaves it alone (P2, the service says %s)", async (mode) => {
    const s = await campaign([0, 3, 3]);
    const mail = service(mode);
    let second = false;
    mail.on.request = async () => {
      if (second) return;
      second = true;
      await s.t.run(async (ctx) => {
        for (const run of await ctx.db.query("dripRuns").collect()) await ctx.db.delete(run._id);
      });
      await s.t.action(internal.dripProcessorActions.processDueEnrollments, {});
    };
    await s.runAt("2026-12-08T14:00:00Z");
    expect(mail.asked).toHaveLength(1);
    const rows = (await s.rows()).map((row) => [row.status, row.externalId]);
    if (mode === "ok") {
      expect(rows).toEqual([["sent", "re_1"]]);
      expect(await s.person()).toMatchObject({ currentStep: 1 });
    } else {
      expect(rows).toEqual([["failed", undefined]]);
      expect(await s.person()).toMatchObject({ currentStep: 0, failedSends: 1 });
      expect(await s.counted()).toBe(0);
    }
  });

  it.each(["its stand-in", "another run that took it over"] as const)("a page still alive while %s goes through the same people: nobody gets their next email the same morning", async (which) => {
    const s = await campaign([0, 1, 1]);
    const ids = [s.enrollmentId];
    for (let at = 0; at < 4; at++) ids.push((await s.add(`P${at} Person`)).enrollmentId);
    const mail = service("ok");
    const before = Date.parse("2026-12-08T14:00:00Z");
    let second = false;
    mail.on.request = async () => {
      if (second) return;
      second = true;
      if (which === "its stand-in") {
        await s.t.action(internal.dripProcessorActions.processDueEnrollments, { cursor: null, before, page: 0, again: true });
      } else {
        await s.t.run(async (ctx) => {
          const run = (await ctx.db.query("dripRuns").first())!;
          await ctx.db.patch(run._id, { aliveAt: Date.now() - RUN_DEAD_MS });
        });
        await s.t.action(internal.dripProcessorActions.processDueEnrollments, {});
      }
    };
    await s.runAt("2026-12-08T14:00:00Z");
    expect(second).toBe(true);
    expect(mail.subjects()).toEqual(Array(5).fill("Email 1"));
    expect(new Set(mail.delivered.map((email) => email.to)).size).toBe(5);
    expect(await s.counted()).toBe(5);
    for (const id of ids) expect(await s.person(id)).toMatchObject({ currentStep: 1, nextActionAt: Date.parse("2026-12-09T13:00:00Z") });
    // And the next morning each gets the second, once.
    await s.runAt("2026-12-09T14:00:00Z");
    expect(mail.subjects().slice(5)).toEqual(Array(5).fill("Email 2"));
  });

  it("only someone due in the run is started: not one already moved on, nor one out of the due list", async () => {
    const s = await campaign();
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    const start = () =>
      s.t.mutation(internal.dripProcessor.startDripSend, {
        enrollmentId: s.enrollmentId, step: 0, subject: "Email 1", body: "b", toEmail: "ana@example.test", runStartedAt: Date.now(),
      });
    for (const nextActionAt of [Date.now() + 1, undefined]) {
      await s.t.run((ctx) => ctx.db.patch(s.enrollmentId, { nextActionAt }));
      expect(await start()).toEqual({ is: "not_now" });
    }
    await s.t.run((ctx) => ctx.db.patch(s.enrollmentId, { nextActionAt: Date.now() }));
    expect(await start()).toMatchObject({ is: "go" });
  });

  it("the first page dies before it has done anything: its stand-in takes the marker and sends the morning's emails", async () => {
    const s = await campaign();
    const mail = service("ok");
    // What such a page leaves behind: its stand-in, and no marker.
    vi.setSystemTime(new Date("2026-12-08T14:11:00Z"));
    const standIn = { cursor: null, before: Date.parse("2026-12-08T14:00:00Z"), page: 0, again: true, silent: 0 };
    await moving(s.t.action(internal.dripProcessorActions.processDueEnrollments, standIn));
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect(await s.t.run((ctx) => ctx.db.query("dripRuns").collect())).toEqual([]);
    // Any later page with no marker is of a run that is over, and does nothing.
    await s.add("Late Person");
    await moving(s.t.action(internal.dripProcessorActions.processDueEnrollments, { ...standIn, before: Date.now(), page: 1 }));
    expect(mail.subjects()).toEqual(["Email 1"]);
    // A run refused because another is going calls off the stand-in it had scheduled first.
    await s.t.run((ctx) => ctx.db.insert("dripRuns", { startedAt: 1, aliveAt: Date.now() }));
    await moving(s.t.action(internal.dripProcessorActions.processDueEnrollments, {}));
    const jobs = await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.filter((job) => job.name.includes("processDueEnrollments")).map((job) => job.state.kind)).not.toContain("pending");
  });

  it("a row whose email was started and never settled says so, through the retries and after a crash", async () => {
    const s = await campaign();
    service("ok");
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    expect((await s.shown())[0].unsettled).toBe(false);
    await s.t.mutation(internal.dripProcessor.startDripSend, {
      enrollmentId: s.enrollmentId, step: 0, subject: "Email 1", body: "b", toEmail: "ana@example.test", runStartedAt: Date.now(),
    });
    expect((await s.shown())[0]).toMatchObject({ unsettled: true, emailNumber: 1 });
    await s.runAt("2026-12-09T14:00:00Z");
    expect((await s.shown())[0]).toMatchObject({ unsettled: false, emailNumber: 2, unconfirmed: [1] });
  });

  it("the run marker: kept while a run is alive, taken over when it died, so a crash never blocks the next morning", async () => {
    const s = await campaign();
    const mail = service("ok");
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    const claim = (startedAt: number, first: boolean) => s.t.mutation(internal.dripProcessor.claimRun, { startedAt, first });
    const one = Date.now();
    expect(await claim(one, true)).toBe(true);
    vi.setSystemTime(one + RUN_DEAD_MS - 60_000);
    expect(await claim(Date.now(), true)).toBe(false);
    // A page of the run keeps it alive...
    expect(await claim(one, false)).toBe(true);
    vi.setSystemTime(one + RUN_DEAD_MS + 60_000);
    expect(await claim(Date.now(), true)).toBe(false);
    // ...and with nothing more from it, the next run takes over; a page of the dead one then finds it is over.
    await s.runAt("2026-12-09T14:00:00Z");
    expect(mail.subjects()).toEqual(["Email 1"]);
    expect(await claim(one, false)).toBe(false);
    expect(await s.t.run((ctx) => ctx.db.query("dripRuns").collect())).toEqual([]);
  });

  it("a page that dies part-way: its stand-in does the people it did not get to, the same morning, and the run goes on", async () => {
    const s = await campaign();
    const others: Array<{ enrollmentId: Id<"dripEnrollments"> }> = [];
    for (let at = 0; at < DUE_PAGE_SIZE + 5; at++) others.push(await s.add(`P${at} Person`));
    const mail = service("dead", "ok");
    vi.setSystemTime(new Date("2026-12-08T14:00:00Z"));
    void s.t.action(internal.dripProcessorActions.processDueEnrollments, {});
    for (let at = 0; at < 20; at++) await tick();
    expect(mail.asked).toHaveLength(1);
    expect(mail.delivered).toEqual([]);
    await s.pass(0.5);
    expect(mail.delivered).toHaveLength(others.length);
    for (const other of others) expect(await s.person(other.enrollmentId)).toMatchObject({ currentStep: 1 });
    // The one it died on: the next morning, unconfirmed.
    expect(await s.person()).toMatchObject({ currentStep: 0 });
    await s.runAt("2026-12-09T14:00:00Z");
    expect(await s.person()).toMatchObject({ currentStep: 1, unconfirmedSteps: [0] });
    expect(mail.delivered).toHaveLength(others.length);
  });

  it("a page that runs out of time hands the rest to the next page before the action would be stopped", async () => {
    const s = await campaign();
    const others: Array<{ enrollmentId: Id<"dripEnrollments"> }> = [];
    for (let at = 0; at < 9; at++) others.push(await s.add(`P${at} Person`));
    // Each person's email goes on the third try, after two that hang: about a minute each.
    const mail = service(...Array.from({ length: 10 }, () => ["hangs", "hangs", "ok"] as const).flat());
    await s.runAt("2026-12-08T14:00:00Z", 2000);
    // Everyone was tried (three times each), and no page came near an action's 10 minutes.
    expect(mail.asked).toHaveLength(30);
    const pages = await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    const standIns = pages.filter((job) => job.name.includes("processDueEnrollments") && job.args[0].again);
    expect(standIns.length).toBeGreaterThanOrEqual(2);
    expect(standIns.every((job) => job.state.kind === "canceled")).toBe(true);
    expect(new Set(mail.asked.map((request) => request.key)).size).toBe(10);
    expect(mail.delivered).toHaveLength(10);
    for (const { enrollmentId } of others) expect(await s.person(enrollmentId)).toMatchObject({ currentStep: 1 });
  });

  it("the last gate: turned off, unsubscribed, deleted or at another address in the moment before, it does not go (P4)", async () => {
    const s = await campaign();
    service("ok");
    const start = () =>
      s.t.mutation(internal.dripProcessor.startDripSend, {
        enrollmentId: s.enrollmentId, step: 0, subject: "Email 1", body: "b", toEmail: "ana@example.test", runStartedAt: Date.now(),
      });
    const cases: Array<[() => Promise<unknown>, () => Promise<unknown>]> = [
      [() => s.t.run((ctx) => ctx.db.patch(s.campaignId, { isActive: false })), () => s.t.run((ctx) => ctx.db.patch(s.campaignId, { isActive: true }))],
      [() => s.t.run((ctx) => ctx.db.patch(s.contactId, { unsubscribed: true })), () => s.t.run((ctx) => ctx.db.patch(s.contactId, { unsubscribed: false }))],
      [() => s.t.run((ctx) => ctx.db.patch(s.contactId, { deletedAt: 1 })), () => s.t.run((ctx) => ctx.db.patch(s.contactId, { deletedAt: undefined }))],
      [
        () => s.t.run((ctx) => ctx.db.patch(s.contactId, { primaryEmail: "other@example.test" })),
        () => s.t.run((ctx) => ctx.db.patch(s.contactId, { primaryEmail: "Ana@Example.test" })),
      ],
    ];
    for (const [stop, undo] of cases) {
      await stop();
      expect(await start()).toEqual({ is: "not_now" });
      await undo();
    }
    expect(await s.rows()).toEqual([]);
    expect(await start()).toMatchObject({ is: "go" });
    expect((await s.rows()).map((row) => row.externalId)).toEqual([sendMark(s.enrollmentId, 0)]);
  });

  it("paused while their email was going: it is recorded, and letting them go on gives them the next email, not the same one again", async () => {
    const s = await campaign([0, 3]);
    const mail = service("ok");
    mail.on.request = async () => {
      mail.on.request = async () => {};
      await s.a.mutation(api.enrollments.pause, { id: s.enrollmentId });
    };
    await s.runAt("2026-12-08T14:00:00Z");
    expect((await s.rows()).map((row) => row.status)).toEqual(["sent"]);
    expect(await s.person()).toMatchObject({ status: "paused", currentStep: 1 });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    await s.a.mutation(api.enrollments.resume, { id: s.enrollmentId });
    await s.runAt("2026-12-15T14:00:00Z");
    expect(mail.subjects()).toEqual(["Email 1", "Email 2"]);
    expect(await s.person()).toMatchObject({ status: "completed", endedAs: "finished" });
  });
});

describe("the email service is down when the morning's emails go", () => {
  /** Ana and `more` others, in the order they are due. */
  async function morning(more: number) {
    const s = await campaign();
    const ids = [s.enrollmentId];
    for (let at = 0; at < more; at++) ids.push((await s.add(`P${at} Person`)).enrollmentId);
    const places = async () => (await Promise.all(ids.map((id) => s.person(id)))).map((one) => (one.retrying ? "retrying" : one.currentStep));
    const runs = () => s.t.run((ctx) => ctx.db.query("dripRuns").collect());
    return { ...s, ids, places, runs };
  }
  /** The people an email was handed over for, in order, and the hour (from 14:00 UTC that day) of each first try. */
  const firstTries = (mail: ReturnType<typeof service>, day: string) => {
    const seen = new Map<string, number>();
    for (const { key, at } of mail.asked) if (!seen.has(key)) seen.set(key, Math.floor((at - Date.parse(`${day}T14:00:00Z`)) / HOUR));
    return [...seen.values()];
  };

  it("three in a row with no answer: it stops, nobody else is touched, and an hour later everyone gets theirs once", async () => {
    const s = await morning(9);
    const before = await Promise.all(s.ids.slice(3).map((id) => s.person(id)));
    const mail = service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(firstTries(mail, "2026-12-08")).toEqual([0, 0, 0]);
    expect(await s.places()).toEqual(["retrying", "retrying", "retrying", 0, 0, 0, 0, 0, 0, 0]);
    // Exactly as they were: still due, no history row, nothing held against them.
    expect(await Promise.all(s.ids.slice(3).map((id) => s.person(id)))).toEqual(before);
    expect(await s.rows()).toHaveLength(3);

    mail.now("ok");
    await s.pass(0.5);
    expect(mail.delivered).toEqual([]);
    // The run is still the one going: another started meanwhile stops at once.
    expect(await s.runs()).toHaveLength(1);
    await moving(s.t.action(internal.dripProcessorActions.processDueEnrollments, {}));
    expect(mail.delivered).toEqual([]);

    await s.pass(1);
    expect(mail.subjects()).toEqual(Array(10).fill("Email 1"));
    expect(new Set(mail.delivered.map((email) => email.to)).size).toBe(10);
    expect(await s.places()).toEqual(Array(10).fill(1));
    // Dated from that morning all the same.
    for (const id of s.ids) expect((await s.person(id)).nextActionAt).toBe(Date.parse("2026-12-11T13:00:00Z"));
    expect((await s.rows()).map((row) => row.status)).toEqual(Array(10).fill("sent"));
    expect(await s.runs()).toEqual([]);
    expect(await s.alerts()).toEqual([]);
    await s.pass(8);
    expect(mail.delivered).toHaveLength(10);
  });

  it("down all morning: one more is tried each hour, nothing new after 18:00 UTC, one alert per workspace affected, and the rest go the next morning", async () => {
    const s = await morning(9);
    // Workspace B has someone due too. C's only person waits anyway (no mailing address), so nothing of C's was held.
    const other = async (org: "b" | "c", physicalAddress?: null) => {
      const orgId = await createTestOrg(s.t, { clerkOrgId: `org_${org}`, subdomain: org, ...(physicalAddress === null ? { physicalAddress } : {}) });
      const as = s.t.withIdentity(makeIdentity(`org_${org}`));
      const templateId = await as.mutation(api.templates.create, { name: "T", subject: `From ${org}`, body: "<p>x</p>" });
      const campaignId = await s.t.run((ctx) =>
        ctx.db.insert("dripCampaigns", { organizationId: orgId, name: "Other", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }] }),
      );
      for (const one of ["w", "x", "y", "z"]) {
        const contactId = await createTestContact(s.t, orgId, { primaryName: one, primaryEmail: `${one}@${org}.test` });
        await as.mutation(api.enrollments.enroll, { campaignId, contactId });
      }
      return orgId;
    };
    const mail = service("down");
    const orgB = await other("b");
    const orgC = await other("c", null);
    const held = async () =>
      (await s.t.run((ctx) => ctx.db.query("alerts").collect())).filter((alert) => alert.message === MORNING_HELD_ALERT).map((alert) => alert.organizationId);

    await s.runAt("2026-12-08T14:00:00Z");
    await s.pass(2.5);
    expect(await held()).toEqual([]);
    await s.pass(9);
    expect(firstTries(mail, "2026-12-08")).toEqual([0, 0, 0, 1, 2, 3]);
    expect(await s.places()).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0, 0]);
    expect((await held()).sort()).toEqual([s.orgA, orgB].sort());
    expect(await held()).not.toContain(orgC);
    expect(MORNING_HELD_ALERT).toBe("This morning's campaign emails were held: the email service did not answer. They go tomorrow morning.");
    expect(await s.runs()).toEqual([]);
    expect(mail.delivered).toEqual([]);

    // A second bad morning (A's last four and two of B's are tried): B, with two still due, is told again, though less
    // than 24 hours may have passed. A has nobody left to hold.
    await s.runAt("2026-12-09T14:00:00Z");
    await s.pass(5);
    expect((await held()).filter((id) => id === orgB)).toHaveLength(2);
    expect((await held()).filter((id) => id === s.orgA)).toHaveLength(1);

    // Working again: those never handed over get their email, once each, and those unconfirmed never get theirs again.
    mail.now("ok");
    await s.pass(8);
    const late = mail.delivered.length;
    await s.runAt("2026-12-10T14:00:00Z");
    expect(mail.delivered.slice(late).map((email) => email.subject)).toEqual(["From b", "From b"]);
    expect(await s.rows()).toHaveLength(14);
  });

  it("an answer in between starts the count again, whatever the answer, and people nothing was handed over for do not", async () => {
    const no = ["dropped", "dropped", "dropped"] as const;
    const s = await morning(7);
    // Two silent, one sent; two silent, one refused; two silent, and nobody left.
    const mail = service(...no, ...no, "ok", ...no, ...no, "refuses", ...no, ...no);
    await s.runAt("2026-12-08T14:00:00Z");
    expect(firstTries(mail, "2026-12-08")).toEqual(Array(8).fill(0));

    const waiting = await morning(4);
    await waiting.t.run(async (ctx) => {
      const third = (await ctx.db.get(waiting.ids[2]))!;
      await ctx.db.patch(third.contactId, { primaryEmail: undefined });
    });
    const second = service("dropped");
    await waiting.runAt("2026-12-08T14:00:00Z");
    expect(await waiting.places()).toEqual(["retrying", "retrying", 0, "retrying", 0]);
    expect(firstTries(second, "2026-12-08")).toEqual([0, 0, 0]);
  });

  it("the count goes on from one page to the next", async () => {
    const s = await morning(DUE_PAGE_SIZE + 4);
    // The first page ends with two silent people; the next page's first one is the third.
    const mail = service(...Array(DUE_PAGE_SIZE - 2).fill("ok"), "dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(mail.delivered).toHaveLength(DUE_PAGE_SIZE - 2);
    expect((await s.places()).slice(-7)).toEqual(["retrying", "retrying", "retrying", 0, 0, 0, 0]);
  });

  it("the rows of people held back say so through every hold, and tomorrow only once the run has given up", async () => {
    const s = await morning(9);
    const noAddress = await s.t.run(async (ctx) => (await ctx.db.get(s.ids[9]))!.contactId);
    await s.t.run((ctx) => ctx.db.patch(noAddress, { primaryEmail: undefined }));
    /** Who reads as held, as the screen decides it, by their place in the due order. */
    const heldNow = async () => {
      const rows = await s.shown();
      return s.ids.flatMap((id, at) => ((rows.find((row) => row._id === id)?.heldUntil ?? 0) > Date.now() ? [at] : []));
    };
    const mail = service("dropped");
    // While a normal run is going, nobody reads as held, even on a computer whose clock is behind.
    const during: Array<number | null> = [];
    mail.on.request = async () => {
      during.push(...(await s.shown()).map((row) => row.heldUntil));
    };
    await s.runAt("2026-12-08T14:00:00Z");
    mail.on.request = async () => {};
    expect(new Set(during)).toEqual(new Set([null]));
    // Not those being tried again (0 to 2), nor the one without an address (9).
    expect(await heldNow()).toEqual([3, 4, 5, 6, 7, 8]);
    for (const row of await s.shown()) if (row.heldUntil) expect(row.heldUntil - Date.now()).toBeLessThanOrEqual(HOUR);
    // Someone added during the hold is tomorrow's, not this run's; the campaign turned off holds nobody.
    const late = await s.add("Late Person");
    expect((await s.shown()).find((row) => row._id === late.enrollmentId)?.heldUntil).toBeNull();
    await s.a.mutation(api.enrollments.pause, { id: s.ids[8] });
    expect(await heldNow()).toEqual([3, 4, 5, 6, 7]);
    await s.pass(1);
    expect(await heldNow()).toEqual([4, 5, 6, 7]);
    await s.pass(1);
    expect(await heldNow()).toEqual([5, 6, 7]);
    // The last one: tried within the hour, then given up.
    await s.pass(1);
    expect(firstTries(mail, "2026-12-08")).toEqual([0, 0, 0, 1, 2, 3]);
    expect(await heldNow()).toEqual([]);
    expect(await s.alerts()).toContain(MORNING_HELD_ALERT);
  });

  it("a run that started late: held only until 18:00 UTC, and not at all past it", async () => {
    const s = await morning(5);
    const mail = service("dropped");
    await s.runAt("2026-12-08T16:30:00Z");
    expect(await s.alerts()).toEqual([]);
    await s.pass(1.5);
    expect(firstTries(mail, "2026-12-08")).toEqual([2, 2, 2, 3]);
    expect(await s.alerts()).toEqual([MORNING_HELD_ALERT]);

    const late = await morning(5);
    service("dropped");
    await late.runAt("2026-12-08T18:30:00Z");
    expect(await late.alerts()).toEqual([MORNING_HELD_ALERT]);
    expect(await late.runs()).toEqual([]);
    expect(await late.places()).toEqual(["retrying", "retrying", "retrying", 0, 0, 0]);
  });

  it("the last person due is the third: nobody is left to hold, so the run just ends", async () => {
    const s = await morning(2);
    service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(await s.runs()).toEqual([]);
    expect(await s.alerts()).toEqual([]);
  });

  it("a held run that never comes back does not block the next morning", async () => {
    const s = await morning(4);
    const mail = service("dropped");
    await s.runAt("2026-12-08T14:00:00Z");
    expect(await s.runs()).toHaveLength(1);
    mail.now("ok");
    await s.runAt("2026-12-09T14:00:00Z");
    expect(await s.places()).toEqual([1, 1, 1, 1, 1]);
    expect(mail.delivered.map((email) => email.to).sort()).toEqual(["p2@example.test", "p3@example.test"]);
  });
});
