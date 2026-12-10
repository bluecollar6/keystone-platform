import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

type T = ReturnType<typeof createTestConvex>;

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return { t, orgA, asA: t.withIdentity(makeIdentity("org_a")), asB: t.withIdentity(makeIdentity("org_b", "user_b")) };
}

/** A stored file. convex-test does not record the upload's type, so it is written onto the row as production would. */
async function store(t: T, type = "image/jpeg", bytes = 10) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, { contentType: type });
    return storageId;
  });
}
const exists = (t: T, id: string) => t.run(async (ctx) => (await ctx.db.system.get("_storage", id as never)) !== null);
const photosOf = (t: T, propertyId: Id<"properties">) =>
  t.run((ctx) => ctx.db.query("propertyPhotos").withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId)).collect());

const READING = {
  roomType: "Kitchen", isExterior: false, fixedFeatures: [], materials: [], furniture: [], palette: [], light: "bright",
  exits: [], appeal: "hero" as const, sceneDescription: "A kitchen.", model: "m", readAt: 1, costUsd: 0.04,
};

/** A property with two photos, each with a reduced copy; the first one read. */
async function withTwoPhotos(t: T, as: ReturnType<T["withIdentity"]>) {
  const propertyId = await as.mutation(api.properties.create, { address: "1 A St" });
  const files = [await store(t), await store(t)];
  const smalls = [await store(t), await store(t)];
  await as.mutation(api.properties.addPhotos, { propertyId, storageIds: files, smallStorageIds: smalls });
  const rows = await photosOf(t, propertyId);
  await t.run(async (ctx) => {
    await ctx.db.patch(rows[0]._id, { reading: READING });
    await ctx.db.patch(propertyId, { photosReadCount: 1 });
  });
  return { propertyId, files, smalls, oldPhotoIds: rows.map((row) => row._id) };
}

