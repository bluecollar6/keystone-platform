"use node";

import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { apply, checkLater, house, press, startScene, statusOf, worker, workerFile } from "./lib/videoWorker";
import {
  VIDEO_MAX_MISSES,
  VIDEO_MAX_POLLS,
  VIDEO_POLL_SECONDS,
  VIDEO_PRICE_TOLERANCE_USD,
  VIDEO_REEL_POLLS,
  filmToKeep,
  makeEstimate,
  videoStep,
} from "./lib/propertyVideo";

/**
 * The promo video, made by the video maker: estate-vision's own app, running
 * as a separate worker at VIDEO_MAKER_URL. These actions press the same
 * buttons its own pages press: make a house, bring its photos in, plan the
 * film, make it. The property's video record follows along on a timer, so the
 * page shows progress without anyone keeping a tab open, and the finished
 * film is copied onto the property.
 *
 * Two things cost money, and each has its own button with the price on it:
 * planning (the video maker reads and sorts every photo) and making (one paid
 * clip per scene). Nothing here starts either without that button.
 */

const result = v.union(
  v.object({ ok: v.literal(true) }),
  v.object({ ok: v.literal(false), message: v.string() }),
);
type Result = { ok: true } | { ok: false; message: string };

/** Plan the video: on the first press the house is made and its photos sent, then the plan is asked for. */
export const plan = action({
  args: { propertyId: v.id("properties") },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const context = await ctx.runQuery(internal.propertyVideo.planContext, args);
    if (!context.ok) return context;

    if (!context.existing) {
      const made = await worker<{ project: { slug: string } }>("/api/projects", { method: "POST", json: { name: context.name } });
      if (!made.ok) return { ok: false, message: made.message };
      const run = await ctx.runMutation(internal.propertyVideo.begin, {
        propertyId: args.propertyId,
        slug: made.data.project.slug,
        photosTotal: context.photosTotal,
      });
      await ctx.scheduler.runAfter(0, internal.propertyVideoActions.sendPhotos, { propertyId: args.propertyId, run, misses: 0 });
      return { ok: true };
    }

    if (context.existing.photosLeft) {
      const run = await ctx.runMutation(internal.propertyVideo.patch, {
        propertyId: args.propertyId,
        newRun: true,
        changes: { state: "sending", phase: "sending", label: "Sending the photos" },
      });
      await ctx.scheduler.runAfter(0, internal.propertyVideoActions.sendPhotos, { propertyId: args.propertyId, run, misses: 0 });
      return { ok: true };
    }

    const started = await press(context.existing.slug, "plan");
    if (!started.ok) return { ok: false, message: started.message };
    const run = await ctx.runMutation(internal.propertyVideo.patch, {
      propertyId: args.propertyId,
      newRun: true,
      changes: { state: "planning", phase: "planning", label: "Planning the video" },
    });
    await checkLater(ctx, args.propertyId, run);
    return { ok: true };
  },
});

