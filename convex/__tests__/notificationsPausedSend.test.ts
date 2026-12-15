import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg } from "./helpers.test";

/**
 * Walk 22: the notice for a follow-up email refused three times sends the agent where it can be put right (the
 * campaign, where Resume is) as well as to the contact, in the campaign screen's own words. Only the words and the
 * place change: counting, pausing and what is sent stay as they were.
 */

async function setup(failedSends?: number) {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_c", subdomain: "c" });
  const contactId = await createTestContact(t, org, { primaryName: "Cy Reyes" });
  const enrollmentId = await t.run(async (ctx) => {
    const templateId = await ctx.db.insert("emailTemplates", { organizationId: org, name: "Welcome", subject: "Hi", body: "<p>Hi</p>", category: "general", createdAt: 1 });
    const campaignId = await ctx.db.insert("dripCampaigns", {
      organizationId: org, name: "New buyers", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }],
    });
    return ctx.db.insert("dripEnrollments", { organizationId: org, campaignId, contactId, status: "active", currentStep: 0, failedSends, enrolledAt: 1 });
  });
  const alerts = () => t.run((ctx) => ctx.db.query("alerts").collect());
  const enrollment = () => t.run((ctx) => ctx.db.get(enrollmentId));
  return { t, contactId, enrollmentId, alerts, enrollment };
}
const refused = (t: ReturnType<typeof createTestConvex>, enrollmentId: Id<"dripEnrollments">) =>
  t.mutation(internal.dripProcessor.recordFailedSend, { enrollmentId, step: 0, kind: "refused" });

describe("refused three times", () => {
  it("says they are paused in the campaign and where to resume them, and opens both the contact and Campaigns", async () => {
    const { t, contactId, enrollmentId, alerts } = await setup(2);
    await refused(t, enrollmentId);
    const [notice, ...rest] = await alerts();
    expect(rest).toEqual([]);
    expect(notice.message).toBe(
      'The follow-up email to Cy Reyes could not be sent after 3 tries because the email service refused it, so they are paused in "New buyers". Check the email address on their contact page, then open the campaign and press Resume beside their name.',
    );
    expect(notice.contactId).toBe(contactId);
    expect(notice.place).toBe("campaigns");
    expect(notice.kind).toBeUndefined();
    expect(notice.isRead).toBe(false);
  });

  it("with its campaign gone, still says paused and where, without a name", async () => {
    const { t, enrollmentId, alerts, enrollment } = await setup(2);
    const { campaignId } = (await enrollment())!;
    await t.run((ctx) => ctx.db.delete(campaignId));
    await refused(t, enrollmentId);
    expect((await alerts())[0].message).toContain("so they are paused in their campaign. Check the email address");
  });
});

describe("only the words and the place changed", () => {
  it("counts, counts, then pauses with the count cleared; only the third writes a notice", async () => {
    const { t, enrollmentId, alerts, enrollment } = await setup();
    expect(await refused(t, enrollmentId)).toEqual({ outcome: "counted" });
    expect(await enrollment()).toMatchObject({ status: "active", failedSends: 1, held: { step: 0, why: "refused" } });
    expect(await refused(t, enrollmentId)).toEqual({ outcome: "counted" });
    expect(await enrollment()).toMatchObject({ status: "active", failedSends: 2 });
    expect(await alerts()).toEqual([]);
    expect(await refused(t, enrollmentId)).toEqual({ outcome: "paused" });
    const after = await enrollment();
    expect(after).toMatchObject({ status: "paused", currentStep: 0, held: { step: 0, why: "refused" } });
    expect(after!.failedSends).toBeUndefined();
    expect(await alerts()).toHaveLength(1);
    // Paused: a fourth answer for it is not counted.
    expect(await refused(t, enrollmentId)).toEqual({ outcome: "skipped" });
  });

  it("a busy service or sending not set up never pauses anyone and never writes this notice", async () => {
    const { t, enrollmentId, alerts, enrollment } = await setup(2);
    for (const kind of ["busy", "not_set_up"] as const) {
      expect(await t.mutation(internal.dripProcessor.recordFailedSend, { enrollmentId, step: 0, kind })).toEqual({ outcome: "retry" });
      expect(await enrollment()).toMatchObject({ status: "active", failedSends: 2, held: { step: 0, why: kind } });
    }
    expect((await alerts()).filter((alert) => alert.message.startsWith("The follow-up email to"))).toEqual([]);
  });
});