describe("replacing all of a property's photos", () => {
  it("swaps every photo in one step, in the order given, with the first as the cover", async () => {
    const { t, asA } = await setup();
    const { propertyId, files, smalls, oldPhotoIds } = await withTwoPhotos(t, asA);
    const fresh = [await store(t), await store(t), await store(t)];
    const freshSmall = [await store(t), null, await store(t)];
    const result = await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: fresh, smallStorageIds: freshSmall,
    });
    expect(result).toEqual({ ok: true, removed: 2, added: 3 });
    const rows = await photosOf(t, propertyId);
    expect(rows.map((row) => [row.position, row.storageId, row.smallStorageId ?? null])).toEqual([
      [0, fresh[0], freshSmall[0]], [1, fresh[1], null], [2, fresh[2], freshSmall[2]],
    ]);
    expect(rows.every((row) => !row.reading)).toBe(true);
    const got = await asA.query(api.properties.get, { id: propertyId });
    expect(got?.property).toMatchObject({ photoCount: 3, photosReadCount: 0 });
    expect(got?.assistant.unreadPhotos).toBe(3);
    for (const id of [...files, ...smalls]) expect(await exists(t, id)).toBe(false);
    for (const id of [...fresh, freshSmall[0]!, freshSmall[2]!]) expect(await exists(t, id)).toBe(true);
  });

  it("leaves the flyer, description, posts, rights record and spend exactly as they were", async () => {
    const { t, asA } = await setup();
    const { propertyId, oldPhotoIds } = await withTwoPhotos(t, asA);
    await t.run((ctx) => ctx.db.patch(propertyId, {
      flyer: { photoIds: [oldPhotoIds[1]], headline: "Lakeview", updatedAt: 5 },
      headline: "Pool home", description: "A pool home.", sellingPoints: ["Pool"],
      descriptionDraft: { headline: "h", description: "d", sellingPoints: [], generatedAt: 1, model: "m" },
      socialPosts: { occasion: "just_listed", facebook: "f", instagram: "i", short: "s", generatedAt: 2 },
      photoRights: { at: 3, clerkUserId: "user_test_default", source: "pasted page" },
      aiSpendUsd: 1.25,
    }));
    const before = await t.run((ctx) => ctx.db.get(propertyId));
    await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [await store(t)], smallStorageIds: [null],
    });
    const after = await t.run((ctx) => ctx.db.get(propertyId));
    for (const key of ["flyer", "headline", "description", "sellingPoints", "descriptionDraft", "socialPosts", "photoRights", "aiSpendUsd"] as const) {
      expect(after?.[key]).toEqual(before?.[key]);
    }
  });

  it("changes nothing when one new file is not an image, and throws the new picture away", async () => {
    const { t, asA } = await setup();
    const { propertyId, files, smalls, oldPhotoIds } = await withTwoPhotos(t, asA);
    const image = await store(t);
    const pdf = await store(t, "application/pdf");
    const result = await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [image, pdf], smallStorageIds: [null, null],
    });
    expect(result).toEqual({ ok: false, message: expect.stringContaining("Only image files") });
    expect(result.ok === false && result.message).toContain("Nothing was changed");
    expect((await photosOf(t, propertyId)).map((row) => row._id)).toEqual(oldPhotoIds);
    for (const id of [...files, ...smalls]) expect(await exists(t, id)).toBe(true);
    expect(await exists(t, image)).toBe(false);
    // Only pictures are ever deleted: the PDF is left alone.
    expect(await exists(t, pdf)).toBe(true);
  });

  it("is refused while the property has a promo video in any state, saying which", async () => {
    const { t, asA } = await setup();
    const { propertyId, oldPhotoIds } = await withTwoPhotos(t, asA);
    const base = { slug: "x", phase: "making" as const, run: 1, photosTotal: 2, photosSent: 2, photosAdded: 2, updatedAt: 1 };
    for (const [state, words] of [
      ["ready", "promo video was made from these photos"], ["making", "is being made"], ["sending", "is being made"],
      ["planned", "has been planned"], ["planning", "has been planned"], ["stopped", "was started"],
    ] as const) {
      await t.run((ctx) => ctx.db.patch(propertyId, { video: { ...base, state } }));
      const fresh = await store(t);
      expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
        propertyId, oldPhotoIds, storageIds: [fresh], smallStorageIds: [null],
      })).toEqual({ ok: false, message: expect.stringContaining(words) });
      expect(await exists(t, fresh)).toBe(false);
      expect(await asA.mutation(api.propertyPhotoReplace.generateUploadUrl, { propertyId })).toEqual({
        ok: false, message: expect.stringContaining(words),
      });
      expect((await photosOf(t, propertyId)).map((row) => row._id)).toEqual(oldPhotoIds);
    }
  });

  it("changes nothing when the photos changed while the new ones were uploading", async () => {
    const { t, asA } = await setup();
    const { propertyId, files, oldPhotoIds } = await withTwoPhotos(t, asA);
    const other = await withTwoPhotos(t, asA);
    // Missing one the property has, or naming one it does not.
    for (const stale of [[oldPhotoIds[0]], [...oldPhotoIds, other.oldPhotoIds[0]]]) {
      const fresh = await store(t);
      expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
        propertyId, oldPhotoIds: stale, storageIds: [fresh], smallStorageIds: [null],
      })).toEqual({ ok: false, message: expect.stringContaining("changed while the new ones were uploading") });
      expect(await exists(t, fresh)).toBe(false);
    }
    // A teammate added a photo meanwhile: the set the agent saw is out of date.
    await asA.mutation(api.properties.addPhotos, { propertyId, storageIds: [await store(t)] });
    expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [await store(t)], smallStorageIds: [null],
    })).toMatchObject({ ok: false });
    expect(await photosOf(t, propertyId)).toHaveLength(3);
    for (const id of files) expect(await exists(t, id)).toBe(true);
  });

  it("will not take another workspace's photo as a new one, and does not delete it", async () => {
    const { t, asA, asB } = await setup();
    const { propertyId, oldPhotoIds } = await withTwoPhotos(t, asA);
    const theirs = await asB.mutation(api.properties.create, { address: "9 B St" });
    const theirFile = await store(t);
    await asB.mutation(api.properties.addPhotos, { propertyId: theirs, storageIds: [theirFile] });
    expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [theirFile], smallStorageIds: [null],
    })).toEqual({ ok: false, message: expect.stringContaining("already in use") });
    expect(await exists(t, theirFile)).toBe(true);
    expect(await photosOf(t, theirs)).toHaveLength(1);
    expect(await photosOf(t, propertyId)).toHaveLength(2);
  });

  it("needs between one and sixty photos", async () => {
    const { t, asA } = await setup();
    const { propertyId, oldPhotoIds } = await withTwoPhotos(t, asA);
    expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [], smallStorageIds: [],
    })).toEqual({ ok: false, message: "Choose at least one photo." });
    const many = await Promise.all(Array.from({ length: 61 }, () => store(t)));
    expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: many, smallStorageIds: many.map(() => null),
    })).toEqual({ ok: false, message: expect.stringContaining("up to 60 photos") });
    expect(await exists(t, many[0])).toBe(false);
    expect(await photosOf(t, propertyId)).toHaveLength(2);
  });

  it("throws away only loose pictures: never an attached photo, copy, logo, film, video or other file", async () => {
    const { t, orgA, asA, asB } = await setup();
    const { propertyId, files, smalls } = await withTwoPhotos(t, asA);
    const theirs = await asB.mutation(api.properties.create, { address: "9 B St" });
    const theirFile = await store(t);
    await asB.mutation(api.properties.addPhotos, { propertyId: theirs, storageIds: [theirFile] });
    const logo = await store(t, "image/png");
    await t.run((ctx) => ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", logoStorageId: logo, updatedAt: 1 }));
    const film = await store(t, "video/mp4");
    const other = await asA.mutation(api.properties.create, { address: "2 B St" });
    const base = { slug: "y", state: "ready" as const, phase: "making" as const, run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1 };
    await t.run((ctx) => ctx.db.patch(other, { video: { ...base, filmStorageId: film } }));
    const looseVideo = await store(t, "video/mp4");
    const looseImage = await store(t);
    const loosePdf = await store(t, "application/pdf");

    await asA.mutation(api.propertyPhotoReplace.discardUploads, {
      propertyId, storageIds: [looseImage, loosePdf, files[0], smalls[0], theirFile, logo, film, looseVideo],
    });
    expect(await exists(t, looseImage)).toBe(false);
    for (const kept of [files[0], smalls[0], theirFile, logo, film, looseVideo, loosePdf]) expect(await exists(t, kept)).toBe(true);
  });

  it("keeps each workspace to its own property, and needs someone who may change it", async () => {
    const { t, orgA, asA, asB } = await setup();
    const { propertyId, oldPhotoIds } = await withTwoPhotos(t, asA);
    const fresh = await store(t);
    await expect(asB.mutation(api.propertyPhotoReplace.generateUploadUrl, { propertyId })).rejects.toThrow("Property not found");
    await expect(asB.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [fresh], smallStorageIds: [null],
    })).rejects.toThrow("Property not found");
    await expect(asB.mutation(api.propertyPhotoReplace.discardUploads, { propertyId, storageIds: [fresh] })).rejects.toThrow("Property not found");
    await expect(t.mutation(api.propertyPhotoReplace.generateUploadUrl, { propertyId })).rejects.toThrow();

    await t.run((ctx) => ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    }));
    const asHelper = t.withIdentity(makeIdentity("org_a", "user_helper"));
    await expect(asHelper.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [fresh], smallStorageIds: [null],
    })).rejects.toThrow("but not change it");
    await expect(asHelper.mutation(api.propertyPhotoReplace.generateUploadUrl, { propertyId })).rejects.toThrow("but not change it");

    expect((await photosOf(t, propertyId)).map((row) => row._id)).toEqual(oldPhotoIds);
    expect(await exists(t, fresh)).toBe(true);
  });

  it("can give a full property a new set", async () => {
    const { t, asA } = await setup();
    const propertyId = await asA.mutation(api.properties.create, { address: "1 A St" });
    const full = await Promise.all(Array.from({ length: 60 }, () => store(t)));
    await asA.mutation(api.properties.addPhotos, { propertyId, storageIds: full });
    await expect(asA.mutation(api.properties.generatePhotoUploadUrl, { propertyId })).rejects.toThrow("up to 60");
    expect(await asA.mutation(api.propertyPhotoReplace.generateUploadUrl, { propertyId })).toMatchObject({ ok: true });
    const oldPhotoIds = (await photosOf(t, propertyId)).map((row) => row._id);
    expect(await asA.mutation(api.propertyPhotoReplace.replaceAll, {
      propertyId, oldPhotoIds, storageIds: [await store(t)], smallStorageIds: [null],
    })).toEqual({ ok: true, removed: 60, added: 1 });
  });
});
