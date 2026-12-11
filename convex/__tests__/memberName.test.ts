import { expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

type T = ReturnType<typeof createTestConvex>;
/** Let in with no name on their sign-in, before they have answered "Your name". */
async function letIn(t: T) {
  const me = t.withIdentity({ ...makeIdentity("org_new", "user_pat"), name: undefined });
  await me.mutation(api.organizations.bootstrapFromIdentity, { name: "Pat Walk Realty" });
  const row = () => t.run(async (ctx) => (await ctx.db.query("users").collect())[0]);
  const signInSays = (name: string) => t.mutation(internal.clerkWebhooks.handleUserUpdated, { clerkUserId: "user_pat", name });
  return { me, row, signInSays };
}

it("someone with no name yet is never kept under the workspace's, and nothing they send is signed with it unsaid", async () => {
  const t = createTestConvex();
  const { me, row } = await letIn(t);
  expect((await row()).name).toBe("");
  expect((await me.query(api.personalize.get, {})).name).toBe("");
  expect(await me.query(api.templates.previewAgent, {})).toMatchObject({ agentName: "Pat Walk Realty", nameMissing: true });
});

it("a later update from the sign-in service fills the name, and never changes one that was typed", async () => {
  const t = createTestConvex();
  const { me, row, signInSays } = await letIn(t);
  await signInSays("Pat Walker");
  expect((await row()).name).toBe("Pat Walker");
  await me.mutation(api.organizations.saveOnboardingProfile, { agentName: "Patricia Walker" });
  await signInSays("P. W.");
  expect((await row()).name).toBe("Patricia Walker");
});

it("the count names nobody: how many are kept under their workspace's name, and how many typed one since", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", name: "Acme" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", name: "Bay" });
  const add = (organizationId: typeof a, clerkUserId: string, name: string) =>
    t.run((ctx) => ctx.db.insert("users", { organizationId, clerkUserId, role: "agent", name, email: `${clerkUserId}@example.test`, createdAt: 1 }));
  await add(a, "one", "Acme");
  await add(a, "two", " Acme ");
  await add(a, "three", "Ann");
  await add(a, "four", "");
  await add(b, "five", "Acme"); // another workspace's name
  await t.run((ctx) => ctx.db.insert("agentStyles", { organizationId: a, clerkUserId: "two", name: "Tom", updatedAt: 1 }));
  expect(await t.query(internal.organizations.countNamedAsWorkspace, {})).toMatchObject({ people: 5, named: 2, typedSince: 1, isDone: true });
});
