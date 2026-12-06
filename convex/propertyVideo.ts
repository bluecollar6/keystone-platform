import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getWritableOrg } from "./auth";
import { MAX_PHOTOS_PER_PROPERTY } from "./lib/propertyStages";
import { VIDEO_MIN_PHOTOS, VIDEO_PHOTO_BATCH, VIDEO_WORKING } from "./lib/propertyVideo";

/**
 * The database side of the promo video. The actions in propertyVideoActions.ts
 * talk to the video maker; these check the caller may start work on this
 * property and keep the property's video record up to date.
 *
 * Refusals come back as `{ ok: false, message }` so the agent sees the reason.
 * The house's name at the video maker (`slug`) is written only from here, by
 * internal functions, never from a value the browser sent.
 */

const refusal = v.object({ ok: v.literal(false), message: v.string() });

/** Whether this deployment knows where the video maker is. Never the password itself. */
export function videoMakerConnected(): boolean {
  return Boolean(process.env.VIDEO_MAKER_URL && process.env.VIDEO_MAKER_PASSWORD);
}

const NOT_CONNECTED = "The video maker is not connected yet.";

/** May this person plan (or carry on planning) this property's video, and from where? */
export const planContext = internalQuery({
  args: { propertyId: v.id("properties") },
  returns: v.union(
    refusal,
    v.object({
      ok: v.literal(true),
      name: v.string(),
      photosTotal: v.number(),
      existing: v.union(v.null(), v.object({ slug: v.string(), photosLeft: v.boolean() })),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return { ok: false as const, message: "Property not found." };
    if (!videoMakerConnected()) return { ok: false as const, message: NOT_CONNECTED };
    const video = property.video;
    if (video && VIDEO_WORKING.includes(video.state)) {
      return { ok: false as const, message: "The video is already being worked on." };
    }
    if (video && (video.state === "planned" || video.state === "ready")) {
      return { ok: false as const, message: "This video is already planned." };
    }
    if (property.photoCount < VIDEO_MIN_PHOTOS) {
      return { ok: false as const, message: `A video needs at least ${VIDEO_MIN_PHOTOS} photos. Add more photos first.` };
    }
    return {
      ok: true as const,
      name: [property.address, property.city, property.state].filter(Boolean).join(", "),
      photosTotal: video ? video.photosTotal : Math.min(property.photoCount, MAX_PHOTOS_PER_PROPERTY),
      existing: video ? { slug: video.slug, photosLeft: video.photosSent < video.photosTotal } : null,
    };
  },
});

/** May this person have the planned film made, or its state checked again? */
export const videoContext = internalQuery({
  args: { propertyId: v.id("properties"), forMaking: v.boolean() },
  returns: v.union(
    refusal,
    v.object({
      ok: v.literal(true),
      slug: v.string(),
      state: v.string(),
      filmName: v.union(v.string(), v.null()),
      filmAt: v.number(),
      hasReels: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return { ok: false as const, message: "Property not found." };
    if (!videoMakerConnected()) return { ok: false as const, message: NOT_CONNECTED };
    const video = property.video;
    if (!video) return { ok: false as const, message: "Plan the video first." };
    if (args.forMaking && video.state !== "planned") {
      return {
        ok: false as const,
        message: video.state === "making" ? "The video is already being made." : "Plan the video first.",
      };
    }
    return {
      ok: true as const,
      slug: video.slug,
      state: video.state,
      filmName: video.filmName ?? null,
      filmAt: video.filmAt ?? 0,
      hasReels: Boolean(video.reels?.length),
    };
  },
});

/** The video record as a timer sees it. No sign-in: only scheduled work calls this. */
export const current = internalQuery({
  args: { propertyId: v.id("properties") },
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    return property?.video ?? null;
  },
});

/** The next few photos to send, in the order the agent put them. */
export const photoBatch = internalQuery({
  args: { propertyId: v.id("properties"), offset: v.number() },
  returns: v.array(v.object({ photoId: v.id("propertyPhotos"), storageId: v.id("_storage"), number: v.number() })),
  handler: async (ctx, args) => {
    const photos = await ctx.db
      .query("propertyPhotos")
      .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", args.propertyId))
      .take(MAX_PHOTOS_PER_PROPERTY);
    return photos
      .slice(args.offset, args.offset + VIDEO_PHOTO_BATCH)
      .map((photo, index) => ({ photoId: photo._id, storageId: photo.storageId, number: args.offset + index + 1 }));
  },
});

/** A new house at the video maker for this property: the record starts here. */
export const begin = internalMutation({
  args: { propertyId: v.id("properties"), slug: v.string(), photosTotal: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    if (!property) return 0;
    await ctx.db.patch(property._id, {
      video: {
        slug: args.slug,
        state: "sending",
        phase: "sending",
        run: 1,
        photosTotal: args.photosTotal,
        photosSent: 0,
        photosAdded: 0,
        label: "Sending the photos",
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    });
    return 1;
  },
});

const changes = v.object({
  state: v.optional(
    v.union(
      v.literal("sending"),
      v.literal("planning"),
      v.literal("planned"),
      v.literal("making"),
      v.literal("ready"),
      v.literal("stopped"),
    ),
  ),
  phase: v.optional(v.union(v.literal("sending"), v.literal("planning"), v.literal("making"))),
  photosSent: v.optional(v.number()),
  photosAdded: v.optional(v.number()),
  label: v.optional(v.string()),
  etaSeconds: v.optional(v.number()),
  message: v.optional(v.string()),
  scenes: v.optional(v.number()),
  estimateUsd: v.optional(v.number()),
  upToUsd: v.optional(v.number()),
  photoIds: v.optional(v.array(v.id("propertyPhotos"))),
  queue: v.optional(v.array(v.string())),
});

async function deleteFiles(ctx: MutationCtx, ids: (Id<"_storage"> | undefined)[]) {
  for (const id of ids) if (id) await ctx.storage.delete(id);
}

/**
 * Write what changed. `run` is the job the caller belongs to: when the record
 * has moved on to a newer job the change is dropped and 0 comes back. With
 * `newRun` the record moves to its next job and that number comes back.
 * The line under the progress bar (label, time left, message) never outlives
 * the change that wrote it.
 */
export const patch = internalMutation({
  args: { propertyId: v.id("properties"), run: v.optional(v.number()), newRun: v.optional(v.boolean()), changes },
  returns: v.number(),
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    const video = property?.video;
    if (!property || !video) return 0;
    if (args.run !== undefined && video.run !== args.run) return 0;
    const run = args.newRun ? video.run + 1 : video.run;
    // A job that stops takes the scenes still waiting with it, and says so: none of them was made or charged.
    const waiting = args.changes.state === "stopped" ? (video.queue?.length ?? 0) : 0;
    const dropped = waiting
      ? { queue: [], message: `${args.changes.message ?? "The video stopped."} ${waiting === 1 ? "The 1 scene still waiting was" : `The ${waiting} scenes still waiting were`} not made and cost nothing.` }
      : {};
    await ctx.db.patch(property._id, {
      video: {
        ...video,
        label: undefined,
        etaSeconds: undefined,
        message: undefined,
        ...args.changes,
        ...dropped,
        // A new job, or the move from sending to planning, starts the clock again.
        startedAt: args.newRun || (args.changes.state && args.changes.state !== video.state && args.changes.state !== "stopped" && args.changes.state !== "ready" && args.changes.state !== "planned") ? Date.now() : video.startedAt,
        run,
        updatedAt: Date.now(),
      },
    });
    return run;
  },
});

/** The finished film, copied onto the property. An older copy is removed. */
export const saveFilm = internalMutation({
  args: {
    propertyId: v.id("properties"),
    run: v.number(),
    filmStorageId: v.id("_storage"),
    posterStorageId: v.optional(v.id("_storage")),
    filmName: v.string(),
    filmAt: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    const video = property?.video;
    if (!property || !video || video.run !== args.run) {
      await deleteFiles(ctx, [args.filmStorageId, args.posterStorageId]);
      return false;
    }
    await deleteFiles(ctx, [video.filmStorageId, video.posterStorageId, ...(video.reels ?? []).map((reel) => reel.storageId)]);
    const next: NonNullable<Doc<"properties">["video"]> = {
      ...video,
      state: "ready",
      label: undefined,
      etaSeconds: undefined,
      message: undefined,
      filmStorageId: args.filmStorageId,
      posterStorageId: args.posterStorageId,
      filmName: args.filmName,
      filmAt: args.filmAt,
      reels: undefined,
      updatedAt: Date.now(),
    };
    await ctx.db.patch(property._id, { video: next });
    return true;
  },
});

/** The tall phone reels cut from the film. */
export const saveReels = internalMutation({
  args: {
    propertyId: v.id("properties"),
    run: v.number(),
    reels: v.array(v.object({ storageId: v.id("_storage"), label: v.string(), seconds: v.number() })),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    const video = property?.video;
    if (!property || !video || video.run !== args.run || video.state !== "ready") {
      await deleteFiles(ctx, args.reels.map((reel) => reel.storageId));
      return false;
    }
    await deleteFiles(ctx, (video.reels ?? []).map((reel) => reel.storageId));
    await ctx.db.patch(property._id, { video: { ...video, reels: args.reels, updatedAt: Date.now() } });
    return true;
  },
});

/** This property's photos as the video maker numbers them: the picture for listing-01.jpg is first. */
export const sentPhotoUrls = internalQuery({
  args: { propertyId: v.id("properties") },
  returns: v.array(v.union(v.string(), v.null())),
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    const ids = property?.video?.photoIds ?? [];
    return await Promise.all(
      ids.map(async (id) => {
        const photo = await ctx.db.get(id);
        if (!photo || photo.propertyId !== args.propertyId) return null;
        return await ctx.storage.getUrl(photo.smallStorageId ?? photo.storageId);
      }),
    );
  },
});

/** A copy of one of the video maker's files, made so the agent can watch or download it, is removed later. */
export const deleteFile = internalMutation({
  args: { storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.storage.delete(args.storageId);
    return null;
  },
});
