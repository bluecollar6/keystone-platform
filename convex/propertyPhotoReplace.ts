import { v } from "convex/values";
import { mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getWritableOrg } from "./auth";
import { alreadyAttached } from "./personalize";
import { MAX_PHOTO_BYTES, MAX_PHOTOS_PER_PROPERTY, MAX_READABLE_PHOTO_BYTES } from "./lib/propertyStages";
import { videoBlocksReplace } from "./lib/photoReplace";

/**
 * "Use these instead": swap every photo on a property for a new set in one step.
 *
 * The browser uploads the new files first; the old photos are only touched in
 * the single `replaceAll` transaction, after every new file has been checked.
 * So a failed or abandoned upload never loses a photo: the new files it left
 * behind are attached to nothing and are discarded.
 *
 * Refused whenever the property has a promo video (or a plan for one): the
 * video is made from these photos, and swapping them would leave it, its plan,
 * its scenes and its reels pointing at photos that are gone.
 */

const MAX_DISCARD = MAX_PHOTOS_PER_PROPERTY * 2;

const NOTHING_CHANGED = "Nothing was changed: your photos are as they were.";

const refusal = v.object({ ok: v.literal(false), message: v.string() });

async function ownedProperty(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"properties">) {
  const property = await ctx.db.get(id);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

/** The same sentence the screen shows in place of the button, for the video's state. */
function videoRefusal(property: Doc<"properties">): string | null {
  const reason = videoBlocksReplace(property.video);
  return reason ? `${reason} Nothing was changed.` : null;
}

/**
 * Delete uploaded pictures that belong to nothing. Only images are ever deleted
 * here: a file attached anywhere is left alone, and so is every other kind of
 * file (reels and the video editor's PDF copies cannot be looked up, see
 * alreadyAttached; the screen never uploads anything but photos). So this is
 * safe to call more than once and with any id.
 */
async function discardLoose(ctx: MutationCtx, ids: Id<"_storage">[]) {
  for (const id of new Set(ids)) {
    const file = await ctx.db.system.get("_storage", id);
    if (!file || !file.contentType?.startsWith("image/")) continue;
    if (await alreadyAttached(ctx, id)) continue;
    await ctx.storage.delete(id);
  }
}

/** Where the new photos go. No photo-count cap: a full property can still be given a new set. */
export const generateUploadUrl = mutation({
  args: { propertyId: v.id("properties") },
  returns: v.union(v.object({ ok: v.literal(true), url: v.string() }), refusal),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    const refused = videoRefusal(property);
    if (refused) return { ok: false as const, message: refused };
    return { ok: true as const, url: await ctx.storage.generateUploadUrl() };
  },
});

/**
 * Replace every photo with the uploaded set, in the order given; the first
 * becomes the cover. Everything is checked before anything is written. On a
 * refusal the new uploads are discarded and the old photos are untouched.
 *
 * Only the photos change: the flyer, description, posts, rights record and
 * assistant spend stay exactly as they are.
 */
