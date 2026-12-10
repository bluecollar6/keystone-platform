import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

type T = ReturnType<typeof createTestConvex>;

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return {
    t,
    orgA,
    asA: t.withIdentity(makeIdentity("org_a")),
    asA2: t.withIdentity(makeIdentity("org_a", "user_a2")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

async function store(t: T) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, { contentType: "image/jpeg" });
    return storageId;
  });
}
const photosOf = (t: T, propertyId: Id<"properties">) =>
  t.run((ctx) => ctx.db.query("propertyPhotos").withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId)).collect());
const order = async (t: T, propertyId: Id<"properties">) => (await photosOf(t, propertyId)).map((row) => row._id);

const reading = (roomType: string, isExterior = false) => ({
  roomType, isExterior, fixedFeatures: [], materials: [], furniture: [], palette: [], light: "bright",
  exits: [], appeal: "supporting" as const, sceneDescription: "A room.", model: "m", readAt: 1, costUsd: 0.04,
});

/**
 * A property whose photos are named by their room (null = not read), in the order given.
 * Returns the photo ids by name.
 */
async function withPhotos(t: T, as: ReturnType<T["withIdentity"]>, rooms: [string, string | null, boolean?][]) {
  const propertyId = await as.mutation(api.properties.create, { address: "1 A St" });
  const files = await Promise.all(rooms.map(() => store(t)));
  await as.mutation(api.properties.addPhotos, { propertyId, storageIds: files });
  const rows = await photosOf(t, propertyId);
  const ids: Record<string, Id<"propertyPhotos">> = {};
  await t.run(async (ctx) => {
    for (const [index, [name, room, outside]] of rooms.entries()) {
      ids[name] = rows[index]._id;
      if (room) await ctx.db.patch(rows[index]._id, { reading: reading(room, outside ?? false) });
    }
  });
  return { propertyId, ids };
}

const JUMBLED: [string, string | null, boolean?][] = [
  ["pool", "pool and lanai", true],
  ["kitchen1", "kitchen"],
  ["unread1", null],
  ["guest", "guest bedroom"],
  ["front", "front exterior", true],
  ["air", "aerial view", true],
  ["primary", "primary bedroom"],
  ["dining", "dining room"],
  ["kitchen2", "kitchen"],
  ["office", "home office"],
  ["foyer", "foyer"],
  ["unread2", null],
  ["living", "great room"],
];
const WALKTHROUGH = ["front", "foyer", "living", "kitchen1", "kitchen2", "dining", "primary", "guest", "office", "pool", "air", "unread1", "unread2"];

