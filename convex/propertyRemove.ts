import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { addSpend } from "./assistantSpend";
import { getWritableOrg } from "./auth";
import { OPEN_HOUSE_VISITS_MAX } from "./lib/openHouseVisits";
import { PRICE_CHANGES_MAX } from "./lib/priceChange";

const MAX_PHOTOS = 500;
const MAX_POSTS = 200;
const MAX_TASKS = 2000;
const MAX_OFFERS = 50;
const MAX_SHOWINGS = 400;
/** Open house visits go in batches of 100, enough batches to pass the 500 a property can hold. */
const OPEN_HOUSE_BATCH = 100;
const OPEN_HOUSE_BATCHES = Math.ceil(OPEN_HOUSE_VISITS_MAX / OPEN_HOUSE_BATCH) + 1;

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

    // What the assistant cost on it stays in the workspace's total (A25): only the amount, nothing about the property.
    const spent = property.aiSpendUsd ?? 0;
    if (spent > 0) await addSpend(ctx, org._id, "deleted_property", spent);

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

    // The sign-in codes of its open houses (one a day at most), so a sign left up says the link is unavailable.
    const codes = await ctx.db
      .query("qrCodes")
      .withIndex("by_propertyId_and_openHouseOn", (q) => q.eq("propertyId", property._id))
      .take(OPEN_HOUSE_VISITS_MAX);
    for (const code of codes) await ctx.db.delete(code._id);

    // The list of who came to its open houses (at most 500), in batches. The visitors stay in the contacts. Someone
    // new who signed in online keeps that on their Activity; any other visit was on the contact page only through this
    // list, so it goes.
    for (let batch = 0; batch < OPEN_HOUSE_BATCHES; batch++) {
      const visits = await ctx.db
        .query("openHouseVisits")
        .withIndex("by_propertyId_and_visitedOn", (q) => q.eq("propertyId", property._id))
        .take(OPEN_HOUSE_BATCH);
      for (const visit of visits) await ctx.db.delete(visit._id);
      if (visits.length < OPEN_HOUSE_BATCH) break;
    }

    // The open houses marked followed up on Today (at most one per open house day, and a house holds at most 500
    // visits, so at most 500 days).
    const followedUp = await ctx.db
      .query("openHouseFollowUps")
      .withIndex("by_organizationId_and_propertyId_and_visitedOn", (q) => q.eq("organizationId", org._id).eq("propertyId", property._id))
      .take(OPEN_HOUSE_VISITS_MAX);
    for (const done of followedUp) await ctx.db.delete(done._id);

    // Its price history (a property holds at most 100 changes).
    const priceChanges = await ctx.db
      .query("propertyPriceChanges")
      .withIndex("by_propertyId_and_at", (q) => q.eq("propertyId", property._id))
      .take(PRICE_CHANGES_MAX);
    for (const change of priceChanges) await ctx.db.delete(change._id);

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
