import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  return { t, asA, asA2: t.withIdentity(makeIdentity("org_a", "user_a2")), asB };
}

async function storePhoto(t: ReturnType<typeof createTestConvex>) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, { contentType: "image/jpeg" });
    return storageId;
  });
}

async function withPhotos(t: ReturnType<typeof createTestConvex>, as: Awaited<ReturnType<typeof setup>>["asA"], address: string, count: number) {
  const id = await as.mutation(api.properties.create, { address });
  const storageIds = [];
  for (let index = 0; index < count; index++) storageIds.push(await storePhoto(t));
  await as.mutation(api.properties.addPhotos, { propertyId: id, storageIds });
  const photos = (await as.query(api.properties.get, { id }))!.photos.map((photo) => photo._id);
  return { id, photos };
}

describe("a property's own flyer", () => {
  it("keeps the layout, photos, words and pieces the agent chose, tidied, without touching the listing", async () => {
    const { t, asA } = await setup();
    const { id, photos } = await withPhotos(t, asA, "1 A St", 3);
    await asA.mutation(api.properties.saveDescription, { id, headline: "Listing headline", description: "Listing words.", sellingPoints: ["Pool"] });
    await asA.mutation(api.propertyFlyer.save, {
      id,
      flyer: {
        layout: "gallery", photoIds: [photos[2], photos[0], photos[2]], headline: "  Flyer   headline ", description: " Flyer words. ",
        points: [" Lanai ", "", "Dock"], show: { price: false, logo: true }, openHouseLine: " Saturday  1 to 4 pm ", qrLink: "samagent.com/1-a-st",
        color: "#7A1F2B", textSize: "large", photoSize: "small", ribbon: "open_house",
      },
    });
    const saved = (await asA.query(api.properties.get, { id }))!.property;
    expect(saved.flyer).toMatchObject({
      layout: "gallery", photoIds: [photos[2], photos[0]], headline: "Flyer headline", description: "Flyer words.",
      points: ["Lanai", "Dock"], show: { price: false, logo: true }, openHouseLine: "Saturday 1 to 4 pm", qrLink: "https://samagent.com/1-a-st",
      color: "#7a1f2b", textSize: "large", photoSize: "small", ribbon: "open_house",
    });
    expect(saved).toMatchObject({ headline: "Listing headline", description: "Listing words.", sellingPoints: ["Pool"] });
  });

  it("drops a web address that is not one, and photos that belong to another property", async () => {
    const { t, asA } = await setup();
    const { id } = await withPhotos(t, asA, "1 A St", 1);
    const other = await withPhotos(t, asA, "2 B St", 1);
    await asA.mutation(api.propertyFlyer.save, { id, flyer: { photoIds: other.photos, qrLink: "not a link" } });
    const flyer = (await asA.query(api.properties.get, { id }))!.property.flyer;
    expect(flyer?.photoIds).toBeUndefined();
    expect(flyer?.qrLink).toBeUndefined();
  });

  it("goes back to the listing when the agent starts again", async () => {
    const { asA } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.propertyFlyer.save, { id, flyer: { layout: "story" } });
    await asA.mutation(api.propertyFlyer.save, { id, flyer: null });
    expect((await asA.query(api.properties.get, { id }))!.property.flyer).toBeUndefined();
  });

  it("records who went ahead past the wording check, and forgets it once the words change", async () => {
    const { asA } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.propertyFlyer.save, { id, flyer: { description: "Perfect for families." } });
    await asA.mutation(api.propertyFlyer.acceptCheck, { id, flags: ["Fair housing: Perfect for families"] });
    expect((await asA.query(api.properties.get, { id }))!.property.flyer?.accepted).toMatchObject({
      clerkUserId: "user_test_default", flags: ["Fair housing: Perfect for families"], at: expect.any(Number),
    });
    await asA.mutation(api.propertyFlyer.save, { id, flyer: { description: "A home with a pool." } });
    expect((await asA.query(api.properties.get, { id }))!.property.flyer?.accepted).toBeUndefined();
  });

  it("another workspace cannot change or sign off this property's flyer, and a signed-out visitor cannot either", async () => {
    const { t, asA, asB } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    await expect(asB.mutation(api.propertyFlyer.save, { id, flyer: { layout: "story" } })).rejects.toThrow("Property not found");
    await expect(asB.mutation(api.propertyFlyer.save, { id, flyer: null })).rejects.toThrow("Property not found");
    await expect(asB.mutation(api.propertyFlyer.acceptCheck, { id, flags: [] })).rejects.toThrow("Property not found");
    await expect(t.mutation(api.propertyFlyer.save, { id, flyer: null })).rejects.toThrow();
    await expect(t.mutation(api.propertyFlyer.setUsual, { layout: "story" })).rejects.toThrow();
    expect((await asA.query(api.properties.get, { id }))!.property.flyer).toBeUndefined();
  });
});

describe("the agent's usual flyer", () => {
  it("starts every property with the layout and pieces they chose, for them only, and survives a Personalize save", async () => {
    const { asA, asA2, asB } = await setup();
    const id = await asA.mutation(api.properties.create, { address: "1 A St" });
    expect((await asA.query(api.properties.get, { id }))!.agent).toMatchObject({ flyerLayout: "classic", flyerShowDefaults: {} });
    await asA.mutation(api.propertyFlyer.setUsual, { layout: "showcase", show: { headshot: false, price: true }, textSize: "large", photoSize: "small" });
    await asA.mutation(api.personalize.save, { name: "Sam Agent" });
    expect((await asA.query(api.properties.get, { id }))!.agent).toMatchObject({
      flyerLayout: "showcase", flyerShowDefaults: { headshot: false, price: true }, flyerTextSize: "large", flyerPhotoSize: "small",
    });
    expect((await asA2.query(api.properties.get, { id }))!.agent).toMatchObject({ flyerLayout: "classic", flyerShowDefaults: {} });
    const theirs = await asB.mutation(api.properties.create, { address: "9 Z St" });
    expect((await asB.query(api.properties.get, { id: theirs }))!.agent.flyerLayout).toBe("classic");
  });
});
