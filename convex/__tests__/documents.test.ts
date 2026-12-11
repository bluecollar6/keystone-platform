import { describe, it, expect, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type * as Deals from "../lib/deals";
import { DEAL_MESSAGES, documentFileProblem, documentFileType, DOCUMENTS_MAX } from "../lib/deals";
import { createTestConvex, createTestOrg, createTestContact, makeIdentity } from "./helpers.test";

// One name that breaks inside, as a fault of ours would.
vi.mock("../lib/deals", async (original) => {
  const real = await original<typeof Deals>();
  const cleanDocumentName = (text: string) => {
    if (text === "break inside") throw new Error("inner words");
    return real.cleanDocumentName(text);
  };
  return { ...real, cleanDocumentName };
});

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

async function storeFile(t: ReturnType<typeof createTestConvex>, type: string, size = 10) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(size)], { type }));
    // convex-test does not record the upload's Content-Type; write it the way production would have.
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, {
      contentType: type,
    });
    return storageId;
  });
}

const exists = async (t: ReturnType<typeof createTestConvex>, id: Id<"_storage">) =>
  (await t.run((ctx) => ctx.db.system.get("_storage", id))) !== null;

const link = (transactionId: Id<"transactions">) => ({ transactionId, name: "Contract.pdf", url: "https://example.com/contract", category: "contract" as const });
const upload = (transactionId: Id<"transactions">, storageId: Id<"_storage">) => ({ transactionId, name: "Contract.pdf", storageId, category: "contract" as const });