describe("putting a property's photos in walkthrough order", () => {
  it("orders them the way a buyer walks through, keeps each group's order, and puts unread photos last", async () => {
    const { t, asA } = await setup();
    const { propertyId, ids } = await withPhotos(t, asA, JUMBLED);
    const before = await order(t, propertyId);
    expect(await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).toEqual({
      ok: true, changed: true, before, coverChanged: true, cover: ids.front, unread: 2,
    });
    const rows = await photosOf(t, propertyId);
    expect(rows.map((row) => row._id)).toEqual(WALKTHROUGH.map((name) => ids[name]));
    expect(rows.map((row) => row.position)).toEqual(rows.map((_, index) => index));
  });

  it("can keep the cover first", async () => {
    const { t, asA } = await setup();
    const { propertyId, ids } = await withPhotos(t, asA, JUMBLED);
    const result = await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: true });
    expect(result).toMatchObject({ ok: true, changed: true, coverChanged: false, cover: ids.pool });
    expect(await order(t, propertyId)).toEqual(["pool", ...WALKTHROUGH.filter((name) => name !== "pool")].map((name) => ids[name]));
  });

  it("follows the signed-in person's own usual order; a teammate with none gets the standard one", async () => {
    const { t, asA, asA2 } = await setup();
    await asA.mutation(api.personalize.save, { photoOrder: ["kitchen", "outside"] });
    const { propertyId, ids } = await withPhotos(t, asA, JUMBLED);
    await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false });
    expect((await order(t, propertyId)).slice(0, 4)).toEqual(["kitchen1", "kitchen2", "pool", "front"].map((name) => ids[name]));

    await t.run(async (ctx) => {
      await ctx.db.insert("users", { organizationId: (await ctx.db.get(propertyId))!.organizationId, clerkUserId: "user_a2", role: "agent", name: "Pat", email: "p@example.test", createdAt: 1 });
    });
    await asA2.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false });
    expect(await order(t, propertyId)).toEqual(WALKTHROUGH.map((name) => ids[name]));
  });

  it("is refused when no photo has been read, and changes nothing", async () => {
    const { t, asA } = await setup();
    const { propertyId } = await withPhotos(t, asA, [["a", null], ["b", null]]);
    const before = await order(t, propertyId);
    expect(await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).toEqual({
      ok: false, message: "None of these photos has been read yet, so they cannot be put in walkthrough order. Nothing was changed.",
    });
    expect(await order(t, propertyId)).toEqual(before);
  });

  it("writes nothing when the photos are already in order, even with gaps in their positions", async () => {
    const { t, asA } = await setup();
    const { propertyId } = await withPhotos(t, asA, [["front", "front exterior", true], ["kitchen", "kitchen"], ["pool", "pool", true]]);
    await t.run(async (ctx) => {
      const rows = await ctx.db.query("propertyPhotos").withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId)).collect();
      for (const [index, row] of rows.entries()) await ctx.db.patch(row._id, { position: index * 5 });
    });
    const before = await photosOf(t, propertyId);
    expect(await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).toMatchObject({
      ok: true, changed: false, coverChanged: false, unread: 0,
    });
    expect(await photosOf(t, propertyId)).toEqual(before);
  });

  it("waits while a promo video's photos are being sent, and otherwise leaves the video exactly as it was", async () => {
    const { t, asA } = await setup();
    const { propertyId, ids } = await withPhotos(t, asA, JUMBLED);
    const base = { slug: "x", phase: "sending" as const, run: 1, photosTotal: 13, photosAdded: 13, updatedAt: 1 };
    const before = await order(t, propertyId);
    for (const [state, photosSent, words] of [
      ["sending", 4, "being sent to the video maker in the order they are in, so walkthrough order has to wait"],
      ["stopped", 6, "stopped part way through sending these photos, so walkthrough order is not offered"],
    ] as const) {
      await t.run((ctx) => ctx.db.patch(propertyId, { video: { ...base, state, photosSent } }));
      for (const result of [
        await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false }),
        await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: before }),
      ]) {
        expect(result).toEqual({ ok: false, message: expect.stringMatching(new RegExp(`${words}.* Nothing was changed\\.$`)) });
      }
      expect(await order(t, propertyId)).toEqual(before);
    }
    for (const state of ["ready", "planned"] as const) {
      await t.run((ctx) => ctx.db.patch(propertyId, { video: { ...base, state, photosSent: 13, photoIds: before.map(String) } as never }));
      const property = await t.run((ctx) => ctx.db.get(propertyId));
      expect(await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).toMatchObject({ ok: true });
      expect(await t.run((ctx) => ctx.db.get(propertyId))).toEqual(property);
      expect(await order(t, propertyId)).toEqual(WALKTHROUGH.map((name) => ids[name]));
      await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: before });
    }
  });

  it("leaves the flyer, description, posts, rights record and spend exactly as they were", async () => {
    const { t, asA } = await setup();
    const { propertyId, ids } = await withPhotos(t, asA, JUMBLED);
    await t.run((ctx) => ctx.db.patch(propertyId, {
      flyer: { photoIds: [ids.kitchen1], headline: "Lakeview", updatedAt: 5 },
      headline: "Pool home", description: "A pool home.", sellingPoints: ["Pool"],
      descriptionDraft: { headline: "h", description: "d", sellingPoints: [], generatedAt: 1, model: "m" },
      socialPosts: { occasion: "just_listed", facebook: "f", instagram: "i", short: "s", generatedAt: 2 },
      photoRights: { at: 3, clerkUserId: "user_test_default", source: "pasted page" },
      aiSpendUsd: 1.25,
    }));
    const property = await t.run((ctx) => ctx.db.get(propertyId));
    const photos = await photosOf(t, propertyId);
    await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false });
    expect(await t.run((ctx) => ctx.db.get(propertyId))).toEqual(property);
    // Only the positions moved: each photo is otherwise the same.
    const after = new Map((await photosOf(t, propertyId)).map((row) => [row._id, row]));
    for (const photo of photos) expect({ ...after.get(photo._id), position: photo.position }).toEqual(photo);
  });

  it("puts back the exact previous order, but not once the photos have changed", async () => {
    const { t, asA } = await setup();
    const { propertyId } = await withPhotos(t, asA, JUMBLED);
    const before = await order(t, propertyId);
    const result = await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false });
    if (!result.ok) throw new Error("expected ok");
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: result.before })).toEqual({ ok: true });
    expect(await order(t, propertyId)).toEqual(before);
    const ordered = await asA.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false });
    const walked = await order(t, propertyId);

    const refused = { ok: false, message: "The photos changed since, so the previous order cannot be put back. Nothing was changed." };
    // Too many ids.
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: Array(61).fill(before[0]) })).toEqual(refused);
    // The same photo twice, standing in for one left out.
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, {
      propertyId, orderedIds: [...before.slice(0, -1), before[0]],
    })).toEqual(refused);
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: [...before, before[0]] })).toEqual(refused);
    expect(await order(t, propertyId)).toEqual(walked);
    // A photo from another property.
    const other = await withPhotos(t, asA, [["x", null]]);
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, {
      propertyId, orderedIds: [...before.slice(0, -1), other.ids.x],
    })).toEqual(refused);
    // A photo added since.
    await asA.mutation(api.properties.addPhotos, { propertyId, storageIds: [await store(t)] });
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: ordered.ok ? ordered.before : [] })).toEqual(refused);
    // A photo removed since.
    const now = await order(t, propertyId);
    await asA.mutation(api.properties.removePhoto, { id: now[now.length - 1] });
    await asA.mutation(api.properties.removePhoto, { id: now[0] });
    expect(await asA.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: before })).toEqual(refused);
    expect(await order(t, propertyId)).toEqual(walked.slice(1));
  });

  it("keeps each workspace to its own property, and needs someone who may change it", async () => {
    const { t, orgA, asA, asB } = await setup();
    const { propertyId } = await withPhotos(t, asA, JUMBLED);
    const before = await order(t, propertyId);
    await expect(asB.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).rejects.toThrow("Property not found");
    await expect(asB.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: before })).rejects.toThrow("Property not found");
    await expect(t.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).rejects.toThrow();

    await t.run((ctx) => ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    }));
    const asHelper = t.withIdentity(makeIdentity("org_a", "user_helper"));
    await expect(asHelper.mutation(api.propertyPhotoOrder.putInWalkthroughOrder, { propertyId, keepCover: false })).rejects.toThrow("but not change it");
    await expect(asHelper.mutation(api.propertyPhotoOrder.putBack, { propertyId, orderedIds: before })).rejects.toThrow("but not change it");
    expect(await order(t, propertyId)).toEqual(before);
  });
});