/** Send the next few photos; when the last has gone, ask for the plan. Runs itself again until done. */
export const sendPhotos = internalAction({
  args: { propertyId: v.id("properties"), run: v.number(), misses: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { propertyId, run } = args;
    const video = await ctx.runQuery(internal.propertyVideo.current, { propertyId });
    if (!video || video.run !== run || video.state !== "sending") return null;
    const stop = (message: string) =>
      ctx.runMutation(internal.propertyVideo.patch, { propertyId, run, changes: { state: "stopped", message } });

    const batch = video.photosSent < video.photosTotal
      ? await ctx.runQuery(internal.propertyVideo.photoBatch, { propertyId, offset: video.photosSent })
      : [];
    if (!batch.length) {
      if (!video.photosAdded) {
        await stop("The video maker could not use any of these photos. They may be too small: each needs to be at least 600 pixels on its short side.");
        return null;
      }
      const started = await press(video.slug, "plan");
      if (!started.ok) {
        await stop(`The photos are in, but planning could not start: ${started.message}`);
        return null;
      }
      await ctx.runMutation(internal.propertyVideo.patch, {
        propertyId,
        run,
        changes: { state: "planning", phase: "planning", label: "Planning the video", photosSent: video.photosTotal },
      });
      await checkLater(ctx, propertyId, run);
      return null;
    }

    const form = new FormData();
    const names = new Map<string, Id<"propertyPhotos">>();
    for (const photo of batch) {
      const blob = await ctx.storage.get(photo.storageId);
      if (!blob) continue;
      const ending = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      const name = `photo-${String(photo.number).padStart(2, "0")}.${ending}`;
      names.set(name, photo.photoId);
      form.append("photos", blob, name);
    }
    const sent = await worker<{ added?: number; skipped?: { name?: string }[] }>(`${house(video.slug)}/photos`, { method: "POST", form, timeoutMs: 4 * 60_000 });
    if (!sent.ok) {
      if (sent.status === 0 && args.misses < 3) {
        await ctx.scheduler.runAfter(20_000, internal.propertyVideoActions.sendPhotos, { propertyId, run, misses: args.misses + 1 });
        return null;
      }
      await stop(`Sending the photos stopped: ${sent.message}`);
      return null;
    }
    const photosSent = video.photosSent + batch.length;
    // The video maker numbers the photos it kept in the order they arrived; remember which of ours each one is.
    for (const skipped of sent.data.skipped ?? []) names.delete(skipped.name ?? "");
    await ctx.runMutation(internal.propertyVideo.patch, {
      propertyId,
      run,
      changes: {
        photosSent,
        photosAdded: video.photosAdded + (sent.data.added ?? 0),
        photoIds: [...(video.photoIds ?? []), ...names.values()],
        label: `Sending the photos (${Math.min(photosSent, video.photosTotal)} of ${video.photosTotal})`,
      },
    });
    await ctx.scheduler.runAfter(0, internal.propertyVideoActions.sendPhotos, { propertyId, run, misses: 0 });
    return null;
  },
});

/** Look at a running job and write down where it has got to. Runs itself again while the job runs. */
export const poll = internalAction({
  args: { propertyId: v.id("properties"), run: v.number(), n: v.number(), misses: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { propertyId, run } = args;
    const video = await ctx.runQuery(internal.propertyVideo.current, { propertyId });
    if (!video || video.run !== run || (video.state !== "planning" && video.state !== "making")) return null;
    const stop = (message: string) =>
      ctx.runMutation(internal.propertyVideo.patch, { propertyId, run, changes: { state: "stopped", message } });

    const status = await statusOf(video.slug);
    if (!status.ok) {
      if (args.misses + 1 >= VIDEO_MAX_MISSES) {
        await stop("The video maker has not answered for several minutes. It may be switched off. Press Check again once it is back: nothing made so far is lost.");
      } else {
        await checkLater(ctx, propertyId, run, args.n + 1, args.misses + 1);
      }
      return null;
    }
    const step = videoStep(video.state, status.data);
    if (step.kind === "working" && args.n + 1 >= VIDEO_MAX_POLLS) {
      await stop("This is taking much longer than it should. Press Check again to see where it has got to.");
      return null;
    }
    // One scene is done and more are lined up: start the next before the film is brought over.
    if (step.kind === "ready" && video.queue?.length) {
      const [next, ...rest] = video.queue;
      const started = await startScene(video.slug, status.data.shots ?? [], next);
      if (!started.ok) {
        await stop(`The next scene could not be started: ${started.message}`);
        return null;
      }
      await ctx.runMutation(internal.propertyVideo.patch, {
        propertyId,
        run,
        changes: { queue: rest, label: rest.length ? `Making the next scene again (${rest.length} more waiting)` : "Making the last scene again" },
      });
      await checkLater(ctx, propertyId, run, args.n + 1, 0);
      return null;
    }
    await apply(ctx, propertyId, run, video.slug, step, { name: video.filmName ?? null, at: video.filmAt ?? 0, hasReels: Boolean(video.reels?.length) });
    if (step.kind === "working") await checkLater(ctx, propertyId, run, args.n + 1, 0);
    return null;
  },
});

