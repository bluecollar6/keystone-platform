import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { createTestConvex, createTestOrg, createTestContact, makeIdentity } from "./helpers.test";

afterEach(() => vi.unstubAllEnvs());

it("blocks destructive demo tools and billing bypass by default", async () => {
  vi.stubEnv("ENABLE_DEMO_TOOLS", "false");
  const t = createTestConvex();
  const orgId = await createTestOrg(t, { clerkOrgId: "a" });
  await createTestContact(t, orgId);
  const user = t.withIdentity(makeIdentity("a"));
  await expect(user.mutation(api.seedTestData.resetAndSeed, {})).rejects.toThrow("disabled");
  await expect(user.mutation(api.seedTestData.clearOrgData, {})).rejects.toThrow("disabled");
  await expect(t.mutation(internal.stripe.bypassStripeActivation, { organizationId: orgId, tier: "brokerage" })).rejects.toThrow("disabled");
  expect(await user.query(api.contacts.list, {})).toHaveLength(1);
});

describe("connected accounts", () => {
  const tokens = { accessToken: "secret", refreshToken: "refresh-secret", isConnected: true, connectedAt: 1 };
  const setup = async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "a" });
    await createTestOrg(t, { clerkOrgId: "b", subdomain: "b", ownerId: "user_b" });
    const member = (clerkUserId: string, role: "owner" | "assistant") =>
      t.run((ctx) => ctx.db.insert("users", { organizationId: orgId, clerkUserId, role, name: clerkUserId, email: `${clerkUserId}@example.test`, createdAt: 1 }));
    const owner = await member("user_test_default", "owner");
    await member("user_looks", "assistant");
    const mailbox = await t.run((ctx) =>
      ctx.db.insert("emailSyncAccounts", { organizationId: orgId, userId: owner, provider: "gmail", emailAddress: "own@example.test", syncEnabled: true, syncMode: "all", lastSyncCursor: "place", ...tokens }),
    );
    const page = await t.run((ctx) => ctx.db.insert("socialAccounts", { organizationId: orgId, platform: "facebook", accountName: "Agent", accountId: "123", ...tokens }));
    const as = (org: string, user?: string) => t.withIdentity(makeIdentity(org, user));
    return { t, mailbox, page, as };
  };

  it("hands over only what a screen shows: no token, no sync place, no account id", async () => {
    const { mailbox, page, as } = await setup();
    expect(await as("a").query(api.emailSync.listAccounts, {})).toEqual([
      { _id: mailbox, provider: "gmail", emailAddress: "own@example.test", isConnected: true, syncEnabled: true },
    ]);
    expect(await as("a").query(api.social.listAccounts, {})).toEqual([{ _id: page, platform: "facebook", accountName: "Agent", isConnected: true }]);
  });

  it("a mailbox is seen by its own person only, and nothing by another workspace", async () => {
    const { as } = await setup();
    expect(await as("a", "user_looks").query(api.emailSync.listAccounts, {})).toEqual([]);
    expect(await as("b", "user_b").query(api.emailSync.listAccounts, {})).toEqual([]);
    expect(await as("b", "user_b").query(api.social.listAccounts, {})).toEqual([]);
  });

  it("nobody can save an account as connected without a real sign-in", async () => {
    const { t, as } = await setup();
    const counts = () => t.run(async (ctx) => [(await ctx.db.query("emailSyncAccounts").collect()).length, (await ctx.db.query("socialAccounts").collect()).length]);
    await expect(as("a").mutation(api.emailSync.connectAccount, {})).rejects.toThrow("not available yet. Nothing was saved.");
    await expect(as("a").mutation(api.social.connectAccount, {})).rejects.toThrow("not available yet. Nothing was saved.");
    expect(await counts()).toEqual([1, 1]);
  });
});

it("rejects verification results for contacts from another organization", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "b", subdomain: "b" });
  const contactId = await createTestContact(t, b);
  await expect(t.mutation(internal.verification.storeResult, { organizationId: a, contactId, field: "primaryEmail", value: "a@example.test", provider: "mock", status: "valid" })).rejects.toThrow("Contact not found");
});

it("blocks cross-organization outbound messages before calling providers", async () => {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "b", subdomain: "b" });
  const contactId = await createTestContact(t, b);
  const user = t.withIdentity(makeIdentity("a"));
  await expect(user.action(api.communicationActions.sendEmail, { contactId, to: "a@example.test", subject: "Hello", body: "Test", repliesTo: "r@example.test", key: "written-1" })).rejects.toThrow("Contact not found");
  await expect(user.action(api.smsActions.sendSMS, { contactId, to: "+15551234567", body: "Test" })).rejects.toThrow("Contact not found");
});
