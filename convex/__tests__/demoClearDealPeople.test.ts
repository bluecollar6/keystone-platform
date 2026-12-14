import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** The demo "Clear data" takes the people on a deal with the deal, so no row is left pointing at nothing; another workspace's stay. */

afterEach(() => vi.unstubAllEnvs());

it("clearing a workspace's demo data removes the people on its deals, and only its own", async () => {
  vi.stubEnv("ENABLE_DEMO_TOOLS", "true");
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const dealA = await a.mutation(api.transactions.create, { contactId: await createTestContact(t, orgA), propertyAddress: "1 A St", type: "buyer" });
  const dealB = await b.mutation(api.transactions.create, { contactId: await createTestContact(t, orgB), propertyAddress: "9 B St", type: "seller" });
  const person = (organizationId: Id<"organizations">, transactionId: Id<"transactions">) =>
    t.run((ctx) => ctx.db.insert("transactionPeople", { organizationId, transactionId, role: "lender", name: "Lee Lender", order: 0, createdAt: 1 }));
  await person(orgA, dealA);
  const theirs = await person(orgB, dealB);

  await a.mutation(api.seedTestData.clearOrgData, {});

  const left = await t.run((ctx) => ctx.db.query("transactionPeople").take(10));
  expect(left.map((row) => row._id)).toEqual([theirs]);
  expect(await t.run((ctx) => ctx.db.get(dealA))).toBeNull();
});
