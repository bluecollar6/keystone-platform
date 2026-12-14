import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * The demo "Clear data" takes a workspace's document history with its deals and documents, so no line is left that
 * nothing can read or delete; another workspace's stays. With the demo tools off it does nothing at all.
 */

afterEach(() => vi.unstubAllEnvs());

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const dealA = await a.mutation(api.transactions.create, { contactId: await createTestContact(t, orgA), propertyAddress: "1 A St", type: "buyer" });
  const dealB = await b.mutation(api.transactions.create, { contactId: await createTestContact(t, orgB), propertyAddress: "9 B St", type: "seller" });
  const document = async (as: typeof a, transactionId: Id<"transactions">) => {
    const id = await as.mutation(api.documents.create, { transactionId, name: "Offer", category: "contract", url: "https://files.example.com/offer.pdf" });
    await as.mutation(api.documents.setStatus, { id, status: "signed" });
    return id;
  };
  const docA = await document(a, dealA);
  const docB = await document(b, dealB);
  const lines = () => t.run((ctx) => ctx.db.query("transactionDocumentEvents").take(100));
  return { t, a, docA, docB, lines };
}

it("clearing a workspace's demo data removes its documents' history, and only its own", async () => {
  vi.stubEnv("ENABLE_DEMO_TOOLS", "true");
  const { a, docA, docB, lines } = await setup();
  expect(new Set((await lines()).map((line) => line.documentId))).toEqual(new Set([docA, docB]));
  await a.mutation(api.seedTestData.clearOrgData, {});
  const left = await lines();
  expect(left).toHaveLength(2);
  expect(left.every((line) => line.documentId === docB)).toBe(true);
});

it("with the demo tools off, clearing is refused and no line goes", async () => {
  vi.stubEnv("ENABLE_DEMO_TOOLS", "false");
  const { a, lines } = await setup();
  await expect(a.mutation(api.seedTestData.clearOrgData, {})).rejects.toThrow("Demo tools are disabled");
  expect(await lines()).toHaveLength(4);
});
