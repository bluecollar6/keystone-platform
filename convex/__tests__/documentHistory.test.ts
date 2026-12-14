import { describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { DOCUMENT_STATUS_WORDS, NO_DOCUMENT_STATUS } from "../lib/deals";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * A deal document's record: a status the agent sets (Draft, Sent for signature, Signed, Final, or none yet), and a
 * history the app cannot edit: who added, renamed, recategorised, linked, set the status of or removed it, and when.
 * Kept in the deal's own workspace, gone only with the deal. Nothing here opens or reads a document's file.
 */

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const bea = await createTestContact(t, orgB, { primaryName: "Bea B" });
  const deal = await a.mutation(api.transactions.create, { contactId: dana, propertyAddress: "1 A St", type: "buyer" });
  const dealB = await b.mutation(api.transactions.create, { contactId: bea, propertyAddress: "9 B St", type: "seller" });
  const doc = await a.mutation(api.documents.create, { transactionId: deal, name: "Offer", category: "contract", url: "https://files.example.com/offer.pdf" });
  return { t, orgA, orgB, a, b, deal, dealB, doc };
}
type Setup = Awaited<ReturnType<typeof setup>>;
type Viewer = Setup["a"];

const ALL = { numItems: 100, cursor: null };
const history = (s: Setup, doc: Id<"transactionDocuments"> = s.doc, as: Viewer = s.a, deal: Id<"transactions"> = s.deal) =>
  as.query(api.documents.history, { transactionId: deal, documentId: doc, paginationOpts: ALL }).then((page) => page.page);
/** A line as compared: what happened, from and to, by whom. */
const lines = async (s: Setup, doc?: Id<"transactionDocuments">) =>
  (await history(s, doc)).map((row) => [row.action, row.from ?? null, row.to ?? null, row.byName]);

