import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg } from "./helpers.test";

/**
 * The daily end-of-trial job reads only workspaces on a trial that has ended, through an index, 100 at a time: the
 * next page is scheduled, never read in the same go. What it changes is as before.
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("STRIPE_SECRET_KEY", "test");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type T = ReturnType<typeof createTestConvex>;
const ENDED = Date.now() - 60_000;
const workspace = async (t: T, name: string, fields: Partial<Doc<"organizations">>) => {
  const id = await createTestOrg(t, { clerkOrgId: `org_${name}`, subdomain: name, ownerId: `user_${name}` });
  await t.run((ctx) => ctx.db.patch(id, fields));
  return id;
};
const many = (t: T, n: number, fields: Partial<Doc<"organizations">>) =>
  t.run(async (ctx) => {
    const ids: Id<"organizations">[] = [];
    for (let i = 0; i < n; i++) {
      ids.push(
        await ctx.db.insert("organizations", {
          clerkOrgId: `org_many_${i}`, name: `Many ${i}`, ownerId: `user_many_${i}`, subdomain: `many-${i}`,
          tier: "solo", createdAt: 1, status: "trialing", ...fields,
        }),
      );
    }
    return ids;
  });
const statuses = (t: T, ids: Id<"organizations">[]) => t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.status)));
const finish = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

describe("the end of a trial, read in bounded pages", () => {
  it("only an ended trial changes; a running one, one with no end date, one that subscribed and other statuses are left alone", async () => {
    const t = createTestConvex();
    const ended = await workspace(t, "ended", { status: "trialing", trialEndsAt: ENDED });
    const running = await workspace(t, "running", { status: "trialing", trialEndsAt: Date.now() + 1e8 });
    const noDate = await workspace(t, "nodate", { status: "trialing" });
    const subscribed = await workspace(t, "subscribed", { status: "trialing", trialEndsAt: ENDED, stripeSubscriptionId: "sub_1" });
    const active = await workspace(t, "active", { status: "active", trialEndsAt: ENDED });
    const canceled = await workspace(t, "canceled", { status: "canceled", trialEndsAt: ENDED });
    await t.action(internal.trialManager.checkExpiredTrials, {});
    await finish(t);
    expect(await statuses(t, [ended, running, noDate, subscribed, active, canceled])).toEqual([
      "past_due", "trialing", "trialing", "trialing", "active", "canceled",
    ]);
  });

  it("changes nothing while billing is not set up", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const t = createTestConvex();
    const ids = await many(t, 3, { trialEndsAt: ENDED });
    await t.mutation(internal.trialManager.expireTrials, {});
    await finish(t);
    expect(await statuses(t, ids)).toEqual(["trialing", "trialing", "trialing"]);
  });

  it("reaches every ended trial past the first 100, a page at a time, and reads only 100 in one go", async () => {
    const t = createTestConvex();
    const ids = await many(t, 250, { trialEndsAt: ENDED });
    await t.mutation(internal.trialManager.expireTrials, {});
    // The first go changed one page only; the rest is scheduled.
    expect((await statuses(t, ids)).filter((s) => s === "past_due")).toHaveLength(100);
    await finish(t);
    expect(new Set(await statuses(t, ids))).toEqual(new Set(["past_due"]));
  });

  it("a trial that ended exactly at the run's moment waits for the next run", async () => {
    const t = createTestConvex();
    const at = Date.now() - 5_000;
    const [exact] = await many(t, 1, { trialEndsAt: at });
    const [before] = await many(t, 1, { trialEndsAt: at - 1, clerkOrgId: "org_before", subdomain: "before" });
    await t.mutation(internal.trialManager.expireTrials, { before: at });
    await finish(t);
    expect(await statuses(t, [exact, before])).toEqual(["trialing", "past_due"]);
    // The next daily run takes it.
    await t.mutation(internal.trialManager.expireTrials, {});
    await finish(t);
    expect(await statuses(t, [exact])).toEqual(["past_due"]);
  });

  it("a second run started while pages are still scheduled does no harm: each ended trial changes once, nothing else", async () => {
    const t = createTestConvex();
    const ids = await many(t, 230, { trialEndsAt: ENDED });
    const running = await workspace(t, "running", { status: "trialing", trialEndsAt: Date.now() + 1e8 });
    const subscribed = await workspace(t, "subscribed", { status: "trialing", trialEndsAt: ENDED, stripeSubscriptionId: "sub_1" });
    await t.mutation(internal.trialManager.expireTrials, {});
    await t.mutation(internal.trialManager.expireTrials, {});
    await finish(t);
    expect(new Set(await statuses(t, ids))).toEqual(new Set(["past_due"]));
    expect(await statuses(t, [running, subscribed])).toEqual(["trialing", "trialing"]);
    // And once more, after all of it: nothing left to do, nothing changes.
    await t.mutation(internal.trialManager.expireTrials, {});
    await finish(t);
    expect(await statuses(t, [running, subscribed])).toEqual(["trialing", "trialing"]);
  });
});
