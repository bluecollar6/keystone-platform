import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg } from "./helpers.test";

beforeEach(() => void vi.stubEnv("STRIPE_SECRET_KEY", ""));
afterEach(() => void vi.unstubAllEnvs());

const ENDED = Date.now() - 1000;
type T = ReturnType<typeof createTestConvex>;
const workspace = async (t: T, name: string, fields: Partial<Doc<"organizations">>) => {
  const id = await createTestOrg(t, { clerkOrgId: `org_${name}`, subdomain: name, ownerId: `user_${name}` });
  await t.run((ctx) => ctx.db.patch(id, fields));
  return id;
};
const statusOf = (t: T, id: Id<"organizations">) => t.run(async (ctx) => (await ctx.db.get(id))!.status);

describe("the end of a trial", () => {
  it("changes nothing while nobody can pay: the weekly report, the listing alerts and the digest keep going", async () => {
    const t = createTestConvex();
    const id = await workspace(t, "a", { status: "trialing", trialEndsAt: ENDED });
    for (let i = 0; i < 10; i++) await createTestContact(t, id, { primaryName: `Person ${i}` });
    // As the daily job runs it.
    await t.action(internal.trialManager.checkExpiredTrials, {});
    expect(await statusOf(t, id)).toBe("trialing");
    expect((await t.query(internal.weeklyReport.eligibleOrgsPage, { cursor: null })).orgs.map((org) => org._id)).toEqual([id]);
    expect((await t.query(internal.alertEngine.getActiveOrganizations, {})).map((org) => org._id)).toEqual([id]);
  });

  it("is past due once billing is set up, as before: not one still running, and not one that subscribed", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "test");
    const t = createTestConvex();
    const ended = await workspace(t, "ended", { status: "trialing", trialEndsAt: ENDED });
    const running = await workspace(t, "running", { status: "trialing", trialEndsAt: Date.now() + 1e8 });
    const subscribed = await workspace(t, "subscribed", { status: "trialing", trialEndsAt: ENDED, stripeSubscriptionId: "sub_1" });
    await t.action(internal.trialManager.checkExpiredTrials, {});
    expect([await statusOf(t, ended), await statusOf(t, running), await statusOf(t, subscribed)]).toEqual(["past_due", "trialing", "trialing"]);
  });
});

describe("putting ended trials back", () => {
  it("puts back only those a trial's end marked: never one with a Stripe customer or subscription, and nothing the second time", async () => {
    const t = createTestConvex();
    const only = await workspace(t, "only", { status: "past_due", trialEndsAt: ENDED });
    const others: Array<[string, Partial<Doc<"organizations">>]> = [
      ["customer", { status: "past_due", trialEndsAt: ENDED, stripeCustomerId: "cus_1" }],
      ["subscription", { status: "past_due", trialEndsAt: ENDED, stripeSubscriptionId: "sub_1" }],
      ["demo", { status: "past_due", trialEndsAt: ENDED, stripeCustomerId: "bypass_cus_1", stripeSubscriptionId: "bypass_sub_1" }],
      ["notrial", { status: "past_due", trialEndsAt: undefined }],
      ["canceled", { status: "canceled", trialEndsAt: ENDED }],
      ["active", { status: "active", trialEndsAt: ENDED }],
    ];
    const ids: Id<"organizations">[] = [];
    for (const [name, fields] of others) ids.push(await workspace(t, name, fields));
    const rows = () => t.run((ctx) => Promise.all(ids.map((id) => ctx.db.get(id))));
    const before = await rows();
    const run = (dryRun = false) => t.mutation(internal.trialManager.restoreEndedTrials, { dryRun });
    expect(await run(true)).toMatchObject({ found: 1, putBack: 0, isDone: true });
    expect(await statusOf(t, only)).toBe("past_due");
    expect(await run()).toMatchObject({ found: 1, putBack: 1, isDone: true });
    expect(await statusOf(t, only)).toBe("trialing");
    expect(await run()).toMatchObject({ found: 0, putBack: 0 });
    expect(await rows()).toEqual(before);
  });

  it("looks through one page a run and carries on from where it stopped", async () => {
    const t = createTestConvex();
    const ids: Id<"organizations">[] = [];
    for (let i = 0; i < 101; i++) ids.push(await workspace(t, `w${i}`, { status: "past_due", trialEndsAt: ENDED }));
    const first = await t.mutation(internal.trialManager.restoreEndedTrials, {});
    expect(first).toMatchObject({ putBack: 100, isDone: false });
    expect(await statusOf(t, ids[100])).toBe("past_due");
    const second = await t.mutation(internal.trialManager.restoreEndedTrials, { cursor: first.continueCursor });
    expect(second).toMatchObject({ putBack: 1, isDone: true });
    expect(await statusOf(t, ids[100])).toBe("trialing");
  });

  it("is refused once billing is set up", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "test");
    const t = createTestConvex();
    const id = await workspace(t, "a", { status: "past_due", trialEndsAt: ENDED });
    await expect(t.mutation(internal.trialManager.restoreEndedTrials, {})).rejects.toThrow("Billing is set up here");
    expect(await statusOf(t, id)).toBe("past_due");
  });
});