/** Have the planned film made. `shownUsd` is the price the button showed. */
export const make = action({
  args: { propertyId: v.id("properties"), shownUsd: v.number() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const context = await ctx.runQuery(internal.propertyVideo.videoContext, { propertyId: args.propertyId, forMaking: true });
    if (!context.ok) return context;
    const status = await statusOf(context.slug);
    if (!status.ok) return { ok: false, message: status.message };
    const { estimateUsd, upToUsd } = makeEstimate(status.data);
    if (estimateUsd > args.shownUsd + VIDEO_PRICE_TOLERANCE_USD) {
      await ctx.runMutation(internal.propertyVideo.patch, {
        propertyId: args.propertyId,
        changes: { estimateUsd, upToUsd },
      });
      return { ok: false, message: `The price has changed to about $${estimateUsd.toFixed(2)}. Nothing was spent. Check it and press again.` };
    }
    const started = await press(context.slug, "make");
    if (!started.ok) return { ok: false, message: started.message };
    const run = await ctx.runMutation(internal.propertyVideo.patch, {
      propertyId: args.propertyId,
      newRun: true,
      changes: { state: "making", phase: "making", label: "Making the video" },
    });
    await checkLater(ctx, args.propertyId, run);
    return { ok: true };
  },
});

/** Ask the video maker where this house has got to and bring the record into line. Spends nothing. */
export const refresh = action({
  args: { propertyId: v.id("properties") },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const context = await ctx.runQuery(internal.propertyVideo.videoContext, { propertyId: args.propertyId, forMaking: false });
    if (!context.ok) return context;
    // Photos on their way are not a job the video maker knows about yet: leave them to arrive.
    if (context.state === "sending") return { ok: false, message: "The photos are still being sent." };
    const status = await statusOf(context.slug);
    if (!status.ok) return { ok: false, message: status.message };
    const job = status.data.job;
    if (job?.running) {
      const phase = job.action === "plan" ? "planning" : "making";
      const run = await ctx.runMutation(internal.propertyVideo.patch, {
        propertyId: args.propertyId,
        newRun: true,
        changes: { state: phase, phase, label: job.label || undefined },
      });
      await checkLater(ctx, args.propertyId, run);
      return { ok: true };
    }
    const run = await ctx.runMutation(internal.propertyVideo.patch, { propertyId: args.propertyId, newRun: true, changes: {} });
    const step = videoStep(filmToKeep(status.data) ? "making" : "planning", status.data);
    await apply(ctx, args.propertyId, run, context.slug, step, { name: context.filmName, at: context.filmAt, hasReels: context.hasReels });
    return { ok: true };
  },
});

type Package = { reels?: { file: string; label?: string; seconds?: number }[]; making?: boolean };

/** The tall phone reels are cut after the film. Wait for them, then copy them onto the property. */
export const fetchReels = internalAction({
  args: { propertyId: v.id("properties"), run: v.number(), n: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { propertyId, run, n } = args;
    const video = await ctx.runQuery(internal.propertyVideo.current, { propertyId });
    if (!video || video.run !== run || video.state !== "ready") return null;
    const pack = await worker<Package>(`${house(video.slug)}/package`);
    const reels = pack.ok ? pack.data.reels ?? [] : [];
    const making = pack.ok && pack.data.making === true;
    if (reels.length && !making) {
      const kept: { storageId: Id<"_storage">; label: string; seconds: number }[] = [];
      for (const reel of reels.slice(0, 3)) {
        const file = await workerFile(video.slug, reel.file);
        if (!file || file.size > 150 * 1024 * 1024) continue;
        kept.push({ storageId: await ctx.storage.store(file), label: (reel.label ?? "").slice(0, 80), seconds: Math.round(reel.seconds ?? 0) });
      }
      if (kept.length) await ctx.runMutation(internal.propertyVideo.saveReels, { propertyId, run, reels: kept });
      return null;
    }
    // Nothing being made and nothing there after a few looks: this house gets no reels.
    if ((!making && pack.ok && n >= 6) || n + 1 >= VIDEO_REEL_POLLS) return null;
    await ctx.scheduler.runAfter(VIDEO_POLL_SECONDS * 1000, internal.propertyVideoActions.fetchReels, { propertyId, run, n: n + 1 });
    return null;
  },
});
