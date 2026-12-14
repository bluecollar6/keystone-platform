import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { TAG_CHANGE_MAX_RESUMES, TAG_CHANGE_STUCK_MS } from "../tags";
import {
  createTestContact,
  createTestConvex,
  createTestOrg,
  makeIdentity,
  stubMarketingEnv,
} from "./helpers.test";

/**
 * Walk 21, Set N. A notice whose cause the agent has fixed stops saying it (the mailing address); the notice about
 * follow-up emails waiting tells the whole truth, the agent's own part first; and a notice that names a screen
 * carries which one (`place`, from a fixed list), for the screen to show as a button.
 */

// The product's own web address, set up (while it is the stand-in nothing is sent, which is another notice).
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return "platform.test";
  },
}));

type T = ReturnType<typeof createTestConvex>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function setup(org: { physicalAddress?: string | null } = {}) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "sunrise", name: "Sunrise Realty", ...org });
  await t.run((ctx) =>
    ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 1,
    }),
  );
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  return { t, orgA, dana, asA: t.withIdentity(makeIdentity("org_a")) };
}

async function drip(t: T, orgA: Id<"organizations">, contactId: Id<"contacts">) {
  return await t.run(async (ctx) => {
    const templateId = await ctx.db.insert("emailTemplates", {
      organizationId: orgA, name: "Welcome", subject: "Welcome", body: "<p>Hi {{firstName}}</p>", createdAt: 1,
    });
    const campaignId = await ctx.db.insert("dripCampaigns", {
      organizationId: orgA, name: "Welcome", isActive: true, createdAt: 1, steps: [{ delayDays: 0, templateId, channel: "email" }],
    });
    return await ctx.db.insert("dripEnrollments", {
      organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0, nextActionAt: Date.now() - 1000, enrolledAt: 1,
    });
  });
}
const runDrips = (t: T) => t.action(internal.dripProcessorActions.processDueEnrollments, {});
const alerts = (t: T) => t.run((ctx) => ctx.db.query("alerts").collect());

const BOTH =
  "Follow-up emails are waiting and have not been sent. Add your mailing address in Settings. The law requires it at the bottom of every marketing email. The email service is not connected. This is ours to do, not yours.";
const OURS_ONLY = "Follow-up emails are waiting and have not been sent. The email service is not connected. This is ours to do, not yours.";

describe("the notice that follow-up emails are waiting tells the whole truth, the agent's own part first", () => {
  it("no mailing address and no email service: one notice saying both, with a button to Settings; nothing about who gets what changes", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup({ physicalAddress: null });
    const enrollment = await drip(t, orgA, dana);
    const before = await t.run((ctx) => ctx.db.get(enrollment));
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await runDrips(t);
    await t.run((ctx) => ctx.db.patch(enrollment, { nextActionAt: Date.now() - 1000 }));
    await runDrips(t);
    // Exactly as before: nothing sent, nothing recorded, the person waits on the same step.
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(enrollment))).toEqual({ ...before, nextActionAt: expect.any(Number) });
    // Once a day, one notice.
    expect(await alerts(t)).toEqual([
      expect.objectContaining({ organizationId: orgA, type: "system", message: BOTH, kind: "mailing_address", place: "mailing_address" }),
    ]);
  });

  it("only the email service missing: the notice says it is ours, with no button and nothing for the agent to do", async () => {
    stubMarketingEnv();
    const { t, orgA, dana } = await setup();
    await drip(t, orgA, dana);
    vi.stubGlobal("fetch", vi.fn());
    await runDrips(t);
    const [only, ...rest] = await alerts(t);
    expect(rest).toEqual([]);
    expect(only.message).toBe(OURS_ONLY);
    expect(only.kind).toBeUndefined();
    expect(only.place).toBeUndefined();
  });

  it("the mailing address alone (the email service is there): the agent's part only, with the button", async () => {
    stubMarketingEnv();
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const { t, orgA } = await setup({ physicalAddress: null });
    await t.mutation(internal.dripProcessor.alertMailingAddressMissing, { organizationId: orgA });
    expect(await alerts(t)).toEqual([
      expect.objectContaining({
        message: "Follow-up emails are waiting and have not been sent. Add your mailing address in Settings. The law requires it at the bottom of every marketing email.",
        kind: "mailing_address",
        place: "mailing_address",
      }),
    ]);
  });
});

