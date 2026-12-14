import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

/**
 * Set N review leftovers: a view-only member and a second workspace on the hidden-notice and place paths, and no notice
 * when what stopped emails was put right between the job looking and the notice being written.
 */

// The product's own web address, set up (while it is the stand-in, that alone stops emails).
vi.mock("../lib/platformDomain", async (original) => ({
  ...(await original<object>()),
  get PLATFORM_DOMAIN() {
    return "platform.test";
  },
}));

type T = ReturnType<typeof createTestConvex>;

afterEach(() => {
  vi.unstubAllEnvs();
});

const MAILING = "Follow-up emails are waiting and have not been sent. Add your mailing address in Settings. The law requires it at the bottom of every marketing email.";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "sunrise", physicalAddress: null });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "other", ownerId: "user_b", physicalAddress: null });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_owner", role: "owner", name: "O", email: "o@example.test", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "H", email: "h@example.test", createdAt: 1 });
  });
  const notice = (org: Id<"organizations">, message: string, extra: object = {}) =>
    t.run((ctx) => ctx.db.insert("alerts", { organizationId: org, type: "system", message, isRead: false, createdAt: 1, ...extra }));
  // In each workspace: its mailing address notice, and one that names Campaigns.
  const aMailing = await notice(orgA, MAILING, { kind: "mailing_address", place: "mailing_address" });
  const aCampaigns = await notice(orgA, "Campaign A waits.", { place: "campaigns" });
  const bMailing = await notice(orgB, MAILING, { kind: "mailing_address", place: "mailing_address" });
  return {
    t, orgA, orgB, aMailing, aCampaigns, bMailing,
    owner: t.withIdentity(makeIdentity("org_a", "user_owner")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    other: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}
const words = (rows: Array<{ message: string }>) => rows.map((row) => row.message).sort();
const row = (t: T, id: Id<"alerts">) => t.run((ctx) => ctx.db.get(id));

describe("a view-only member", () => {
  it("sees the same list and count as the owner, the mailing notice left out once the address is in, with its place", async () => {
    const { t, orgA, helper } = await setup();
    expect(words(await helper.query(api.alerts.list, {}))).toEqual(["Campaign A waits.", MAILING]);
    expect((await helper.query(api.alerts.list, {})).find((one) => one.place === "campaigns")).toBeDefined();
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: "1 Main St, Naples, FL 34102" }));
    expect(words(await helper.query(api.alerts.list, {}))).toEqual(["Campaign A waits."]);
    expect(await helper.query(api.alerts.unreadCount, {})).toEqual({ count: 1, more: false });
  });

  it("cannot mark one as read or remove one, hidden or shown", async () => {
    const { t, orgA, helper, aMailing, aCampaigns } = await setup();
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: "1 Main St, Naples, FL 34102" }));
    for (const id of [aMailing, aCampaigns]) {
      await expect(helper.mutation(api.alerts.markAsRead, { id })).rejects.toThrow();
      await expect(helper.mutation(api.alerts.dismiss, { id })).rejects.toThrow();
      expect(await row(t, id)).toMatchObject({ isRead: false });
    }
  });
});

describe("a second workspace", () => {
  it("never sees the first's notices, and each workspace's own address hides only its own mailing notice", async () => {
    const { t, orgA, orgB, owner, other } = await setup();
    expect(words(await other.query(api.alerts.list, {}))).toEqual([MAILING]);
    expect(await other.query(api.alerts.unreadCount, {})).toEqual({ count: 1, more: false });
    // A's address in: A's mailing notice goes, B's stays.
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: "1 Main St, Naples, FL 34102" }));
    expect(words(await owner.query(api.alerts.list, {}))).toEqual(["Campaign A waits."]);
    expect(words(await other.query(api.alerts.list, {}))).toEqual([MAILING]);
    // B's in, A's out again: the other way round.
    await t.run(async (ctx) => {
      await ctx.db.patch(orgA, { physicalAddress: undefined });
      await ctx.db.patch(orgB, { physicalAddress: "9 Bay St, Naples, FL 34102" });
    });
    expect(words(await owner.query(api.alerts.list, {}))).toEqual(["Campaign A waits.", MAILING]);
    expect(await other.query(api.alerts.list, {})).toEqual([]);
    expect(await other.query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
  });

  it("cannot mark the first's as read or remove them, hidden or shown; nothing is said about whether they exist", async () => {
    const { t, orgA, other, aMailing, aCampaigns } = await setup();
    await t.run((ctx) => ctx.db.patch(orgA, { physicalAddress: "1 Main St, Naples, FL 34102" }));
    for (const id of [aMailing, aCampaigns]) {
      await expect(other.mutation(api.alerts.markAsRead, { id })).resolves.toBeNull();
      await expect(other.mutation(api.alerts.dismiss, { id })).resolves.toBeNull();
      expect(await row(t, id)).toMatchObject({ isRead: false });
    }
  });
});

describe("put right between the job looking and the notice being written", () => {
  it("writes no notice when nothing stops emails any more", async () => {
    stubMarketingEnv();
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "sunrise" });
    await t.mutation(internal.dripProcessor.alertSendingWaits, { organizationId: org });
    await t.mutation(internal.dripProcessor.alertMailingAddressMissing, { organizationId: org });
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toEqual([]);
  });

  it("with only the address put right, the notice written is the smaller one, ours alone, with no button and not hidden", async () => {
    stubMarketingEnv();
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "sunrise" });
    await t.mutation(internal.dripProcessor.alertSendingWaits, { organizationId: org });
    const [only, ...rest] = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(rest).toEqual([]);
    expect(only.message).toBe("Follow-up emails are waiting and have not been sent. The email service is not connected. This is ours to do, not yours.");
    expect(only.kind).toBeUndefined();
    expect(only.place).toBeUndefined();
  });
});
