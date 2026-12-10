import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("stripe", () => ({ default: class { billingPortal = { sessions: { create: async () => ({ url: "https://billing.example.test" }) } }; checkout = { sessions: { create: mocks.create } }; } }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("uses server-approved prices and carries the selected tier into both Stripe metadata envelopes", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  vi.stubEnv("STRIPE_PRICE_TEAM_ANNUAL", "price_team");
  vi.stubEnv("STRIPE_PRICE_TEAM_SEAT_ANNUAL", "price_seat");
  mocks.create.mockResolvedValue({ url: "https://checkout.stripe.test/session" });
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "checkout" });
  const user = t.withIdentity(makeIdentity("checkout"));
  await user.action(api.stripeActions.createCheckoutSession, { tier: "team", isAnnual: true, seatCount: 3 });
  const payload = mocks.create.mock.calls[0][0];
  expect(payload.metadata.tier).toBe("team");
  expect(payload.subscription_data.metadata.tier).toBe("team");
  expect(payload.line_items).toEqual([{ price: "price_team", quantity: 1 }, { price: "price_seat", quantity: 2 }]);
});

it("directs an existing subscriber to the billing portal", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "subscribed" });
  await t.run(ctx => ctx.db.patch(org, { status: "active", stripeCustomerId: "cus_test", stripeSubscriptionId: "sub_test" }));
  const result = await t.withIdentity(makeIdentity("subscribed")).action(api.stripeActions.createCheckoutSession, { tier: "team" });
  expect(result.url).toBe("https://billing.example.test");
  expect(mocks.create).not.toHaveBeenCalled();
});

it.each([
  ["still running", 86_400_000, 14],
  ["that ran out", -86_400_000, undefined],
])("a trial %s: checkout gives a free trial only to the first", async (_, fromNow, days) => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  vi.stubEnv("STRIPE_PRICE_SOLO_MONTHLY", "price_solo");
  mocks.create.mockResolvedValue({ url: "https://checkout.stripe.test/session" });
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "trial" });
  await t.run((ctx) => ctx.db.patch(org, { status: "trialing", trialEndsAt: Date.now() + fromNow, stripeCustomerId: undefined }));
  await t.withIdentity(makeIdentity("trial")).action(api.stripeActions.createCheckoutSession, { tier: "solo" });
  expect(mocks.create.mock.calls[0][0].subscription_data.trial_period_days).toBe(days);
});

it.each(["createCheckoutSession", "createPortalSession", "ensureStripeCustomer"] as const)(
  "with no payment account on the server, %s refuses in plain words and changes nothing", async (name) => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "none" });
    const row = () => t.run((ctx) => ctx.db.get(org));
    const before = await row();
    const user = t.withIdentity(makeIdentity("none"));
    const call = name === "createCheckoutSession" ? user.action(api.stripeActions[name], { tier: "solo" }) : user.action(api.stripeActions[name], {});
    const problem = await call.then(() => "", (error: Error) => error.message);
    expect(problem).toContain("You are not being charged");
    expect(problem).not.toMatch(/STRIPE|\$/);
    expect(await row()).toEqual(before);
    expect(mocks.create).not.toHaveBeenCalled();
  },
);
