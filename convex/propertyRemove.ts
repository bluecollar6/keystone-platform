import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { getWritableOrg } from "./auth";

const MAX_PHOTOS = 500;
const MAX_POSTS = 200;
const MAX_TASKS = 2000;
const MAX_OFFERS = 50;
const MAX_SHOWINGS = 400;

/**
 * Delete a property for good, with everything made for it: its photos, its
 * social posts, its flyer, and its video and reels. Tasks that pointed at it
 * are kept and simply no longer point anywhere. Archiving is the gentle
 * choice; this one cannot be undone, so the screen asks first.
 *
 * Refused while a video is being made, because the video maker would be left
 * writing to a property that no longer exists.
 */
export const remove = mutation({
  args: { id: v.id("properties") },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() })),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.id);
    if (!property || property.organizationId !== org._id) throw new Error("Property not found");

    const video = property.video;
    if (video && (video.state === "sending" || video.state === "planning" || video.state === "making")) {
      return {
        ok: false as const,
        message: "A video is being made for this property. Wait for it to finish, or stop it, then delete the property.",
      };
    }

    const photos = await ctx.db
      .query("propertyPhotos")
      .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", property._id))
      .take(MAX_PHOTOS);
    for (const photo of photos) {
      await ctx.db.delete(photo._id);
      await ctx.storage.delete(photo.storageId);
      if (photo.smallStorageId) await ctx.storage.delete(photo.smallStorageId);
    }

    const posts = await ctx.db
      .query("propertySocialPosts")
      .withIndex("by_propertyId_and_occasion_and_platform", (q) => q.eq("propertyId", property._id))
      .take(MAX_POSTS);
    for (const post of posts) await ctx.db.delete(post._id);

    const netSheet = await ctx.db
      .query("sellerNetSheets")
      .withIndex("by_propertyId", (q) => q.eq("propertyId", property._id))
      .unique();
    if (netSheet) await ctx.db.delete(netSheet._id);

    const offers = await ctx.db
      .query("propertyOffers")
      .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", property._id))
      .take(MAX_OFFERS);
    for (const offer of offers) await ctx.db.delete(offer._id);

    const showings = await ctx.db
      .query("propertyShowings")
      .withIndex("by_propertyId_and_date_and_time", (q) => q.eq("propertyId", property._id))
      .take(MAX_SHOWINGS);
    for (const showing of showings) await ctx.db.delete(showing._id);

    for (const storageId of [video?.filmStorageId, video?.posterStorageId, ...(video?.reels ?? []).map((reel) => reel.storageId)]) {
      if (storageId) await ctx.storage.delete(storageId);
    }

    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(MAX_TASKS);
    for (const task of tasks) {
      if (task.linkedPropertyId === property._id) await ctx.db.patch(task._id, { linkedPropertyId: undefined });
    }

    await ctx.db.delete(property._id);
    return { ok: true as const };
  },
});