describe("a deal document's record", () => {
  it("tells each change once, newest first, by who did it, and never a link's address", async () => {
    const s = await setup();
    await s.a.mutation(api.documents.update, { id: s.doc, name: "Offer, countered" });
    await s.a.mutation(api.documents.update, { id: s.doc, category: "disclosure" });
    await s.a.mutation(api.documents.update, { id: s.doc, externalSignUrl: "https://sign.example.com/abc" });
    await s.a.mutation(api.documents.update, { id: s.doc, externalSignUrl: "https://sign.example.com/def" });
    await s.a.mutation(api.documents.update, { id: s.doc, externalSignUrl: "" });
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "draft" });
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "signed" });
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: null });
    expect(await lines(s)).toEqual([
      ["status_changed", "signed", null, "Test User"],
      ["status_changed", "draft", "signed", "Test User"],
      ["status_changed", null, "draft", "Test User"],
      ["sign_link_removed", null, null, "Test User"],
      ["sign_link_changed", null, null, "Test User"],
      ["sign_link_added", null, null, "Test User"],
      ["category_changed", "contract", "disclosure", "Test User"],
      ["renamed", "Offer", "Offer, countered", "Test User"],
      ["added_link", null, null, "Test User"],
    ]);
    const rows = await history(s);
    expect(JSON.stringify(rows)).not.toMatch(/example\.com/);
    expect(rows.every((row, n) => n === 0 || row.at <= rows[n - 1].at)).toBe(true);
    expect(rows[0]).toMatchObject({ documentId: s.doc, documentName: "Offer, countered", documentCategory: "disclosure" });
  });

  it("an uploaded file is told as one, and a change that changes nothing tells nothing", async () => {
    const s = await setup();
    const storageId = await s.t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(["the contract"], { type: "application/pdf" }));
      // convex-test does not record the upload's Content-Type; write it the way production would have.
      await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(id, { contentType: "application/pdf" });
      return id;
    });
    expect(await s.a.mutation(api.documents.addFile, { transactionId: s.deal, name: "Signed contract", category: "contract", storageId })).toEqual({ ok: true });
    const [file] = (await s.a.query(api.documents.listByTransaction, { transactionId: s.deal })).filter((doc) => doc.uploaded);
    expect(await lines(s, file._id)).toEqual([["added_file", null, null, "Test User"]]);
    await s.a.mutation(api.documents.update, { id: s.doc, name: " Offer ", category: "contract", externalSignUrl: "" });
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "final" });
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "final" });
    expect((await lines(s)).map(([action]) => action)).toEqual(["status_changed", "added_link"]);
  });

  it("names a member by the name the workspace knows them by, kept as it was then", async () => {
    const s = await setup();
    const member = await s.t.run((ctx) =>
      ctx.db.insert("users", { organizationId: s.orgA, clerkUserId: "kim", role: "agent", email: "k@example.test", name: "Kim Agent", createdAt: 1 }),
    );
    const kim = s.t.withIdentity({ ...makeIdentity("org_a", "kim"), name: "K" });
    await kim.mutation(api.documents.setStatus, { id: s.doc, status: "draft" });
    await s.t.run((ctx) => ctx.db.patch(member, { name: "Kim Renamed" }));
    expect((await history(s))[0].byName).toBe("Kim Agent");
  });

  it("shows the status with each document, and none for one that never had one, as before", async () => {
    const s = await setup();
    const listed = async () => (await s.a.query(api.documents.listByTransaction, { transactionId: s.deal }))[0];
    expect((await listed()).status).toBeUndefined();
    expect(NO_DOCUMENT_STATUS).toBe("No status");
    expect(DOCUMENT_STATUS_WORDS).toEqual({ draft: "Draft", sent_for_signature: "Sent for signature", signed: "Signed", final: "Final" });
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "sent_for_signature" });
    expect((await listed()).status).toBe("sent_for_signature");
  });

  it("of one workspace is never read or changed from another, by the deal or by the document", async () => {
    const s = await setup();
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "signed" });
    expect(await history(s, s.doc, s.b)).toEqual([]);
    expect(await history(s, s.doc, s.b, s.dealB)).toEqual([]);
    await expect(s.b.mutation(api.documents.setStatus, { id: s.doc, status: "draft" })).rejects.toThrow("Document not found");
    await s.a.mutation(api.documents.remove, { id: s.doc });
    expect(await s.b.query(api.documents.removedDocuments, { transactionId: s.deal })).toEqual({ rows: [], more: false });
    // A's own lines are untouched by B's tries.
    expect((await lines(s)).map(([action]) => action)).toEqual(["removed", "status_changed", "added_link"]);
  });

  it("is read by someone who can only look, who cannot set a status", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.insert("users", { organizationId: s.orgA, clerkUserId: "looker", role: "assistant", email: "l@example.test", name: "L", createdAt: 1 }));
    const look = s.t.withIdentity(makeIdentity("org_a", "looker"));
    expect(await history(s, s.doc, look)).toHaveLength(1);
    await expect(look.mutation(api.documents.setStatus, { id: s.doc, status: "final" })).rejects.toThrow();
    expect((await s.a.query(api.documents.listByTransaction, { transactionId: s.deal }))[0].status).toBeUndefined();
  });

  it("of a document removed stays with its deal, listed under the removed ones with what it was then", async () => {
    const s = await setup();
    await s.a.mutation(api.documents.setStatus, { id: s.doc, status: "signed" });
    await s.a.mutation(api.documents.remove, { id: s.doc });
    const removed = await s.a.query(api.documents.removedDocuments, { transactionId: s.deal });
    expect(removed.more).toBe(false);
    expect(removed.rows).toMatchObject([
      { action: "removed", documentId: s.doc, documentName: "Offer", documentCategory: "contract", documentStatus: "signed", byName: "Test User" },
    ]);
    expect((await lines(s)).map(([action]) => action)).toEqual(["removed", "status_changed", "added_link"]);
    expect(await s.a.query(api.documents.listByTransaction, { transactionId: s.deal })).toEqual([]);
  });

  it("of a deal being deleted is not read, and no status is set there", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.patch(s.deal, { deletingAt: 1 }));
    expect(await history(s)).toEqual([]);
    expect(await s.a.query(api.documents.removedDocuments, { transactionId: s.deal })).toEqual({ rows: [], more: false });
    await expect(s.a.mutation(api.documents.setStatus, { id: s.doc, status: "final" })).rejects.toThrow("Document not found");
  });

  it("asked for by a document of another deal of the same workspace, reads nothing", async () => {
    const s = await setup();
    const dana = await createTestContact(s.t, s.orgA, { primaryName: "Other" });
    const other = await s.a.mutation(api.transactions.create, { contactId: dana, propertyAddress: "2 A St", type: "buyer" });
    expect(await history(s, s.doc, s.a, other)).toEqual([]);
  });

  it("is read a page at a time, newest first, to the oldest", async () => {
    const s = await setup();
    for (let n = 0; n < 12; n++) await s.a.mutation(api.documents.setStatus, { id: s.doc, status: n % 2 ? "draft" : "signed" });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page = await s.a.query(api.documents.history, { transactionId: s.deal, documentId: s.doc, paginationOpts: { numItems: 5, cursor } });
      seen.push(...page.page.map((row) => row.action));
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    expect(seen).toHaveLength(13);
    expect(seen.at(-1)).toBe("added_link");
  });

  it("goes with its deal when the deal is deleted, past one batch, and no other deal's goes with it", async () => {
    const s = await setup();
    const docB = await s.b.mutation(api.documents.create, { transactionId: s.dealB, name: "B's", category: "other", url: "https://b.example.com/x.pdf" });
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 450; n++) {
        await ctx.db.insert("transactionDocumentEvents", {
          organizationId: s.orgA,
          transactionId: s.deal,
          documentId: s.doc,
          documentName: "Offer",
          documentCategory: "contract",
          action: "status_changed",
          to: "draft",
          byUserId: "user_test_default",
          byName: "Test User",
          at: n,
        });
      }
    });
    await s.a.mutation(api.transactions.remove, { id: s.deal });
    vi.useFakeTimers();
    try {
      await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    const left = await s.t.run((ctx) => ctx.db.query("transactionDocumentEvents").take(1000));
    expect(left.map((row) => row.documentId)).toEqual([docB]);
  });
});
