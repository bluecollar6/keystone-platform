import { describe, expect, it } from "vitest";
import type { FunctionArgs, FunctionReference } from "convex/server";
import { api } from "../_generated/api";
import * as adminApi from "../adminApi";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** The platform's own screens: who may read across workspaces, and what they are told. */
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 15);
/** The mark as the two ways of putting it in the token give it. */
const marked = [
  { subject: "staff", platformAdmin: true },
  { subject: "staff", publicMetadata: { platformAdmin: true } },
] as never[];

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "alpha", name: "Alpha Realty", ownerId: "user_owner" });
  await t.run(async (ctx) => {
    for (const [clerkUserId, role] of [["user_owner", "owner"], ["user_boss", "admin"], ["user_agent", "agent"], ["user_helper", "assistant"]] as const) {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId, role, name: role, email: `${role}@example.test`, createdAt: 1 });
    }
  });
  return { t, orgA, platform: t.withIdentity(marked[0]) };
}

describe("who can call the platform's functions", () => {
  const calls = (orgId: string): Record<string, [FunctionReference<"query">, Record<string, unknown>]> => ({
    platformStats: [api.adminApi.platformStats, { now: NOW }],
    orgList: [api.adminApi.orgList, {}],
    orgDetail: [api.adminApi.orgDetail, { orgId, now: NOW }],
  });

  it("every function in the file is tried below, and all of them only read", () => {
    const functions = Object.entries(adminApi).filter(([, value]) => typeof value === "function") as unknown as [string, { isPublic?: boolean; isQuery?: boolean }][];
    expect(functions.map(([name]) => name).sort()).toEqual(Object.keys(calls("")).sort());
    expect(functions.every(([, each]) => each.isPublic && each.isQuery)).toBe(true);
  });

  it("every function in the file says what it returns, so nothing more can leave by accident", () => {
    const functions = Object.entries(adminApi).filter(([, value]) => typeof value === "function") as unknown as [string, { exportReturns: () => string }][];
    for (const [name, each] of functions) expect([name, JSON.parse(each.exportReturns())]).not.toEqual([name, null]);
  });

  // Taken from `calls`, so a function added there is tried by all three.
  const each = Object.keys(calls(""));

  it.each(each)("%s: refused signed out, and to the owner, an admin, an agent and a helper of a workspace", async (name) => {
    const { t, orgA } = await setup();
    const [call, args] = calls(orgA)[name];
    await expect(t.query(call, args)).rejects.toThrow("Not authenticated");
    for (const user of ["user_owner", "user_boss", "user_agent", "user_helper"]) {
      await expect(t.withIdentity(makeIdentity("org_a", user)).query(call, args)).rejects.toThrow("Forbidden");
    }
  });

  it.each(each)("%s: a mark that is not exactly true, or is where a person can write it themselves, is refused", async (name) => {
    const { t, orgA } = await setup();
    const [call, args] = calls(orgA)[name];
    for (const claim of [
      { platformAdmin: "true" },
      { platformAdmin: false, publicMetadata: { platformAdmin: 1 } },
      { publicMetadata: null },
      { unsafeMetadata: { platformAdmin: true } },
    ]) {
      await expect(t.withIdentity({ ...makeIdentity("org_a", "user_owner"), ...claim } as never).query(call, args)).rejects.toThrow("Forbidden");
    }
  });

  it.each(each)("%s: a platform admin is let in, with no workspace of their own", async (name) => {
    const { t, orgA } = await setup();
    const [call, args] = calls(orgA)[name];
    for (const identity of marked) expect(await t.withIdentity(identity).query(call, args)).toBeTruthy();
  });
});

