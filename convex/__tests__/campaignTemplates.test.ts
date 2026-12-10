import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { STEP_TEMPLATE_NOT_HERE } from "../campaigns";
import { stepTemplateMissingAlert } from "../dripProcessor";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// The product's own web address, set up: while it is the stand-in, no marketing email goes.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const write = { subject: "Hi {{firstName}}", body: "<p>Hello</p>" };
  const mine = await a.mutation(api.templates.create, { ...write, name: "Mine" });
  const theirs = await b.mutation(api.templates.create, { ...write, name: "B secret", body: "<p>B's private words</p>" });
  return { t, orgA, orgB, a, mine, theirs, write };
}
// A day's wait: emails after the first must wait at least one (two in one morning is never wanted).
const step = (templateId: Id<"emailTemplates">) => ({ delayDays: 1, templateId, channel: "email" as const });

describe("M2: a campaign step can only use this workspace's own template", () => {
  it("another workspace's template is refused on create and on update; nothing is written", async () => {
    const { t, a, mine, theirs } = await setup();
    await expect(a.mutation(api.campaigns.create, { name: "A drip", steps: [step(mine), step(theirs)] })).rejects.toThrow(STEP_TEMPLATE_NOT_HERE);
    expect(await t.run((ctx) => ctx.db.query("dripCampaigns").collect())).toEqual([]);
    const id = await a.mutation(api.campaigns.create, { name: "A drip", steps: [step(mine)] });
    await expect(a.mutation(api.campaigns.update, { id, steps: [step(mine), step(theirs)] })).rejects.toThrow(STEP_TEMPLATE_NOT_HERE);
    expect((await t.run((ctx) => ctx.db.get(id)))?.steps).toEqual([step(mine)]);
    // An update that leaves the steps alone needs no check.
    await a.mutation(api.campaigns.update, { id, name: "Renamed" });
  });

  it("a deleted template is refused on create and on update", async () => {
    const { a, mine, write } = await setup();
    const gone = await a.mutation(api.templates.create, { ...write, name: "Gone" });
    await a.mutation(api.templates.remove, { id: gone });
    await expect(a.mutation(api.campaigns.create, { name: "Dangling", steps: [step(gone)] })).rejects.toThrow(STEP_TEMPLATE_NOT_HERE);
    const id = await a.mutation(api.campaigns.create, { name: "Fine", steps: [step(mine)] });
    await expect(a.mutation(api.campaigns.update, { id, steps: [step(gone)] })).rejects.toThrow(STEP_TEMPLATE_NOT_HERE);
  });

  it("a foreign template already in the data is never sent: the step waits and the agent is told once a day", async () => {
    const { t, orgA, theirs } = await setup();
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    stubMarketingEnv();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const contactId = await createTestContact(t, orgA, { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" });
    // Written straight to the database, as data from before this check would be.
    const enrollmentId = await t.run(async (ctx) => {
      const campaignId = await ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "A drip", isActive: true, createdAt: Date.now(), steps: [step(theirs)],
      });
      return await ctx.db.insert("dripEnrollments", {
        organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0,
        nextActionAt: Date.now() - 1000, enrolledAt: Date.now() - 1000,
      });
    });
    expect(await t.query(internal.dripProcessor.getEnrollmentData, { enrollmentId })).toEqual({
      refused: "template_not_here", organizationId: orgA, campaignName: "A drip",
    });
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(enrollmentId))).toMatchObject({ status: "active", currentStep: 0 });
    const alerts = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(alerts.map((alert) => [alert.organizationId, alert.message])).toEqual([[orgA, stepTemplateMissingAlert("A drip")]]);
  });

  it("a campaign or contact from another workspace in an enrollment is never used", async () => {
    const { t, orgA, orgB, mine } = await setup();
    const theirContact = await createTestContact(t, orgB, { primaryName: "Bo", primaryEmail: "bo@example.test" });
    const ourContact = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    const ids = await t.run(async (ctx) => {
      const ours = await ctx.db.insert("dripCampaigns", { organizationId: orgA, name: "Ours", isActive: true, createdAt: 1, steps: [step(mine)] });
      const theirs = await ctx.db.insert("dripCampaigns", { organizationId: orgB, name: "Theirs", isActive: true, createdAt: 1, steps: [step(mine)] });
      const base = { organizationId: orgA, status: "active" as const, currentStep: 0, enrolledAt: 1 };
      return [
        await ctx.db.insert("dripEnrollments", { ...base, campaignId: theirs, contactId: ourContact }),
        await ctx.db.insert("dripEnrollments", { ...base, campaignId: ours, contactId: theirContact }),
      ];
    });
    for (const enrollmentId of ids) {
      expect(await t.query(internal.dripProcessor.getEnrollmentData, { enrollmentId })).toBeNull();
    }
  });
});
