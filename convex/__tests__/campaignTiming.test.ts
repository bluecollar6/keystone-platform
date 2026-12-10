import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { morningOf, sendAtOrAfter, waitWords } from "../lib/campaignText";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// The product's own web address, set up: while it is the stand-in, no marketing email goes.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

/**
 * H10a M1: when each email goes, on fake dates through the real daily send (the cron runs at 14:00 UTC, 9 or 10 in the
 * morning Eastern), checked against what the screen says.
 */
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function campaignWith(delays: number[], addedAt: string) {
  // setTimeout too: turning a campaign on or off updates its people in scheduled batches, run to the end below.
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(addedAt));
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  let n = 0;
  const fetch = vi.fn(async () => new Response(JSON.stringify({ id: `re_${++n}` }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);

  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const contactId = await createTestContact(t, orgA, { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" });
  // Inserted as stored (old data may have a wait of 0 before a later email; the form no longer allows it).
  const campaignId = await t.run(async (ctx) => {
    const templateId: Id<"emailTemplates"> = await ctx.db.insert("emailTemplates", {
      organizationId: orgA, name: "Welcome", subject: "Hi", body: "<p>Hello</p>", createdAt: 1,
    });
    return await ctx.db.insert("dripCampaigns", {
      organizationId: orgA, name: "Drip", isActive: true, createdAt: 1,
      steps: delays.map((delayDays) => ({ delayDays, templateId, channel: "email" as const })),
    });
  });
  const enrollmentId = await a.mutation(api.enrollments.enroll, { campaignId, contactId });
  /** The daily send at this moment: how many emails had gone by its end. */
  const runAt = async (when: string) => {
    vi.setSystemTime(new Date(when));
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    return fetch.mock.calls.length;
  };
  const record = () => t.run((ctx) => ctx.db.get(enrollmentId));
  /** The campaign turned on or off at this moment. */
  const turn = async (on: boolean, when: string) => {
    vi.setSystemTime(new Date(when));
    await a.mutation(api.campaigns.toggleActive, { id: campaignId, on });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  };
  const pause = () => a.mutation(api.enrollments.pause, { id: enrollmentId });
  const goOn = async (when: string) => {
    vi.setSystemTime(new Date(when));
    await a.mutation(api.enrollments.resume, { id: enrollmentId });
  };
  return { runAt, record, turn, pause, goOn };
}

describe("a run that starts late or a moment early: the next email is dated from that morning, not from the run", () => {
  it("hours late: the next morning's email is not a day late for it, and never two in one morning (P1)", async () => {
    const { runAt } = await campaignWith([0, 1, 1, 1], "2026-12-07T15:00:00Z");
    expect(await runAt("2026-12-08T16:30:00Z")).toBe(1); // two and a half hours late
    expect(await runAt("2026-12-09T14:00:00Z")).toBe(2);
    expect(await runAt("2026-12-10T13:59:59Z")).toBe(3); // a moment early
    expect(await runAt("2026-12-11T14:00:05Z")).toBe(4);
  });

  it("so late that it is nearly the next morning: it counts as that one, so email 2 is the morning after (P1b)", async () => {
    const { runAt } = await campaignWith([0, 1], "2026-12-07T15:00:00Z");
    expect(await runAt("2026-12-09T13:10:00Z")).toBe(1);
    expect(await runAt("2026-12-09T14:00:00Z")).toBe(1);
    expect(await runAt("2026-12-10T14:00:00Z")).toBe(2);
  });

  it("the morning a run belongs to, and the first send at or after a moment", () => {
    const of = (when: string) => new Date(morningOf(Date.parse(when))).toISOString().slice(0, 16);
    expect(["2026-12-08T13:59:00Z", "2026-12-08T14:00:00Z", "2026-12-09T01:59:00Z", "2026-12-09T02:01:00Z"].map(of)).toEqual([
      "2026-12-08T14:00", "2026-12-08T14:00", "2026-12-08T14:00", "2026-12-09T14:00",
    ]);
    const next = (when: string) => new Date(sendAtOrAfter(Date.parse(when))).toISOString().slice(0, 16);
    expect(["2026-12-31T14:00:00Z", "2026-12-31T14:00:01Z"].map(next)).toEqual(["2026-12-31T14:00", "2027-01-01T14:00"]);
  });
});

describe("off then on: each person carries on with the wait they had left", () => {
  it("time while off does not count, and the wait does not start again", async () => {
    const { runAt, turn, record } = await campaignWith([0, 3], "2026-12-07T13:00:00Z"); // Monday
    expect(await runAt("2026-12-07T14:00:00Z")).toBe(1); // email 2 would go Thursday the 10th
    await turn(false, "2026-12-08T15:00:00Z"); // Tuesday: two sends still to wait for
    expect((await record())?.nextActionAt).toBeUndefined();
    expect(await runAt("2026-12-10T14:00:00Z")).toBe(1);
    expect(await runAt("2026-12-11T14:00:00Z")).toBe(1);
    await turn(true, "2026-12-14T15:00:00Z"); // the next Monday
    expect((await record())?.waitLeftMs).toBeUndefined();
    expect(await runAt("2026-12-15T14:00:00Z")).toBe(1); // not at once
    expect(await runAt("2026-12-16T14:00:00Z")).toBe(2); // two sends on, where a full restart would be Friday
  });

  it("off and on twice: only what is still left each time", async () => {
    const { runAt, turn } = await campaignWith([0, 3], "2026-12-07T13:00:00Z");
    expect(await runAt("2026-12-07T14:00:00Z")).toBe(1);
    await turn(false, "2026-12-08T15:00:00Z"); // 46 hours left
    await turn(true, "2026-12-14T15:00:00Z");
    await turn(false, "2026-12-15T13:00:00Z"); // 24 hours left
    await turn(true, "2026-12-18T15:00:00Z"); // Friday
    expect(await runAt("2026-12-19T14:00:00Z")).toBe(1); // an hour short
    expect(await runAt("2026-12-20T14:00:00Z")).toBe(2);
  });

  it("someone whose email was already due gets it at the first send after it is back on", async () => {
    const { runAt, turn } = await campaignWith([0], "2026-12-07T13:00:00Z");
    await turn(false, "2026-12-07T13:30:00Z");
    expect(await runAt("2026-12-07T14:00:00Z")).toBe(0);
    await turn(true, "2026-12-09T15:00:00Z");
    expect(await runAt("2026-12-10T14:00:00Z")).toBe(1);
  });

  it("paused, then let go on while the campaign is off: the wait they had left is still kept", async () => {
    const { runAt, turn, pause, goOn } = await campaignWith([3], "2026-12-07T13:00:00Z"); // due Thursday 13:00
    await pause();
    await turn(false, "2026-12-08T10:00:00Z");
    await goOn("2026-12-08T13:00:00Z"); // two days left
    await turn(true, "2026-12-14T13:00:00Z"); // Monday: due Wednesday 13:00
    expect(await runAt("2026-12-15T14:00:00Z")).toBe(0);
    expect(await runAt("2026-12-16T14:00:00Z")).toBe(1);
  });
});

describe("H10a M1: each email goes at the morning send the screen names", () => {
  it("[0, 1]: the first at the first send after they are added (the same morning, added before it), the second the next morning", async () => {
    expect(waitWords(0, true)).toBe("At the first morning's send after they are added");
    expect(waitWords(1, false)).toBe("1 day after the email before it, in the morning");
    const { runAt, record } = await campaignWith([0, 1], "2026-12-07T13:00:00Z"); // Monday 8am Eastern
    expect(await runAt("2026-12-07T14:00:00.500Z")).toBe(1);
    // The next day's run starts a moment earlier in the minute than the last one: still picked up.
    expect(await runAt("2026-12-08T14:00:00.100Z")).toBe(2);
    expect(await record()).toMatchObject({ status: "completed" });
  });

  it("[0]: added after the morning's send, it goes the next morning", async () => {
    const { runAt } = await campaignWith([0], "2026-12-07T15:00:00Z"); // Monday 10am Eastern, after the send
    expect(await runAt("2026-12-08T14:00:00Z")).toBe(1);
  });

  it("[3]: at the first morning's send 3 or more days after they are added", async () => {
    expect(waitWords(3, true)).toBe("At the first morning's send 3 or more days after they are added");
    const after = await campaignWith([3], "2026-12-07T15:00:00Z"); // after Monday's send
    expect(await after.runAt("2026-12-08T14:00:00Z")).toBe(0);
    expect(await after.runAt("2026-12-10T14:00:00Z")).toBe(0); // Thursday: 3 days are not up until 15:00
    expect(await after.runAt("2026-12-11T14:00:00Z")).toBe(1); // Friday
    const before = await campaignWith([3], "2026-12-07T13:00:00Z"); // before Monday's send
    expect(await before.runAt("2026-12-09T14:00:00Z")).toBe(0);
    expect(await before.runAt("2026-12-10T14:00:00Z")).toBe(1); // Thursday
  });

  it("[0, 3]: a later email goes exactly 3 mornings after the one before", async () => {
    expect(waitWords(3, false)).toBe("3 days after the email before it, in the morning");
    const { runAt } = await campaignWith([0, 3], "2026-12-07T13:00:00Z");
    expect(await runAt("2026-12-07T14:00:00Z")).toBe(1);
    expect(await runAt("2026-12-08T14:00:00Z")).toBe(1);
    expect(await runAt("2026-12-09T14:00:00Z")).toBe(1);
    expect(await runAt("2026-12-10T14:00:00Z")).toBe(2);
  });

  it("old data with 0 days before a later email: sent the next morning, never two in one morning", async () => {
    expect(waitWords(0, false)).toBe("1 day after the email before it, in the morning (a wait of 0 days is sent as 1)");
    const { runAt } = await campaignWith([0, 0], "2026-12-07T13:00:00Z");
    expect(await runAt("2026-12-07T14:00:00Z")).toBe(1);
    expect(await runAt("2026-12-08T14:00:00Z")).toBe(2);
  });

  it("across the clock changes (Eastern time): one email each morning, none missed or doubled", async () => {
    // Clocks go forward on Sunday 8 March 2026.
    const spring = await campaignWith([0, 1, 1], "2026-03-07T13:00:00Z");
    expect(await spring.runAt("2026-03-07T14:00:00Z")).toBe(1);
    expect(await spring.runAt("2026-03-08T14:00:00Z")).toBe(2);
    expect(await spring.runAt("2026-03-09T14:00:00Z")).toBe(3);
    // Clocks go back on Sunday 1 November 2026.
    const autumn = await campaignWith([0, 1, 1], "2026-10-31T13:00:00Z");
    expect(await autumn.runAt("2026-10-31T14:00:00Z")).toBe(1);
    expect(await autumn.runAt("2026-11-01T14:00:00Z")).toBe(2);
    expect(await autumn.runAt("2026-11-02T14:00:00Z")).toBe(3);
  });
});
