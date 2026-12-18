import { expect, it } from "vitest";
import { api } from "../_generated/api";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// A mistyped or stale link to a house, a deal or a person gives the page what a missing one gives it (nothing, or an
// empty list), so the page says its own "not found" words instead of breaking. Another workspace's row is not found
// either, and nothing of it is handed out.

const GARBAGE = "not-an-id";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const contactA = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const contactB = await createTestContact(t, orgB, { primaryName: "Bo Other" });
  const houseA = await asA.mutation(api.properties.create, { address: "1 A St" });
  const houseB = await asB.mutation(api.properties.create, { address: "2 B St" });
  const dealA = await asA.mutation(api.transactions.create, { contactId: contactA, propertyAddress: "1 A St", type: "buyer" });
  const dealB = await asB.mutation(api.transactions.create, { contactId: contactB, propertyAddress: "2 B St", type: "buyer" });
  await asA.mutation(api.documents.create, { transactionId: dealA, name: "A's contract", category: "contract", url: "https://example.com/a" });
  await asB.mutation(api.documents.create, { transactionId: dealB, name: "B's contract", category: "contract", url: "https://example.com/b" });
  return { asA, contactA, contactB, houseA, houseB, dealA, dealB };
}

it("properties.get: a garbage string, an id of another table and another workspace's house are each not found", async () => {
  const s = await setup();
  for (const id of [GARBAGE, "", s.contactA, s.dealA, s.houseB]) expect(await s.asA.query(api.properties.get, { id })).toBeNull();
  // Its own house, by the same string, is still found.
  expect((await s.asA.query(api.properties.get, { id: s.houseA }))?.property.address).toBe("1 A St");
});

it("transactions.get: a garbage string, an id of another table and another workspace's deal are each not found", async () => {
  const s = await setup();
  for (const id of [GARBAGE, "", s.contactA, s.houseA, s.dealB]) expect(await s.asA.query(api.transactions.get, { id })).toBeNull();
  expect((await s.asA.query(api.transactions.get, { id: s.dealA }))?.propertyAddress).toBe("1 A St");
});

it("documents.listByTransaction: a garbage string, an id of another table and another workspace's deal each give no documents", async () => {
  const s = await setup();
  for (const transactionId of [GARBAGE, "", s.contactA, s.houseA, s.dealB]) {
    expect(await s.asA.query(api.documents.listByTransaction, { transactionId })).toEqual([]);
  }
  expect((await s.asA.query(api.documents.listByTransaction, { transactionId: s.dealA })).map((doc) => doc.name)).toEqual(["A's contract"]);
});

it("contacts.get: a garbage string, an id of another table and another workspace's person are each not found", async () => {
  const s = await setup();
  for (const id of [GARBAGE, "", s.houseA, s.dealA, s.contactB]) expect(await s.asA.query(api.contacts.get, { id })).toBeNull();
  expect((await s.asA.query(api.contacts.get, { id: s.contactA }))?.primaryName).toBe("Dana Buyer");
});
