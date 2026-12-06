import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return { t, asA: t.withIdentity(makeIdentity("org_a")), asB: t.withIdentity(makeIdentity("org_b", "user_b")) };
}

describe("the Content page", () => {
  it("lists each property with where its video, posts and flyer stand", async () => {
    const { t, asA } = await setup();
    const plain = await asA.mutation(api.properties.create, { address: "1 A St" });
    const busy = await asA.mutation(api.properties.create, { address: "2 B St" });
    await asA.mutation(api.properties.setStage, { id: busy, stage: "marketing" });
    await asA.mutation(api.propertyFlyer.save, { id: busy, flyer: { layout: "story" } });
    await t.run(async (ctx) => {
      const property = (await ctx.db.get(busy))!;
      await ctx.db.insert("propertySocialPosts", {
        organizationId: property.organizationId, propertyId: busy, occasion: "just_listed", platform: "facebook",
        text: "Just listed.", generatedAt: 1, updatedAt: 1,
      });
      await ctx.db.patch(busy, {
        video: { slug: "x", state: "making", phase: "making", run: 1, photosTotal: 5, photosSent: 5, photosAdded: 5, updatedAt: 1 },
      });
    });
    const rows = await asA.query(api.content.list, {});
    expect(rows.map((row) => row.address)).toEqual(["2 B St", "1 A St"]);
    expect(rows[0]).toMatchObject({
      _id: busy, stage: "marketing", video: { state: "working", filmUrl: null, reels: 0 },
      posts: { written: 1, available: true }, flyer: { changedAt: expect.any(Number) },
    });
    expect(rows[1]).toMatchObject({
      _id: plain, video: { state: "none" }, posts: { written: 0, available: false }, flyer: { changedAt: null }, coverUrl: null,
    });
  });

  it("leaves out archived properties, shows nothing from another workspace, and needs a sign-in", async () => {
    const { t, asA, asB } = await setup();
    const gone = await asA.mutation(api.properties.create, { address: "1 A St" });
    await asA.mutation(api.properties.setArchived, { id: gone, archived: true });
    await asA.mutation(api.properties.create, { address: "2 B St" });
    expect((await asA.query(api.content.list, {})).map((row) => row.address)).toEqual(["2 B St"]);
    expect(await asB.query(api.content.list, {})).toEqual([]);
    await expect(t.query(api.content.list, {})).rejects.toThrow();
  });
});
