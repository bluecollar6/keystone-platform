import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return { t, asA: t.withIdentity(makeIdentity("org_a")), asB: t.withIdentity(makeIdentity("org_b", "user_b")) };
}

async function store(t: ReturnType<typeof createTestConvex>, type = "image/jpeg") {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(10)], { type }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, { contentType: type });
    return storageId;
  });
}
const exists = (t: ReturnType<typeof createTestConvex>, id: string) =>
  t.run(async (ctx) => (await ctx.db.system.get("_storage", id as never)) !== null);

describe("deleting a property", () => {
  it("removes the property with its photos, posts and video files, and leaves other properties alone", async () => {
    const { t, asA } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    const other = await asA.mutation(api.properties.create, { address: "2 B St" });
    const photoFile = await store(t);
    const otherFile = await store(t);
    await asA.mutation(api.properties.addPhotos, { propertyId: id, storageIds: [photoFile] });
    await asA.mutation(api.properties.addPhotos, { propertyId: other, storageIds: [otherFile] });
    const film = await store(t, "video/mp4");
    const reel = await store(t, "video/mp4");
    await t.run(async (ctx) => {
      const property = (await ctx.db.get(id))!;
      await ctx.db.insert("propertySocialPosts", {
        organizationId: property.organizationId, propertyId: id, occasion: "just_listed", platform: "facebook", text: "x", generatedAt: 1, updatedAt: 1,
      });
      await ctx.db.patch(id, {
        video: {
          slug: "x", state: "ready", phase: "making", run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1,
          filmStorageId: film, reels: [{ storageId: reel, label: "Pool", seconds: 8 }],
        },
      });
    });

    expect(await asA.mutation(api.propertyRemove.remove, { id })).toEqual({ ok: true });
    expect(await asA.query(api.properties.get, { id })).toBeNull();
    expect((await asA.query(api.properties.list, {})).map((row) => row.address)).toEqual(["2 B St"]);
    expect(await exists(t, photoFile)).toBe(false);
    expect(await exists(t, film)).toBe(false);
    expect(await exists(t, reel)).toBe(false);
    expect(await exists(t, otherFile)).toBe(true);
    const left = await t.run(async (ctx) => ({
      photos: (await ctx.db.query("propertyPhotos").collect()).length,
      posts: (await ctx.db.query("propertySocialPosts").collect()).length,
    }));
    expect(left).toEqual({ photos: 1, posts: 0 });
  });

  it("will not delete while a video is being made, and says why", async () => {
    const { t, asA } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await t.run(async (ctx) => {
      await ctx.db.patch(id, { video: { slug: "x", state: "making", phase: "making", run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1 } });
    });
    expect(await asA.mutation(api.propertyRemove.remove, { id })).toMatchObject({ ok: false, message: expect.stringContaining("video is being made") });
    expect(await asA.query(api.properties.get, { id })).not.toBeNull();
  });

  it("cannot be done by another workspace or a signed-out visitor", async () => {
    const { t, asA, asB } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await expect(asB.mutation(api.propertyRemove.remove, { id })).rejects.toThrow("Property not found");
    await expect(t.mutation(api.propertyRemove.remove, { id })).rejects.toThrow();
    expect(await asA.query(api.properties.get, { id })).not.toBeNull();
  });

  it("deletes the list of who came to its open houses, all 500 of a full one, and keeps the visitors in the contacts", async () => {
    const { t, asA } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    const other = await asA.mutation(api.properties.create, { address: "2 B St" });
    const added = await asA.mutation(api.openHouseVisits.addFromPaper, { propertyId: id, name: "Ana Ruiz", email: "ana@example.com", phone: "", visitedOn: "2026-01-10" });
    await asA.mutation(api.openHouseVisits.addFromPaper, { propertyId: other, name: "Bo Lee", email: "bo@example.com", phone: "", visitedOn: "2026-01-10" });
    if (added.outcome === "ask") throw new Error("not asked");
    // Filled to the most a property holds.
    await t.run(async (ctx) => {
      const property = (await ctx.db.get(id))!;
      for (let i = 1; i < 500; i++) {
        await ctx.db.insert("openHouseVisits", {
          organizationId: property.organizationId, propertyId: id, contactId: added.contactId, visitedOn: "2026-01-03", sheetName: "Ana", enteredBy: "x", createdAt: i,
        });
      }
    });
    expect(await asA.query(api.openHouseVisits.hasVisits, { propertyId: id })).toBe(true);

    expect(await asA.mutation(api.propertyRemove.remove, { id })).toEqual({ ok: true });
    const left = await t.run(async (ctx) => (await ctx.db.query("openHouseVisits").collect()).map((visit) => visit.propertyId));
    expect(left).toEqual([other]);
    expect(await t.run((ctx) => ctx.db.get(added.contactId))).not.toBeNull();
    expect(await asA.query(api.openHouseVisits.hasVisits, { propertyId: other })).toBe(true);
  });

  it("deletes its price history, all 100 changes of a full one, and leaves other properties' history alone", async () => {
    const { t, asA } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    const other = await asA.mutation(api.properties.create, { address: "2 B St" });
    await t.run(async (ctx) => {
      const property = (await ctx.db.get(id))!;
      const change = (propertyId: typeof id, at: number) =>
        ctx.db.insert("propertyPriceChanges", {
          organizationId: property.organizationId, propertyId, fromCents: 48_900_000, toCents: 47_500_000, at, by: "x",
        });
      // Filled to the most a property holds.
      for (let at = 1; at <= 100; at++) await change(id, at);
      await change(other, 1);
    });

    expect(await asA.mutation(api.propertyRemove.remove, { id })).toEqual({ ok: true });
    const left = await t.run(async (ctx) => (await ctx.db.query("propertyPriceChanges").collect()).map((row) => row.propertyId));
    expect(left).toEqual([other]);
  });
});
