import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { REFUSAL_WORDS } from "../lib/team";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Who may change what (auth.ts getWritableOrg) refuses with a ConvexError carrying its words, so they reach the person
 * from a live backend too. The words, and who may do what, are as before.
 */

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner" });
  await t.run(async (ctx) => {
    const add = (clerkUserId: string, role: "owner" | "admin" | "agent" | "assistant", viewOnly?: boolean) =>
      ctx.db.insert("users", { organizationId: org, clerkUserId, role, viewOnly, name: clerkUserId, email: `${clerkUserId}@example.test`, createdAt: 1 });
    await add("user_owner", "owner");
    await add("user_admin", "admin");
    await add("user_agent", "agent");
    await add("user_viewer", "assistant", true);
  });
  const as = (user: string) => t.withIdentity(makeIdentity("org_a", user));
  return { t, org, owner: as("user_owner"), admin: as("user_admin"), agent: as("user_agent"), viewer: as("user_viewer"), nobody: as("user_nobody") };
}

async function said(work: Promise<unknown>): Promise<unknown> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

const contacts = (t: ReturnType<typeof createTestConvex>, org: Id<"organizations">) =>
  t.run((ctx) => ctx.db.query("contacts").withIndex("by_organizationId", (q) => q.eq("organizationId", org)).collect());

describe("a refusal for what someone may not do", () => {
  it("someone who may only look", async () => {
    const { t, org, viewer } = await setup();
    expect(await said(viewer.mutation(api.contacts.create, { primaryName: "No" }))).toBe(REFUSAL_WORDS.look);
    expect(await contacts(t, org)).toEqual([]);
  });

  it("something only the owner or an admin may do", async () => {
    const { agent } = await setup();
    expect(await said(agent.mutation(api.users.forgetInvite, { email: "a@example.test" }))).toBe(REFUSAL_WORDS.admin);
  });

  it("something only the owner may do", async () => {
    const { admin } = await setup();
    expect(await said(admin.query(internal.communications.getOrgByClerkId, { clerkOrgId: "org_a", minimum: "owner" }))).toBe(REFUSAL_WORDS.owner);
  });

  it("someone whose access is still being set up", async () => {
    const { nobody } = await setup();
    expect(await said(nobody.mutation(api.contacts.create, { primaryName: "Late" }))).toBe(REFUSAL_WORDS.unknown);
  });

  it("a page's own sentence for it", async () => {
    const { agent } = await setup();
    expect(await said(agent.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "1 Main St" }))).toBe(
      "Only the owner or an admin can change the mailing address.",
    );
  });
});

describe("what was allowed still is", () => {
  it("each role does what it did before", async () => {
    const { t, org, owner, admin, agent } = await setup();
    await agent.mutation(api.contacts.create, { primaryName: "Yes" });
    expect((await contacts(t, org)).map((one) => one.primaryName)).toEqual(["Yes"]);
    await admin.mutation(api.users.forgetInvite, { email: "a@example.test" });
    expect((await owner.query(internal.communications.getOrgByClerkId, { clerkOrgId: "org_a", minimum: "owner" }))._id).toBe(org);
    await admin.mutation(api.websiteSettings.updateMailingAddress, { physicalAddress: "1 Main St" });
    expect((await t.run((ctx) => ctx.db.get(org)))?.physicalAddress).toBe("1 Main St");
  });
});
