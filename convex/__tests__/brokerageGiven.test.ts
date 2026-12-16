import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Whether the agent really gave a brokerage name (the owner's yes of 2026-12-15). The workspace name still stands in
 * on flyers, seller PDFs and posts; only the flyer editor asks, and only someone who never gave one.
 */

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner", name: "Palm Realty" });
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_owner", role: "owner", name: "Olive", email: "o@example.test", createdAt: 1 }),
  );
  const a = t.withIdentity(makeIdentity("org_a", "user_owner"));
  const id = await a.mutation(api.properties.create, { address: "12 Palm Way" });
  const card = async () => {
    const agent = (await a.query(api.properties.get, { id }))!.agent;
    return { brokerageName: agent.brokerageName, brokerageGiven: agent.brokerageGiven };
  };
  return { t, orgA, a, card };
}

describe("whether a brokerage name was given", () => {
  it("never given: the workspace name still stands in, and it says not given", async () => {
    const { card } = await setup();
    expect(await card()).toEqual({ brokerageName: "Palm Realty", brokerageGiven: false });
  });

  it("given in Personalize: given", async () => {
    const { t, orgA, card } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_owner", brokerageName: "Gulf Coast Brokers LLC", updatedAt: 1 }),
    );
    expect(await card()).toEqual({ brokerageName: "Gulf Coast Brokers LLC", brokerageGiven: true });
  });

  it("given on the member's own row: given", async () => {
    const { t, card } = await setup();
    await t.run(async (ctx) => {
      const me = (await ctx.db.query("users").collect()).find((row) => row.clerkUserId === "user_owner")!;
      await ctx.db.patch(me._id, { brokerageName: "Gulf Coast Brokers LLC" });
    });
    expect(await card()).toEqual({ brokerageName: "Gulf Coast Brokers LLC", brokerageGiven: true });
  });

  it("only spaces: not given", async () => {
    const { t, orgA, card } = await setup();
    await t.run((ctx) => ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_owner", brokerageName: "   ", updatedAt: 1 }));
    expect((await card()).brokerageGiven).toBe(false);
  });

  it("answered from the flyer: the name is saved in Personalize, and it says given; nothing else changes", async () => {
    const { t, a, card } = await setup();
    expect(await a.mutation(api.personalize.fillDetails, { brokerageName: "  Gulf Coast Brokers LLC " })).toEqual({ saved: ["brokerageName"] });
    expect(await card()).toEqual({ brokerageName: "Gulf Coast Brokers LLC", brokerageGiven: true });
    const styles = await t.run((ctx) => ctx.db.query("agentStyles").collect());
    expect(styles.map(({ _id, _creationTime, updatedAt, ...rest }) => (void [_id, _creationTime, updatedAt], rest))).toEqual([
      { organizationId: styles[0].organizationId, clerkUserId: "user_owner", brokerageName: "Gulf Coast Brokers LLC" },
    ]);
  });
});
