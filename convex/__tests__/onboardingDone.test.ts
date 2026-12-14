import { expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import { createTestConvex, makeIdentity } from "./helpers.test";

/**
 * Only answering the welcome question marks it answered (onboardingCompletedAt), so the dashboard can send an owner
 * who has not answered back to it: making the workspace, by either road, never marks it.
 */

const workspace = (t: ReturnType<typeof createTestConvex>, clerkOrgId: string) =>
  t.run(async (ctx) => ctx.db.query("organizations").withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", clerkOrgId)).unique());

it("a workspace made on first load (bootstrapFromIdentity) has not been answered", async () => {
  const t = createTestConvex();
  const me = t.withIdentity(makeIdentity("org_new", "user_jane"));
  await me.mutation(api.organizations.bootstrapFromIdentity, { name: "Reyes Realty" });
  // Made again (a second load, a retry): still not answered.
  await me.mutation(api.organizations.bootstrapFromIdentity, { name: "Reyes Realty" });
  const row = await workspace(t, "org_new");
  expect(row?.onboardingCompletedAt).toBeUndefined();
  expect((await me.query(api.organizations.getCurrentOrNull, {}))?.onboardingCompletedAt).toBeUndefined();
});

it("a workspace made by the sign-in service's message (organization.created) has not been answered", async () => {
  const t = createTestConvex();
  await t.mutation(internal.clerkWebhooks.handleOrganizationCreated, { clerkOrgId: "org_hook", name: "Reyes Realty", createdBy: "user_jane", slug: "reyes" });
  expect((await workspace(t, "org_hook"))?.onboardingCompletedAt).toBeUndefined();
});

it("answering marks it answered, the owner's own workspace only, and the dashboard's query says so", async () => {
  const t = createTestConvex();
  const jane = t.withIdentity(makeIdentity("org_jane", "user_jane"));
  const ana = t.withIdentity(makeIdentity("org_ana", "user_ana"));
  await jane.mutation(api.organizations.bootstrapFromIdentity, { name: "Reyes Realty" });
  await ana.mutation(api.organizations.bootstrapFromIdentity, { name: "Ana's Real Estate" });
  await jane.mutation(api.organizations.saveOnboardingProfile, { agentName: "Jane Reyes", phone: "+12395550101" });
  await jane.mutation(api.organizations.markOnboardingComplete, {});
  expect(typeof (await jane.query(api.organizations.getCurrentOrNull, {}))?.onboardingCompletedAt).toBe("number");
  expect((await ana.query(api.organizations.getCurrentOrNull, {}))?.onboardingCompletedAt).toBeUndefined();
  // The phone from sign-up reaches their own record when they answer.
  expect(await jane.query(api.users.getCurrent, {})).toMatchObject({ name: "Jane Reyes", phone: "+12395550101" });
});
