import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { MAX_PHOTOS_PER_PROPERTY } from "../lib/propertyStages";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** A full property refuses another upload with a ConvexError carrying its words, so the upload can say so from a live backend. */

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner" });
  const owner = t.withIdentity(makeIdentity("org_a", "user_owner"));
  const id = await owner.mutation(api.properties.create, { address: "12 Palm Way", city: "Cape Coral" });
  return { t, owner, id };
}

describe("asking to upload a photo", () => {
  it("to a full property: refused in its own words", async () => {
    const { t, owner, id } = await setup();
    await t.run((ctx) => ctx.db.patch(id, { photoCount: MAX_PHOTOS_PER_PROPERTY }));
    const error = await owner.mutation(api.properties.generatePhotoUploadUrl, { propertyId: id }).then(() => null, (cause: unknown) => cause);
    expect(error).toBeInstanceOf(ConvexError);
    expect((error as ConvexError<string>).data).toBe(`A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos`);
  });

  it("with room for one more: given an upload address, as before", async () => {
    const { t, owner, id } = await setup();
    await t.run((ctx) => ctx.db.patch(id, { photoCount: MAX_PHOTOS_PER_PROPERTY - 1 }));
    expect(await owner.mutation(api.properties.generatePhotoUploadUrl, { propertyId: id })).toEqual(expect.any(String));
  });
});