export const replaceAll = mutation({
  args: {
    propertyId: v.id("properties"),
    // The photos the agent saw when they chose the new set. If these changed meanwhile, nothing is swapped.
    oldPhotoIds: v.array(v.id("propertyPhotos")),
    storageIds: v.array(v.id("_storage")),
    // Reduced copies for the assistant, in the same order as storageIds.
    smallStorageIds: v.array(v.union(v.id("_storage"), v.null())),
  },
  returns: v.union(v.object({ ok: v.literal(true), removed: v.number(), added: v.number() }), refusal),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    if (args.smallStorageIds.length !== args.storageIds.length) {
      throw new Error("The reduced copies do not match the photos");
    }

    // Each original once, in order; its reduced copy follows it.
    const smallFor = new Map<Id<"_storage">, Id<"_storage"> | null>();
    for (const [index, id] of args.storageIds.entries()) {
      if (!smallFor.has(id)) smallFor.set(id, args.smallStorageIds[index]);
    }
    const originals = [...smallFor.keys()];
    const everyNew = [...args.storageIds, ...args.smallStorageIds.filter((id): id is Id<"_storage"> => id !== null)];
    const refuse = async (message: string) => {
      await discardLoose(ctx, everyNew);
      return { ok: false as const, message };
    };

    if (originals.length === 0) return await refuse("Choose at least one photo.");
    if (originals.length > MAX_PHOTOS_PER_PROPERTY) {
      return await refuse(`A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos. Choose ${MAX_PHOTOS_PER_PROPERTY} or fewer.`);
    }
    const refused = videoRefusal(property);
    if (refused) return await refuse(refused);

    const current = await ctx.db
      .query("propertyPhotos")
      .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", property._id))
      .take(MAX_PHOTOS_PER_PROPERTY);
    const seen = new Set(args.oldPhotoIds);
    if (seen.size !== current.length || current.some((photo) => !seen.has(photo._id))) {
      return await refuse(
        "The photos on this property changed while the new ones were uploading. Nothing was changed. Look at them again and try once more.",
      );
    }

    // Every new original must be a fresh image upload within the size limit.
    const originalSet = new Set(originals);
    for (const id of originals) {
      const file = await ctx.db.system.get("_storage", id);
      let reason: string | null = null;
      if (await alreadyAttached(ctx, id)) reason = "A new photo is already in use";
      else if (!file) reason = "A new photo did not finish uploading";
      else if (!file.contentType?.startsWith("image/")) reason = "Only image files can be used";
      else if (file.size > MAX_PHOTO_BYTES) reason = "A new photo is larger than 25 MB";
      if (reason) return await refuse(`${reason}. ${NOTHING_CHANGED}`);
    }

    // A reduced copy is a convenience: an unusable one is dropped, never a reason to refuse.
    const usedSmall = new Set<Id<"_storage">>();
    const dropped: Id<"_storage">[] = [];
    for (const id of originals) {
      const small = smallFor.get(id);
      if (!small) continue;
      const file = await ctx.db.system.get("_storage", small);
      const usable =
        file && !originalSet.has(small) && !usedSmall.has(small) && !(await alreadyAttached(ctx, small)) &&
        file.contentType?.startsWith("image/") && file.size <= MAX_READABLE_PHOTO_BYTES;
      if (usable) {
        usedSmall.add(small);
      } else {
        smallFor.set(id, null);
        // Never discard a file that is one of the new originals or another photo's copy.
        if (!originalSet.has(small) && !usedSmall.has(small)) dropped.push(small);
      }
    }
    await discardLoose(ctx, dropped.filter((id) => !usedSmall.has(id)));

    // Every check passed: out with the old, in with the new, in one transaction.
    for (const photo of current) {
      await ctx.db.delete(photo._id);
      await ctx.storage.delete(photo.storageId);
      if (photo.smallStorageId) await ctx.storage.delete(photo.smallStorageId);
    }
    const now = Date.now();
    for (const [position, storageId] of originals.entries()) {
      await ctx.db.insert("propertyPhotos", {
        organizationId: org._id,
        propertyId: property._id,
        storageId,
        smallStorageId: smallFor.get(storageId) ?? undefined,
        position,
        createdAt: now,
      });
    }
    await ctx.db.patch(property._id, { photoCount: originals.length, photosReadCount: 0 });
    return { ok: true as const, removed: current.length, added: originals.length };
  },
});

/** Throw away new uploads after a failed swap. Only files attached to nothing are deleted. */
export const discardUploads = mutation({
  args: { propertyId: v.id("properties"), storageIds: v.array(v.id("_storage")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await ownedProperty(ctx, org._id, args.propertyId);
    if (args.storageIds.length > MAX_DISCARD) throw new Error("Too many files at once");
    await discardLoose(ctx, args.storageIds);
    return null;
  },
});
