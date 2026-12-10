import { afterEach, expect, it, vi } from "vitest";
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

it("never returns OAuth secrets from email or social account queries", async () => {
  const t = createTestConvex();
  const orgId = await createTestOrg(t, { clerkOrgId: "a" });
  const user = t.withIdentity(makeIdentity("a"));
  const userId = await t.run((ctx) => ctx.db.insert("users", { organizationId: orgId, clerkUserId: "user_test_default", role: "owner", name: "Agent", email: "agent@example.test", createdAt: Date.now() }));
  await user.mutation(api.emailSync.connectAccount, { userId, provider: "gmail", emailAddress: "agent@example.test", accessToken: "secret", refreshToken: "refresh-secret" });
  await user.mutation(api.social.connectAccount, { platform: "facebook", accountName: "Agent", accountId: "123", accessToken: "secret", refreshToken: "refresh-secret" });
  for (const account of [...await user.query(api.emailSync.listAccounts, {}), ...await user.query(api.social.listAccounts, {})]) {
    expect(account).not.toHaveProperty("accessToken");
    expect(account).not.toHaveProperty("refreshToken");
  }
});

it("rejects linking an email account to another user", async () => {
  const t = createTestConvex();
  const orgId = await createTestOrg(t, { clerkOrgId: "a" });
  const other = await t.run((ctx) => ctx.db.insert("users", { organizationId: orgId, clerkUserId: "someone_else", role: "owner", name: "Other", email: "other@example.test", createdAt: Date.now() }));
  await expect(t.withIdentity(makeIdentity("a")).mutation(api.emailSync.connectAccount, { userId: other, provider: "gmail", emailAddress: "agent@example.test" })).rejects.toThrow("User not found");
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
