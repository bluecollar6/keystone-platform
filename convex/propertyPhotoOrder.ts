import { v } from "convex/values";
import { mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getWritableOrg } from "./auth";
import { styleOf } from "./personalize";
import { MAX_PHOTOS_PER_PROPERTY } from "./lib/propertyStages";
import { usualPhotoOrder, videoBlocksOrder, walkthroughOrder } from "./lib/photoOrder";

/**
 * "Put in walkthrough order": a property's photos in the order a buyer walks
 * through the house, from the readings already stored. Free: nothing is read
 * again. Only the photos' positions change; nothing else on the property does.
 *
 * Refused while a promo video's photos are being sent (or a send stopped part
 * way), because the video reads them by position until they have all gone.
 */

const refusal = v.object({ ok: v.literal(false), message: v.string() });

async function ownedProperty(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"properties">) {
  const property = await ctx.db.get(id);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

function videoRefusal(property: Doc<"properties">): string | null {
  const reason = videoBlocksOrder(property.video);
  return reason ? `${reason} Nothing was changed.` : null;
}

async function photosOf(ctx: MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("propertyPhotos")
    .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId))
    .take(MAX_PHOTOS_PER_PROPERTY);
}

/** Write positions 0 to n-1 in this order, touching only the photos whose position moves. */
async function writeOrder(ctx: MutationCtx, ordered: Doc<"propertyPhotos">[]) {
  for (const [position, photo] of ordered.entries()) {
    if (photo.position !== position) await ctx.db.patch(photo._id, { position });
  }
}

export const putInWalkthroughOrder = mutation({
  args: { propertyId: v.id("properties"), keepCover: v.boolean() },
  returns: v.union(
    refusal,
    v.object({
      ok: v.literal(true),
      changed: v.boolean(),
      // The order before, so the screen can put it back.
      before: v.array(v.id("propertyPhotos")),
      coverChanged: v.boolean(),
      // The photo that is first now, so the screen can name its room.
      cover: v.id("propertyPhotos"),
      unread: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    const blocked = videoRefusal(property);
    if (blocked) return { ok: false as const, message: blocked };
    const photos = await photosOf(ctx, property._id);
    if (!photos.some((photo) => photo.reading)) {
      return {
        ok: false as const,
        message: "None of these photos has been read yet, so they cannot be put in walkthrough order. Nothing was changed.",
      };
    }
    // The signed-in person's own usual order from Personalize.
    const style = await styleOf(ctx, org._id, identity.subject);
    const ordered = walkthroughOrder(photos, usualPhotoOrder(style?.photoOrder), args.keepCover);
    const changed = ordered.some((photo, index) => photo._id !== photos[index]._id);
    if (changed) await writeOrder(ctx, ordered);
    return {
      ok: true as const,
      changed,
      before: photos.map((photo) => photo._id),
      coverChanged: ordered[0]._id !== photos[0]._id,
      cover: ordered[0]._id,
      unread: photos.filter((photo) => !photo.reading).length,
    };
  },
});

/** Put back the order from before "Put in walkthrough order", if the photos are still the same ones. */
export const putBack = mutation({
  args: { propertyId: v.id("properties"), orderedIds: v.array(v.id("propertyPhotos")) },
  returns: v.union(refusal, v.object({ ok: v.literal(true) })),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    const blocked = videoRefusal(property);
    if (blocked) return { ok: false as const, message: blocked };
    const changedSince = {
      ok: false as const,
      message: "The photos changed since, so the previous order cannot be put back. Nothing was changed.",
    };
    if (args.orderedIds.length > MAX_PHOTOS_PER_PROPERTY) return changedSince;
    const photos = await photosOf(ctx, property._id);
    const byId = new Map(photos.map((photo) => [photo._id, photo]));
    if (
      args.orderedIds.length !== photos.length ||
      new Set(args.orderedIds).size !== photos.length ||
      args.orderedIds.some((id) => !byId.has(id))
    ) {
      return changedSince;
    }
    await writeOrder(ctx, args.orderedIds.flatMap((id) => byId.get(id) ?? []));
    return { ok: true as const };
  },
});
