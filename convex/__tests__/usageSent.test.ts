import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

beforeEach(() => void vi.stubEnv("STRIPE_SECRET_KEY", ""));
afterEach(() => void vi.unstubAllEnvs());

const DAY = 86_400_000;
async function setup(fields: Partial<Doc<"organizations">> = {}) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run((ctx) => ctx.db.patch(orgA, fields));
  const now = new Date();
  const month = (back: number) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1) + now.getTimezoneOffset() * 60_000;
  const sent = (organizationId: typeof orgA, back: number, emailsSent: number, smsSent: number) =>
    t.run((ctx) => ctx.db.insert("usageLedger", { organizationId, billingPeriodStart: month(back), billingPeriodEnd: month(back - 1) - 1, emailsSent, smsSent, emailsLimit: 5000, smsLimit: 500 }));
  return { t, orgA, orgB, sent, ask: (org = "org_a", user?: string) => t.withIdentity(makeIdentity(org, user)).query(api.usage.getSent, { now: Date.now() }) };
}

describe("what has been sent this month", () => {
  it("counts this month and this workspace only, and hands over no limit", async () => {
    const { orgA, orgB, sent, ask } = await setup();
    expect(await ask()).toMatchObject({ emailsSent: 0, smsSent: 0, billingSetUp: false });
    await sent(orgA, 1, 900, 90);
    await sent(orgA, 0, 12, 3);
    await sent(orgB, 0, 700, 70);
    const mine = await ask();
    expect(mine).toMatchObject({ emailsSent: 12, smsSent: 3 });
    expect(Object.keys(mine).sort()).toEqual(["billingSetUp", "emailsSent", "neverPaid", "since", "smsSent", "trialEndsAt"]);
    expect(await ask("org_b", "user_b")).toMatchObject({ emailsSent: 700, smsSent: 70 });
  });

  it("someone who may only look sees it; someone signed out does not", async () => {
    const { t, orgA, sent, ask } = await setup();
    await sent(orgA, 0, 12, 3);
    await t.run((ctx) => ctx.db.insert("users", { clerkUserId: "user_looks", organizationId: orgA, role: "assistant", name: "Looks", email: "looks@example.com", createdAt: 1 }));
    expect(await ask("org_a", "user_looks")).toMatchObject({ emailsSent: 12, smsSent: 3 });
    await expect(t.query(api.usage.getSent, { now: Date.now() })).rejects.toThrow("Not authenticated");
  });

  it("a time that is not one is refused, never answered with a month that is not one", async () => {
    const { t } = await setup();
    const me = t.withIdentity(makeIdentity("org_a"));
    for (const now of [Number.NaN, Infinity, -Infinity, 1e20]) await expect(me.query(api.usage.getSent, { now })).rejects.toThrow("That is not a time.");
  });

  it("says billing is set up only when the server has a key", async () => {
    const { ask } = await setup();
    vi.stubEnv("STRIPE_SECRET_KEY", "test");
    expect((await ask()).billingSetUp).toBe(true);
  });
});

describe("the trial, for the page to word by its own clock", () => {
  const ENDED = Date.now() - DAY;
  it.each<[string, Partial<Doc<"organizations">>, { neverPaid: boolean; trialEndsAt: number | null }]>([
    ["on trial", { status: "trialing", trialEndsAt: ENDED }, { neverPaid: true, trialEndsAt: ENDED }],
    ["past due after a trial: no payment failed", { status: "past_due", trialEndsAt: ENDED }, { neverPaid: true, trialEndsAt: ENDED }],
    ["past due after a payment that did fail", { status: "past_due", trialEndsAt: ENDED, stripeCustomerId: "cus_1" }, { neverPaid: false, trialEndsAt: ENDED }],
    ["now paying", { status: "active", trialEndsAt: ENDED, stripeCustomerId: "cus_1" }, { neverPaid: false, trialEndsAt: null }],
    ["no date kept", { status: "trialing", trialEndsAt: undefined }, { neverPaid: true, trialEndsAt: null }],
  ])("%s", async (_, fields, expected) => {
    const { ask } = await setup(fields);
    expect(await ask()).toMatchObject(expected);
  });
});