describe("deal documents: only a fresh upload that belongs to nothing can be kept", () => {
  it("will not keep another workspace's photo, logo or film as a deal document, and deletes none of them", async () => {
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
      expect(await asA.mutation(api.documents.addFile, upload(transactionId, taken))).toEqual({ ok: false, message: "That file is already in use. Choose it again." });
      expect(await exists(t, taken)).toBe(true);
    }
    expect(await asA.query(api.documents.listByTransaction, { transactionId })).toEqual([]);
  });

  it("refuses a file that is not there, and the same upload twice without losing it", async () => {
    const { t, asA, transactionId } = await setup();
    const gone = await storeFile(t, "application/pdf");
    await t.run((ctx) => ctx.storage.delete(gone));
    expect(await asA.mutation(api.documents.addFile, upload(transactionId, gone))).toEqual({ ok: false, message: DEAL_MESSAGES.fileNotThere });

    const file = await storeFile(t, "application/pdf");
    expect(await asA.mutation(api.documents.addFile, upload(transactionId, file))).toEqual({ ok: true });
    expect(await asA.mutation(api.documents.addFile, upload(transactionId, file))).toMatchObject({ ok: false, message: DEAL_MESSAGES.fileInUse });
    expect(await exists(t, file)).toBe(true);
    expect(await asA.query(api.documents.listByTransaction, { transactionId })).toHaveLength(1);
  });

  it("an uploaded one is said to be one, with no storage id or address on any screen; a link keeps the address that was typed", async () => {
    const { t, asA, transactionId } = await setup();
    const file = await storeFile(t, "application/pdf");
    await asA.mutation(api.documents.addFile, upload(transactionId, file));
    await asA.mutation(api.documents.create, { ...link(transactionId), name: "Link.pdf", url: "https://drive.example.com/link" });
    const docs = await asA.query(api.documents.listByTransaction, { transactionId });
    expect(docs.find((d) => d.name === "Contract.pdf")).toMatchObject({ uploaded: true, url: "", size: 10 });
    expect(docs.find((d) => d.name === "Link.pdf")).toMatchObject({ uploaded: false, url: "https://drive.example.com/link" });
    expect(docs.find((d) => d.name === "Link.pdf")).not.toHaveProperty("size");
    const contactId = (await t.run((ctx) => ctx.db.get(transactionId)))!.contactId;
    const theirs = (await asA.query(api.transactions.forContact, { contactId, today: "2026-12-10" })).deals[0].documents;
    expect(theirs.map(({ name, uploaded, url }) => [name, uploaded, url])).toEqual([["Link.pdf", false, "https://drive.example.com/link"], ["Contract.pdf", true, ""]]);
    const address = await t.run((ctx) => ctx.storage.getUrl(file));
    const deal = await asA.query(api.transactions.get, { id: transactionId });
    for (const secret of [file, address!, "storageId"]) expect(JSON.stringify([docs, theirs, deal])).not.toContain(secret);
  });

  it("a refused upload is deleted, with the reason: the wrong kind, too large, empty", async () => {
    const { t, asA, transactionId } = await setup();
    const refused = async (type: string, size: number) => {
      const file = await storeFile(t, type, size);
      const answer = await asA.mutation(api.documents.addFile, upload(transactionId, file));
      expect(await exists(t, file)).toBe(false);
      return answer.ok ? "kept" : answer.message;
    };
    expect(await refused("text/html", 10)).toBe(DEAL_MESSAGES.fileType);
    expect(await refused("image/svg+xml", 10)).toBe(DEAL_MESSAGES.fileType);
    expect(await refused("application/pdf", 20 * 1024 * 1024 + 1)).toBe("That file is larger than 20 MB. Make it smaller, or add a link to it instead.");
    expect(await refused("application/pdf", 0)).toBe(DEAL_MESSAGES.fileEmpty);
    expect(await asA.query(api.documents.listByTransaction, { transactionId })).toEqual([]);
  });

  it("a refused upload is deleted, with the reason: no name, a bad signing page, a full deal, a deal that is gone or another workspace's", async () => {
    const { t, orgA, asA, asB, transactionId } = await setup();
    const refused = async (more: object, who = asA) => {
      const file = await storeFile(t, "application/pdf");
      const answer = await who.mutation(api.documents.addFile, { ...upload(transactionId, file), ...more });
      expect(await exists(t, file)).toBe(false);
      return answer.ok ? "kept" : answer.message;
    };
    expect(await refused({ name: " " })).toBe(DEAL_MESSAGES.documentNameMissing);
    expect(await refused({ externalSignUrl: "javascript:alert(1)" })).toBe(DEAL_MESSAGES.link);
    // A fault of ours is not put on the screen, and the file goes all the same.
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await refused({ name: "break inside" })).toBe("The file could not be kept. Try again in a minute.");
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    expect(await refused({}, asB)).toBe(DEAL_MESSAGES.notFound);
    await t.run(async (ctx) => {
      for (let n = 0; n < DOCUMENTS_MAX; n++) await ctx.db.insert("transactionDocuments", { ...link(transactionId), organizationId: orgA, uploadedAt: n });
    });
    expect(await refused({})).toBe(DEAL_MESSAGES.documentsFull);
    await asA.mutation(api.transactions.remove, { id: transactionId });
    expect(await refused({})).toBe(DEAL_MESSAGES.notFound);
  });

  it("removing a document deletes its own file and nothing else", async () => {
    const { t, orgA, asA, transactionId } = await setup();
    const file = await storeFile(t, "application/pdf");
    await asA.mutation(api.documents.addFile, upload(transactionId, file));
    const [{ _id: withFile }] = await asA.query(api.documents.listByTransaction, { transactionId });
    const linkOnly = await asA.mutation(api.documents.create, link(transactionId));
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
      await ctx.db.insert("transactionDocuments", { ...link(transactionId), storageId: photo, organizationId: orgA, uploadedAt: 1 }),
      await ctx.db.insert("transactionDocuments", { ...link(transactionId), storageId: film, organizationId: orgA, uploadedAt: 1 }),
    ]);
    await asA.mutation(api.documents.remove, { id: old });
    await asA.mutation(api.documents.remove, { id: oldFilm });
    expect(await exists(t, photo)).toBe(true);
    expect(await exists(t, film)).toBe(true);
  });

  it("keeps each workspace to its own documents and needs someone who may change them", async () => {
    const { t, orgA, asA, asB, transactionId } = await setup();
    const file = await storeFile(t, "application/pdf");
    await asA.mutation(api.documents.addFile, upload(transactionId, file));
    const [{ _id: id }] = await asA.query(api.documents.listByTransaction, { transactionId });
    await expect(asB.mutation(api.documents.remove, { id })).rejects.toThrow("Document not found");
    expect(await asB.query(api.documents.listByTransaction, { transactionId })).toEqual([]);
    expect(await exists(t, file)).toBe(true);
    await expect(t.mutation(api.documents.generateUploadUrl, {})).rejects.toThrow();
    expect(typeof (await asA.mutation(api.documents.generateUploadUrl, {}))).toBe("string");

    await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_looks", role: "assistant", name: "L", email: "l@example.test", createdAt: 1 }));
    const looks = t.withIdentity(makeIdentity("org_a", "user_looks"));
    const theirs = await storeFile(t, "application/pdf");
    await expect(looks.mutation(api.documents.generateUploadUrl, {})).rejects.toThrow();
    await expect(looks.mutation(api.documents.addFile, upload(transactionId, theirs))).rejects.toThrow();
    expect(await looks.query(api.documents.listByTransaction, { transactionId })).toHaveLength(1);
  });

  it("knows a file by what the browser says, or by its name when the browser does not know", () => {
    expect(documentFileType("a.pdf", "application/pdf")).toBe("application/pdf");
    expect(documentFileType("Scan 1.JPEG", "")).toBe("image/jpeg");
    expect(documentFileType("a.pdf", "application/octet-stream")).toBe("application/pdf");
    expect(documentFileType("a.pdf", "application/x-pdf")).toBe("application/pdf");
    expect(documentFileType("page.html", "text/html")).toBe("text/html");
    for (const [name, type] of [["offer.docx", ""], ["constructor", ""], ["pdf.exe", ""]]) expect(documentFileProblem(documentFileType(name, type), 10)).toBe(DEAL_MESSAGES.fileType);
    expect(documentFileProblem("application/pdf", 20 * 1024 * 1024)).toBeNull();
  });
});