describe("the overview", () => {
  it("counts each workspace once, by where it stands at the time given", async () => {
    const { t, orgA, platform } = await setup();
    const add = async (clerkOrgId: string, fields: Record<string, unknown>) => {
      const id = await createTestOrg(t, { clerkOrgId, subdomain: clerkOrgId });
      await t.run((ctx) => ctx.db.patch(id, { createdAt: NOW - 60 * DAY, ...fields }));
    };
    // Marked active, but with no subscription: not paying.
    await t.run((ctx) => ctx.db.patch(orgA, { status: "active", createdAt: NOW - 60 * DAY }));
    await add("trial", { status: "trialing", trialEndsAt: NOW + DAY, createdAt: NOW - DAY });
    await add("no_date", { status: "trialing" });
    await add("ended", { status: "trialing", trialEndsAt: NOW });
    await add("ended_marked", { status: "past_due", trialEndsAt: NOW - DAY });
    await add("paying", { status: "active", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
    await add("late", { status: "past_due", trialEndsAt: NOW - DAY, stripeCustomerId: "cus_2", stripeSubscriptionId: "sub_2" });
    await add("left", { status: "canceled" });
    expect(await platform.query(api.adminApi.platformStats, { now: NOW })).toEqual({
      total: 8, trial: 2, ended: 2, paying: 1, canceled: 1, other: 2, newIn30Days: 1, complete: true,
    });
    // Two days on, the trial that was running has ended.
    expect(await platform.query(api.adminApi.platformStats, { now: NOW + 2 * DAY })).toMatchObject({ trial: 1, ended: 3 });
  });

  it("past the most it looks through, it says so and the list does too", async () => {
    const { t, platform } = await setup();
    await t.run(async (ctx) => {
      for (let n = 0; n < adminApi.WORKSPACES_READ; n++) {
        await ctx.db.insert("organizations", { clerkOrgId: `o${n}`, name: `O${n}`, ownerId: "u", subdomain: `o${n}`, tier: "solo", status: "trialing", createdAt: NOW });
      }
    });
    expect(await platform.query(api.adminApi.platformStats, { now: NOW })).toMatchObject({ total: adminApi.WORKSPACES_READ, complete: false });
    const list = await platform.query(api.adminApi.orgList, { search: "alpha" });
    // The oldest is the one left out.
    expect(list).toEqual({ rows: [], complete: false });
  });
});

describe("the list", () => {
  it("is newest first, and narrows by words in the name or either address, by status and by plan", async () => {
    const { t, platform } = await setup();
    await createTestOrg(t, { clerkOrgId: "org_b", name: "Beta Homes", subdomain: "beta", tier: "team" });
    const gamma = await createTestOrg(t, { clerkOrgId: "org_c", name: "Gamma Group", subdomain: "third", tier: "brokerage", status: "canceled" });
    await t.run((ctx) => ctx.db.patch(gamma, { customDomain: "palm.test" }));
    const names = async (args: FunctionArgs<typeof api.adminApi.orgList>) =>
      (await platform.query(api.adminApi.orgList, args)).rows.map((row) => row.name);
    expect(await names({})).toEqual(["Gamma Group", "Beta Homes", "Alpha Realty"]);
    expect(await names({ search: " BETA " })).toEqual(["Beta Homes"]);
    expect(await names({ search: "third" })).toEqual(["Gamma Group"]);
    expect(await names({ search: "palm.test" })).toEqual(["Gamma Group"]);
    expect(await names({ search: "  " })).toHaveLength(3);
    expect(await names({ status: "active" })).toEqual(["Beta Homes", "Alpha Realty"]);
    expect(await names({ tier: "solo" })).toEqual(["Alpha Realty"]);
    expect(await names({ status: "canceled", tier: "solo" })).toEqual([]);
  });
});

describe("one workspace's page", () => {
  it("counts its own people, contacts and houses, not deleted contacts and not another workspace's", async () => {
    const { t, orgA, platform } = await setup();
    const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "beta" });
    for (const name of ["Ana", "Bo"]) await createTestContact(t, orgA, { primaryName: name, primaryEmail: `${name}@example.test` });
    await createTestContact(t, orgA, { primaryName: "Gone", primaryEmail: "gone@example.test", deletedAt: 1 });
    await createTestContact(t, orgB, { primaryName: "Theirs", primaryEmail: "theirs@example.test" });
    await t.run(async (ctx) => {
      for (const organizationId of [orgA, orgB]) {
        await ctx.db.insert("properties", { organizationId, address: "48 Heron Lane", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1 } as never);
      }
      const month = (year: number, at: number, emailsSent: number) => ({
        organizationId: orgA, billingPeriodStart: Date.UTC(year, at, 1), billingPeriodEnd: Date.UTC(year, at + 1, 1) - 1,
        emailsSent, emailsLimit: 5000, smsSent: 0, smsLimit: 500,
      });
      await ctx.db.insert("usageLedger", month(2026, 10, 90));
      await ctx.db.insert("usageLedger", month(2026, 11, 7));
    });
    const detail = await platform.query(api.adminApi.orgDetail, { orgId: orgA, now: NOW });
    expect(detail).toMatchObject({
      name: "Alpha Realty",
      contacts: { count: 2, more: false },
      houses: { count: 1, more: false },
      people: { count: 4, more: false },
      sentThisMonth: { emails: 7, texts: 0 },
    });
    // A new month: nothing sent yet, not last month's.
    expect(await platform.query(api.adminApi.orgDetail, { orgId: orgA, now: Date.UTC(2027, 0, 1) })).toMatchObject({ sentThisMonth: { emails: 0, texts: 0 } });
  });

  it("past the most it counts or lists, it says there are more", async () => {
    const { t, orgA, platform } = await setup();
    await t.run(async (ctx) => {
      for (let n = 0; n < 1001; n++) await ctx.db.insert("contacts", { organizationId: orgA, primaryName: `C${n}`, createdAt: 1 });
      for (let n = 0; n < 97; n++) {
        await ctx.db.insert("users", { organizationId: orgA, clerkUserId: `more${n}`, role: "agent", name: "More", email: "m@example.test", createdAt: 1 });
      }
    });
    const detail = await platform.query(api.adminApi.orgDetail, { orgId: orgA, now: NOW });
    expect(detail).toMatchObject({ contacts: { count: 1000, more: true }, people: { count: 100, more: true } });
    expect(detail!.users).toHaveLength(100);
  });

  it("no such workspace, deleted, another kind of id or an address typed wrong: nothing, not an error", async () => {
    const { t, orgA, platform } = await setup();
    const contact = await createTestContact(t, orgA, { primaryName: "Ana", primaryEmail: "ana@example.test" });
    const gone = await createTestOrg(t, { clerkOrgId: "org_gone", subdomain: "gone" });
    await t.run((ctx) => ctx.db.delete(gone));
    for (const orgId of [gone, contact, "nonsense"]) expect(await platform.query(api.adminApi.orgDetail, { orgId, now: NOW })).toBeNull();
  });
});
