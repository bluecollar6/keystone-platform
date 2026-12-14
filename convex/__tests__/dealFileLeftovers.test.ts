import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import crons from "../crons";
import { UPLOADS_NOTED_PER_HOUR, UPLOADS_WAITING_MAX } from "../documents";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const HOUR = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T10:00:00Z"));
});
afterEach(() => void vi.useRealTimers());

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    for (const [clerkUserId, role] of [["user_two", "agent"], ["user_looks", "assistant"]]) {
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId, role: role as "agent", name: clerkUserId, email: `${clerkUserId}@example.test`, createdAt: 1 });
    }
  });
  const a = t.withIdentity(makeIdentity("org_a"));
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const deal = await a.mutation(api.transactions.create, { contactId, propertyAddress: "1 A St", type: "buyer" });
  /** A file as it arrives from a browser, now. */
  const arrive = (type = "application/pdf") =>
    t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(["the contract"], { type }));
      // convex-test does not record the upload's Content-Type; write it the way production would have.
      await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(id, { contentType: type });
      return id;
    });
  const there = (id: Id<"_storage">) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null);
  const waiting = () => t.run(async (ctx) => (await ctx.db.query("pendingDocumentFiles").collect()).map((row) => row.storageId));
  const later = async (hours: number) => {
    vi.setSystemTime(Date.now() + hours * HOUR);
    await t.mutation(internal.documents.clearUnkeptFiles, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  };
  const keep = (storageId: Id<"_storage">) =>
    a.mutation(api.documents.addFile, { transactionId: deal, name: "Signed contract", category: "contract", storageId });
  return {
    t, orgA, orgB, a, deal, arrive, there, waiting, later, keep,
    two: t.withIdentity(makeIdentity("org_a", "user_two")),
    looks: t.withIdentity(makeIdentity("org_a", "user_looks")),
    b: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

describe("a deal document's file that arrived and was never kept", () => {
  it("is cleared away a day after it arrived, and not before", async () => {
    const s = await setup();
    const file = await s.arrive();
    expect(await s.a.mutation(api.documents.noteUpload, { storageId: file })).toBeNull();
    expect(await s.waiting()).toEqual([file]);
    await s.later(23);
    expect(await s.there(file)).toBe(true);
    await s.later(2);
    expect(await s.there(file)).toBe(false);
    expect(await s.waiting()).toEqual([]);
  });

  it("kept, or refused and deleted by addFile, it no longer waits, and one kept stays", async () => {
    const s = await setup();
    const kept = await s.arrive();
    const refused = await s.arrive("application/zip");
    for (const file of [kept, refused]) await s.a.mutation(api.documents.noteUpload, { storageId: file });
    expect(await s.keep(kept)).toEqual({ ok: true });
    expect((await s.keep(refused)).ok).toBe(false);
    expect(await s.waiting()).toEqual([]);
    await s.later(25);
    expect([await s.there(kept), await s.there(refused)]).toEqual([true, false]);
  });

  it("is left when anything uses it by then, or it is a video; only its note goes", async () => {
    const s = await setup();
    const [document, logo, photo] = [await s.arrive(), await s.arrive("image/png"), await s.arrive("image/jpeg")];
    for (const file of [document, logo, photo]) await s.a.mutation(api.documents.noteUpload, { storageId: file });
    const video = await s.arrive("video/mp4");
    await s.t.run(async (ctx) => {
      await ctx.db.insert("pendingDocumentFiles", { organizationId: s.orgA, storageId: video, createdAt: Date.now() });
      await ctx.db.insert("transactionDocuments", { organizationId: s.orgA, transactionId: s.deal, name: "x", url: "", storageId: document, category: "other", uploadedAt: 1 });
      await ctx.db.insert("agentStyles", { organizationId: s.orgA, clerkUserId: "user_a", logoStorageId: logo, updatedAt: 1 });
      const propertyId = await ctx.db.insert("properties", { organizationId: s.orgA, address: "7 Egret Ct", stage: "live", stageChangedAt: 1, photoCount: 1, photosReadCount: 0, createdAt: 1 } as never);
      await ctx.db.insert("propertyPhotos", { organizationId: s.orgA, propertyId, storageId: photo, position: 0, createdAt: 1 } as never);
    });
    await s.later(25);
    for (const file of [document, logo, photo, video]) expect(await s.there(file)).toBe(true);
    expect(await s.waiting()).toEqual([]);
  });

  it("is noted only when it has just arrived, is attached to nothing, is no video and is not noted yet, and says nothing either way", async () => {
    const s = await setup();
    const old = await s.arrive();
    vi.setSystemTime(Date.now() + 31 * 60_000);
    const video = await s.arrive("video/mp4");
    const used = await s.arrive();
    const fresh = await s.arrive();
    await s.t.run((ctx) => ctx.db.insert("transactionDocuments", { organizationId: s.orgA, transactionId: s.deal, name: "x", url: "", storageId: used, category: "other", uploadedAt: 1 }));
    for (const file of [old, video, used, fresh, fresh]) expect(await s.a.mutation(api.documents.noteUpload, { storageId: file })).toBeNull();
    expect(await s.waiting()).toEqual([fresh]);
    // Someone who can only look is refused, as by addFile; another workspace notes in its own name only.
    await expect(s.looks.mutation(api.documents.noteUpload, { storageId: await s.arrive() })).rejects.toThrow();
    await s.b.mutation(api.documents.noteUpload, { storageId: used });
    expect(await s.waiting()).toEqual([fresh]);
    await s.later(25);
    expect([await s.there(old), await s.there(video), await s.there(used)]).toEqual([true, true, true]);
  });

  it("so many an hour per person, and so many waiting per workspace", async () => {
    const s = await setup();
    for (let n = 0; n <= UPLOADS_NOTED_PER_HOUR; n++) await s.a.mutation(api.documents.noteUpload, { storageId: await s.arrive() });
    expect(await s.waiting()).toHaveLength(UPLOADS_NOTED_PER_HOUR);
    // Someone else in the workspace is not held back by it.
    await s.two.mutation(api.documents.noteUpload, { storageId: await s.arrive() });
    expect(await s.waiting()).toHaveLength(UPLOADS_NOTED_PER_HOUR + 1);
    await s.t.run(async (ctx) => {
      for (let n = UPLOADS_NOTED_PER_HOUR + 1; n < UPLOADS_WAITING_MAX; n++) {
        await ctx.db.insert("pendingDocumentFiles", { organizationId: s.orgA, storageId: await ctx.storage.store(new Blob(["x"])), createdAt: Date.now() });
      }
    });
    await s.two.mutation(api.documents.noteUpload, { storageId: await s.arrive() });
    expect(await s.waiting()).toHaveLength(UPLOADS_WAITING_MAX);
  });

  it("is noted in the workspace of whoever noted it, and a full workspace holds back no other", async () => {
    const s = await setup();
    const [mine, theirs] = [await s.arrive(), await s.arrive()];
    await s.a.mutation(api.documents.noteUpload, { storageId: mine });
    await s.b.mutation(api.documents.noteUpload, { storageId: theirs });
    const rows = () => s.t.run(async (ctx) => await ctx.db.query("pendingDocumentFiles").collect());
    expect((await rows()).map((row) => [row.storageId, row.organizationId])).toEqual([[mine, s.orgA], [theirs, s.orgB]]);
    await s.t.run(async (ctx) => {
      for (let n = 1; n < UPLOADS_WAITING_MAX; n++) {
        await ctx.db.insert("pendingDocumentFiles", { organizationId: s.orgA, storageId: await ctx.storage.store(new Blob(["x"])), createdAt: Date.now() });
      }
    });
    await s.two.mutation(api.documents.noteUpload, { storageId: await s.arrive() });
    await s.b.mutation(api.documents.noteUpload, { storageId: await s.arrive() });
    const count = async (org: Id<"organizations">) => (await rows()).filter((row) => row.organizationId === org).length;
    expect([await count(s.orgA), await count(s.orgB)]).toEqual([UPLOADS_WAITING_MAX, 2]);
  });

  it("a headshot, a photo's small copy, a film and its poster are kept when the day is up", async () => {
    const s = await setup();
    // The film and poster as the video maker's files may come: with no video type, so only the in-use check keeps them.
    const kinds = ["headshot", "small", "film", "poster"] as const;
    const files = {} as Record<(typeof kinds)[number], Id<"_storage">>;
    for (const kind of kinds) {
      files[kind] = await s.arrive(kind === "headshot" || kind === "small" ? "image/jpeg" : "application/octet-stream");
      await s.a.mutation(api.documents.noteUpload, { storageId: files[kind] });
    }
    expect(await s.waiting()).toHaveLength(kinds.length);
    await s.t.run(async (ctx) => {
      const id = await ctx.db.insert("properties", {
        organizationId: s.orgA, address: "7 Egret Ct", stage: "live", stageChangedAt: 1, photoCount: 1, photosReadCount: 0, createdAt: 1,
        video: { slug: "x", state: "ready", phase: "making", run: 1, photosTotal: 0, photosSent: 0, photosAdded: 0, filmStorageId: files.film, posterStorageId: files.poster, updatedAt: 1 },
      } as never);
      await ctx.db.insert("propertyPhotos", { organizationId: s.orgA, propertyId: id, storageId: await ctx.storage.store(new Blob(["p"])), smallStorageId: files.small, position: 0, createdAt: 1 } as never);
      await ctx.db.insert("agentStyles", { organizationId: s.orgA, clerkUserId: "user_a", headshotStorageId: files.headshot, updatedAt: 1 });
    });
    await s.later(25);
    for (const kind of kinds) expect([kind, await s.there(files[kind])]).toEqual([kind, true]);
    expect(await s.waiting()).toEqual([]);
  });

  it("is cleared so many at a time, the oldest first, and every one in the end", async () => {
    const s = await setup();
    const files = await s.t.run(async (ctx) => {
      const ids: Id<"_storage">[] = [];
      for (let n = 0; n < 250; n++) {
        const id = await ctx.storage.store(new Blob(["x"]));
        await ctx.db.insert("pendingDocumentFiles", { organizationId: s.orgA, storageId: id, createdAt: Date.now() + n });
        ids.push(id);
      }
      return ids;
    });
    vi.setSystemTime(Date.now() + 25 * HOUR);
    await s.t.mutation(internal.documents.clearUnkeptFiles, {});
    expect(await s.waiting()).toEqual(files.slice(100));
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await s.waiting()).toEqual([]);
    for (const file of [files[0], files[249]]) expect(await s.there(file)).toBe(false);
  });

  it("is not cleared by anything until the owner switches it on", () => {
    expect(JSON.stringify(crons.crons)).not.toContain("clearUnkeptFiles");
  });
});
