import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, createTestContact, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const transactionId = await asA.mutation(api.transactions.create, { contactId, propertyAddress: "1 A St", type: "buyer" });
  return { t, orgA, orgB, asA, asB, transactionId };
}

async function storeFile(t: ReturnType<typeof createTestConvex>, type: string) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(10)], { type }));
    // convex-test does not record the upload's Content-Type; write it the way production would have.
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, {
      contentType: type,
    });
    return storageId;
  });
}

const exists = async (t: ReturnType<typeof createTestConvex>, id: Id<"_storage">) =>
  (await t.run((ctx) => ctx.db.system.get("_storage", id))) !== null;

const doc = (transactionId: Id<"transactions">, storageId?: string) => ({
  transactionId,
  name: "Contract.pdf",
  url: "https://example.com/what-the-browser-said.pdf",
  category: "contract" as const,
  ...(storageId === undefined ? {} : { storageId }),
});

describe("deal documents: only a workspace's own fresh upload can be recorded", () => {
  it("will not record another workspace's photo, logo or film as a deal document, and deletes none of them", async () => {
    const { t, orgB, asA, asB, transactionId } = await setup();
    const house = await asB.mutation(api.properties.create, { address: "2 B St" });
    const photo = await storeFile(t, "image/jpeg");
    await asB.mutation(api.properties.addPhotos, { propertyId: house, storageIds: [photo] });
    const logo = await storeFile(t, "image/png");
    const film = await storeFile(t, "video/mp4");
    await t.run(async (ctx) => {
      await ctx.db.insert("agentStyles", { organizationId: orgB, clerkUserId: "user_b", logoStorageId: logo, updatedAt: 1 });
      await ctx.db.patch(house, {
        video: { slug: "b", state: "ready", phase: "making", run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1, filmStorageId: film },
      });
    });

    for (const taken of [photo, logo, film]) {
      await expect(asA.mutation(api.documents.create, doc(transactionId, taken))).rejects.toThrow("That file is already in use");
      expect(await exists(t, taken)).toBe(true);
    }
    expect(await asA.query(api.documents.listByTransaction, { transactionId })).toEqual([]);
  });

  it("refuses a made-up id and a file that is not there, and the same upload twice", async () => {
    const { t, asA, transactionId } = await setup();
    await expect(asA.mutation(api.documents.create, doc(transactionId, "not-a-file"))).rejects.toThrow("That is not an uploaded file");
    const gone = await storeFile(t, "application/pdf");
    await t.run((ctx) => ctx.storage.delete(gone));
    await expect(asA.mutation(api.documents.create, doc(transactionId, gone))).rejects.toThrow("The file did not finish uploading");

    const file = await storeFile(t, "application/pdf");
    await asA.mutation(api.documents.create, doc(transactionId, file));
    await expect(asA.mutation(api.documents.create, doc(transactionId, file))).rejects.toThrow("That file is already in use");
  });

  it("records a genuine upload, opens it from its own file, and keeps a typed link as typed", async () => {
    const { t, asA, transactionId } = await setup();
    const file = await storeFile(t, "application/pdf");
    await asA.mutation(api.documents.create, doc(transactionId, file));
    await asA.mutation(api.documents.create, { ...doc(transactionId), name: "Link.pdf", url: "https://drive.example.com/link" });
    const docs = await asA.query(api.documents.listByTransaction, { transactionId });
    const uploaded = docs.find((d) => d.name === "Contract.pdf");
    const typed = docs.find((d) => d.name === "Link.pdf");
    const stored = await t.run((ctx) => ctx.storage.getUrl(file));
    expect(uploaded?.storageId).toBe(file);
    expect(uploaded?.url).toBe(stored);
    expect(uploaded?.url).not.toBe("https://example.com/what-the-browser-said.pdf");
    expect(typed?.url).toBe("https://drive.example.com/link");
  });

  it("removing a document deletes its own file and nothing else", async () => {
    const { t, orgA, asA, transactionId } = await setup();
    const file = await storeFile(t, "application/pdf");
    const withFile = await asA.mutation(api.documents.create, doc(transactionId, file));
    const linkOnly = await asA.mutation(api.documents.create, doc(transactionId));
    const bystander = await storeFile(t, "application/pdf");

    await asA.mutation(api.documents.remove, { id: withFile });
    expect(await exists(t, file)).toBe(false);
    await asA.mutation(api.documents.remove, { id: linkOnly });
    expect(await exists(t, bystander)).toBe(true);

    // A row recorded before this check existed, pointing at a property's photo: the photo is kept.
    const house = await asA.mutation(api.properties.create, { address: "3 A St" });
    const photo = await storeFile(t, "image/jpeg");
    await asA.mutation(api.properties.addPhotos, { propertyId: house, storageIds: [photo] });
    const film = await storeFile(t, "video/mp4");
    const [old, oldFilm] = await t.run(async (ctx) => [
      await ctx.db.insert("transactionDocuments", { ...doc(transactionId, photo), organizationId: orgA, uploadedAt: 1 }),
      await ctx.db.insert("transactionDocuments", { ...doc(transactionId, film), organizationId: orgA, uploadedAt: 1 }),
    ]);
    await asA.mutation(api.documents.remove, { id: old });
    await asA.mutation(api.documents.remove, { id: oldFilm });
    expect(await exists(t, photo)).toBe(true);
    expect(await exists(t, film)).toBe(true);
  });

  it("keeps each workspace to its own documents and needs someone who may change them", async () => {
    const { t, asA, asB, transactionId } = await setup();
    const file = await storeFile(t, "application/pdf");
    const id = await asA.mutation(api.documents.create, doc(transactionId, file));
    await expect(asB.mutation(api.documents.remove, { id })).rejects.toThrow("Document not found");
    expect(await exists(t, file)).toBe(true);
    await expect(t.mutation(api.documents.generateUploadUrl, {})).rejects.toThrow();
    expect(typeof (await asA.mutation(api.documents.generateUploadUrl, {}))).toBe("string");
  });
});