describe("a mailing address notice goes out of sight the moment the address is saved", () => {
  async function withNotices() {
    const { t, orgA, asA } = await setup({ physicalAddress: null });
    await t.run(async (ctx) => {
      for (const [i, message] of ["One", "Two", "Three"].entries()) {
        await ctx.db.insert("alerts", { organizationId: orgA, type: "activity", message, isRead: false, createdAt: 10 + i });
      }
      await ctx.db.insert("alerts", {
        organizationId: orgA, type: "system", message: BOTH, isRead: false, kind: "mailing_address", place: "mailing_address", createdAt: 20,
      });
    });
    return { t, orgA, asA };
  }
  const words = (rows: Array<{ message: string }>) => rows.map((row) => row.message);

  it("left out of the list and the count once the address exists, and back if it is emptied again", async () => {
    const { asA } = await withNotices();
    expect(words(await asA.query(api.alerts.list, {}))).toEqual([BOTH, "Three", "Two", "One"]);
    expect(await asA.query(api.alerts.unreadCount, {})).toEqual({ count: 4, more: false });

    await asA.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "1 Main St\nNaples, FL 34102" });
    expect(words(await asA.query(api.alerts.list, {}))).toEqual(["Three", "Two", "One"]);
    expect(words(await asA.query(api.alerts.list, { unreadOnly: true }))).toEqual(["Three", "Two", "One"]);
    expect(await asA.query(api.alerts.unreadCount, {})).toEqual({ count: 3, more: false });

    // Emptying the box is possible (Settings saves an empty address as none): the notice is true again, and shows.
    await asA.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "" });
    expect(words(await asA.query(api.alerts.list, {}))).toEqual([BOTH, "Three", "Two", "One"]);
    expect(await asA.query(api.alerts.unreadCount, {})).toEqual({ count: 4, more: false });
  });

  it("a list cut at its limit still holds that many shown ones, so 'Showing the newest' stays true", async () => {
    const { t, orgA, asA } = await withNotices();
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: "1 Main St, Naples, FL 34102" }));
    expect(words(await asA.query(api.alerts.list, { limit: 2 }))).toEqual(["Three", "Two"]);
    expect(words(await asA.query(api.alerts.list, { limit: 3 }))).toEqual(["Three", "Two", "One"]);
  });

  it("Mark all as read and Remove still work with such a row in the workspace", async () => {
    const { t, orgA, asA } = await withNotices();
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: "1 Main St, Naples, FL 34102" }));
    await asA.mutation(api.alerts.markAllAsRead, {});
    expect(await asA.query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
    const hidden = (await alerts(t)).find((row) => row.kind === "mailing_address")!;
    await asA.mutation(api.alerts.dismiss, { id: hidden._id });
    expect(words(await alerts(t))).toEqual(["One", "Two", "Three"]);
  });

  it("another workspace's address never hides this one's notice", async () => {
    const { t, asA } = await withNotices();
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "other", name: "Other Realty" });
    expect(words(await asA.query(api.alerts.list, {}))).toContain(BOTH);
  });
});

describe("a notice that names a screen carries which one", () => {
  it("campaigns: a text step, and a step whose template is gone", async () => {
    const { t, orgA } = await setup();
    await t.mutation(internal.dripProcessor.alertTextStep, { organizationId: orgA, campaignName: "Welcome" });
    await t.mutation(internal.dripProcessor.alertStepTemplateMissing, { organizationId: orgA, campaignName: "Welcome" });
    expect((await alerts(t)).map((row) => row.place)).toEqual(["campaigns", "campaigns"]);
  });

  it("templates: one too long to send, and one with a field that cannot be filled in", async () => {
    const { t, orgA } = await setup();
    const templateId = await t.run((ctx) =>
      ctx.db.insert("emailTemplates", { organizationId: orgA, name: "Welcome", subject: "Hi", body: "<p>Hi</p>", createdAt: 1 }),
    );
    await t.mutation(internal.dripProcessor.alertDripTooLong, { templateId });
    await t.mutation(internal.dripProcessor.alertUnknownMergeFields, { templateId, unknown: ["favoriteColor"] });
    expect((await alerts(t)).map((row) => row.place)).toEqual(["templates", "templates"]);
  });

  it("campaigns: a campaign that was not deleted because people are still in it", async () => {
    const { t, orgA, dana } = await setup();
    const enrollment = await drip(t, orgA, dana);
    const campaignId = (await t.run((ctx) => ctx.db.get(enrollment)))!.campaignId;
    await t.run((ctx) => ctx.db.patch(campaignId, { isActive: false, deletingAt: Date.now() }));
    await t.mutation(internal.campaigns.removeInBatches, { campaignId });
    expect(await alerts(t)).toEqual([expect.objectContaining({ place: "campaigns" })]);
  });

  it("contact tags: a tag change that was given up", async () => {
    const { t, orgA } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("tagChanges", {
        organizationId: orgA, kind: "rename", from: "Buyer", to: "Buyers", cursor: "", updated: 3,
        resumes: TAG_CHANGE_MAX_RESUMES, givingUp: true, startedAt: 1, updatedAt: Date.now() - TAG_CHANGE_STUCK_MS - 1000,
      }),
    );
    await t.mutation(internal.tags.resumeStalledTagChanges, {});
    expect(await alerts(t)).toEqual([expect.objectContaining({ place: "contact_tags" })]);
  });
});
