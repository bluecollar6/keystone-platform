import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import { EMAIL_NOT_SET_UP_ALERT } from "../dripProcessor";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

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

describe("campaign notices say campaign, as the screens do", () => {
  it("a follow-up email refused three times, an email that waits for the email service: no 'drip'", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_c", subdomain: "c" });
    const contactId = await createTestContact(t, org, { primaryName: "Cy Reyes" });
    const enrollmentId = await t.run(async (ctx) => {
      const templateId = await ctx.db.insert("emailTemplates", { organizationId: org, name: "Welcome", subject: "Hi", body: "<p>Hi</p>", category: "general", createdAt: 1 });
      const campaignId = await ctx.db.insert("dripCampaigns", {
        organizationId: org, name: "New buyers", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }],
      });
      return ctx.db.insert("dripEnrollments", { organizationId: org, campaignId, contactId, status: "active", currentStep: 0, failedSends: 2, enrolledAt: 1 });
    });
    await t.mutation(internal.dripProcessor.recordFailedSend, { enrollmentId, step: 0, kind: "refused" });
    const messages = await t.run(async (ctx) => (await ctx.db.query("alerts").collect()).map((a) => a.message));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^The follow-up email to Cy Reyes could not be sent after 3 tries because .*, so "New buyers" has stopped for them\./);
    expect(EMAIL_NOT_SET_UP_ALERT).toMatch(/^Follow-up emails are waiting because /);
    for (const message of [...messages, EMAIL_NOT_SET_UP_ALERT]) expect(message).not.toMatch(/drip/i);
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

  it("marking one as read that is gone, or is another workspace's, returns quietly and changes nothing", async () => {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const owner = t.withIdentity(makeIdentity("org_a"));
    const stranger = t.withIdentity(makeIdentity("org_b", "user_b"));
    const id = await t.run((ctx) => ctx.db.insert("alerts", { organizationId: orgA, type: "system", message: "m", isRead: false, createdAt: 1 }));
    const gone = await t.run(async (ctx) => {
      const other = await ctx.db.insert("alerts", { organizationId: orgA, type: "system", message: "x", isRead: false, createdAt: 2 });
      await ctx.db.delete(other);
      return other;
    });
    expect(await owner.mutation(api.alerts.markAsRead, { id: gone })).toEqual(await stranger.mutation(api.alerts.markAsRead, { id }));
    expect((await t.run((ctx) => ctx.db.get(id)))!.isRead).toBe(false);
    await owner.mutation(api.alerts.markAsRead, { id });
    expect((await t.run((ctx) => ctx.db.get(id)))!.isRead).toBe(true);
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
