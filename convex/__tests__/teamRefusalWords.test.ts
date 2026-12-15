import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { TEAM_INVITES_MAX, TEAM_WORDS } from "../lib/team";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Queue 28, S3: the Team screen's refusals (keepInvite, setAccess) are ConvexErrors carrying their words, so they reach
 * the admin from a live backend too. The words are TEAM_WORDS, as before.
 */

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner" });
  const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const ids = await t.run(async (ctx) => {
    const add = (organizationId: Id<"organizations">, clerkUserId: string, role: "owner" | "admin" | "agent", email: string) =>
      ctx.db.insert("users", { organizationId, clerkUserId, role, name: clerkUserId, email, createdAt: 1 });
    return {
      owner: await add(org, "user_owner", "owner", "owner@example.test"),
      admin: await add(org, "user_admin", "admin", "admin@example.test"),
      agent: await add(org, "user_agent", "agent", "agent@example.test"),
      theirs: await add(other, "user_b", "owner", "b@example.test"),
    };
  });
  return { t, org, ids, admin: t.withIdentity(makeIdentity("org_a", "user_admin")) };
}

async function said(work: Promise<unknown>): Promise<unknown> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("keeping what was chosen for an invitation", () => {
  it("not an email address, someone already here, too many open invitations", async () => {
    const { t, org, admin } = await setup();
    expect(await said(admin.mutation(api.users.keepInvite, { email: "not an email", access: "edit" }))).toBe(TEAM_WORDS.badEmail);
    expect(await said(admin.mutation(api.users.keepInvite, { email: "Agent@Example.test", access: "edit" }))).toBe(TEAM_WORDS.alreadyHere);
    await t.run(async (ctx) => {
      for (let i = 0; i < TEAM_INVITES_MAX; i++) {
        await ctx.db.insert("teamInvites", { organizationId: org, email: `p${i}@example.test`, access: "edit", createdAt: Date.now() });
      }
    });
    expect(await said(admin.mutation(api.users.keepInvite, { email: "new@example.test", access: "edit" }))).toBe(TEAM_WORDS.tooManyInvites);
  });
});

describe("changing someone's access", () => {
  it("someone not here (or in another workspace), the owner, yourself", async () => {
    const { t, ids, admin } = await setup();
    const left = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { organizationId: (await ctx.db.get(ids.agent))!.organizationId, clerkUserId: "gone", role: "agent", name: "G", email: "g@example.test", createdAt: 1 });
      await ctx.db.delete(id);
      return id;
    });
    for (const id of [left, ids.theirs]) expect(await said(admin.mutation(api.users.setAccess, { id, access: "look" }))).toBe(TEAM_WORDS.notHere);
    expect(await said(admin.mutation(api.users.setAccess, { id: ids.owner, access: "look" }))).toBe(TEAM_WORDS.ownerFixed);
    expect(await said(admin.mutation(api.users.setAccess, { id: ids.admin, access: "look" }))).toBe(TEAM_WORDS.notYourself);
  });

  it("what is allowed still works as before", async () => {
    const { t, ids, admin } = await setup();
    await admin.mutation(api.users.setAccess, { id: ids.agent, access: "look" });
    expect(await t.run((ctx) => ctx.db.get(ids.agent))).toMatchObject({ viewOnly: true, role: "assistant" });
    await admin.mutation(api.users.keepInvite, { email: "new@example.test", access: "look" });
    expect((await t.run((ctx) => ctx.db.query("teamInvites").collect())).map((row) => [row.email, row.access])).toEqual([["new@example.test", "look"]]);
  });
});
