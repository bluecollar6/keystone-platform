import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * A failed payment's notice says only what is true for everyone who reads it, and removing a notification that is
 * already gone, or one that is not this workspace's, does nothing and says nothing.
 */

describe("the failed payment notice", () => {
  it("names what happened and who can fix it, and promises no interruption", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_pay", status: "active" });
    await t.run((ctx) => ctx.db.patch(org, { stripeCustomerId: "cus_pay" }));
    await t.mutation(internal.stripe.handlePaymentFailed, { stripeCustomerId: "cus_pay" });
    const messages = await t.run(async (ctx) =>
      (await ctx.db.query("alerts").withIndex("by_organizationId", (q) => q.eq("organizationId", org)).take(5)).map((a) => a.message),
    );
    expect(messages).toEqual([
      "Payment failed: Stripe could not take the last payment. The workspace's owner can update the card under Settings, Billing.",
    ]);
  });
});

describe("removing a notification", () => {
  it("one already removed (in another tab) returns quietly", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    const owner = t.withIdentity(makeIdentity("org_a"));
    const id = await t.run((ctx) => ctx.db.insert("alerts", { organizationId: org, type: "system", message: "m", isRead: false, createdAt: 1 }));
    await owner.mutation(api.alerts.dismiss, { id });
    // A throw here fails the test.
    await owner.mutation(api.alerts.dismiss, { id });
  });

  it("another workspace's returns the same way and is left exactly as it was", async () => {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const stranger = t.withIdentity(makeIdentity("org_b", "user_b"));
    const id = await t.run((ctx) => ctx.db.insert("alerts", { organizationId: orgA, type: "system", message: "m", isRead: false, createdAt: 1 }));
    const before = await t.run((ctx) => ctx.db.get(id));
    const gone = await t.run(async (ctx) => {
      const other = await ctx.db.insert("alerts", { organizationId: orgA, type: "system", message: "x", isRead: false, createdAt: 2 });
      await ctx.db.delete(other);
      return other;
    });
    // The same answer for an id that is elsewhere and an id that is nowhere: nothing tells them apart.
    const elsewhere = await stranger.mutation(api.alerts.dismiss, { id });
    const nowhere = await stranger.mutation(api.alerts.dismiss, { id: gone });
    expect(elsewhere).toEqual(nowhere);
    expect(await t.run((ctx) => ctx.db.get(id))).toEqual(before);
  });
});
