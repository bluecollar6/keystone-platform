"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { house, statusOf, worker } from "./lib/videoWorker";
import { VIDEO_POLL_SECONDS, photoNumber, sceneCost } from "./lib/propertyVideo";

/**
 * Making a phone reel from the shots the agent chooses, from the property's
 * Social posts.
 *
 * A reel is cut by the video maker from the shots of the house's finished
 * film, so there is nothing to choose until the film is made. Cutting a reel
 * is free. Filming one shot again is not: that goes through the film editor's
 * own action (propertyVideoStudioActions.remakeScenes), with its price shown.
 */

type Refusal = { ok: false; message: string };
const no = (message: string): Refusal => ({ ok: false, message });

const WORKING = ["sending", "planning", "making"];
/** The video maker cuts three reels for a house. */
const REEL_NUMBERS = [1, 2, 3];
const MAX_REEL_SHOTS = 40;

type ReelShots = {
  shots?: { id?: string; photo?: string | null }[];
  reels?: { n?: number; label?: string; pick?: string[] }[];
};
type Pack = { making?: boolean; doing?: string | null; why?: string | null };

export type ReelView = {
  ok: true;
  /** The film is being made or changed: its shots cannot be used until that is done. */
  busy: boolean;
  /** A reel is being cut right now. */
  making: boolean;
  doing: string;
  /** Why this house has no reels, in the video maker's words, when it has none. */
  why: string;
  shots: {
    id: string;
    number: number;
    photo: string;
    photoUrl: string | null;
    /** What filming this shot again costs; 0 when it has no clip of its own to film again. */
    againUsd: number;
  }[];
  reels: { number: number; label: string; chosen: string[] }[];
};

/** The film's shots with this property's own pictures, and what each reel is cut from now. */
export const view = action({
  args: { propertyId: v.id("properties") },
  handler: async (ctx, args): Promise<ReelView | Refusal> => {
    const context = await ctx.runQuery(internal.propertyVideo.videoContext, { propertyId: args.propertyId, forMaking: false });
    if (!context.ok) return context;
    const place = house(context.slug);
    const [status, found, pack, urls] = await Promise.all([
      statusOf(context.slug),
      worker<ReelShots>(`${place}/walkthrough/reelshots`),
      worker<Pack>(`${place}/package`),
      ctx.runQuery(internal.propertyVideo.sentPhotoUrls, { propertyId: args.propertyId }),
    ]);
    if (!status.ok) return no(status.message);
    if (!found.ok) {
      return no(found.status === 404 ? "The video maker has to be restarted once before it can take your choice of shots." : found.message);
    }
    const plan = status.data.shots ?? [];
    return {
      ok: true as const,
      busy: WORKING.includes(context.state) || Boolean(status.data.job?.running),
      making: pack.ok && pack.data.making === true,
      doing: (pack.ok && pack.data.doing) || "",
      why: (pack.ok && pack.data.why) || "",
      shots: (found.data.shots ?? []).flatMap((shot, index) => {
        if (!shot.id) return [];
        const scene = plan.find((candidate) => candidate.photo && candidate.photo === shot.photo);
        const number = photoNumber(shot.photo ?? undefined);
        return [{
          id: shot.id,
          number: index + 1,
          photo: shot.photo ?? "",
          photoUrl: number ? urls[number - 1] ?? null : null,
          againUsd: scene && !scene.left && !scene.landing ? sceneCost(scene, status.data.takeCost) : 0,
        }];
      }),
      reels: (found.data.reels ?? []).flatMap((reel) =>
        reel.n && REEL_NUMBERS.includes(reel.n)
          ? [{ number: reel.n, label: reel.label ?? `Reel ${reel.n}`, chosen: reel.pick ?? [] }]
          : [],
      ),
    };
  },
});

/**
 * Cut one reel from the chosen shots. Free. An empty list gives the reel back
 * to the video maker's own choice. The new reel is copied onto the property
 * when it is done.
 */
export const make = action({
  args: { propertyId: v.id("properties"), reel: v.number(), shots: v.array(v.string()) },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() })),
  handler: async (ctx, args): Promise<{ ok: true } | Refusal> => {
    const context = await ctx.runQuery(internal.propertyVideo.videoContext, { propertyId: args.propertyId, forMaking: false });
    if (!context.ok) return context;
    if (WORKING.includes(context.state)) return no("Wait for the video maker to finish what it is doing first.");
    if (context.state !== "ready") return no("Make the promo video first. A reel is cut from its shots.");
    if (!REEL_NUMBERS.includes(args.reel)) return no("Choose reel 1, 2 or 3.");
    const shots = [...new Set(args.shots)];
    if (shots.some((id) => !/^s\d{1,4}$/.test(id))) return no("One of those shots is not in the film.");
    if (shots.length === 1) return no("Choose at least two shots for a reel.");
    if (shots.length > MAX_REEL_SHOTS) return no(`A reel takes up to ${MAX_REEL_SHOTS} shots.`);

    const asked = await worker<unknown>(`${house(context.slug)}/walkthrough`, {
      method: "POST",
      json: { action: "reels", only: args.reel, pick: shots },
      timeoutMs: 90_000,
    });
    if (!asked.ok) return no(asked.message);
    const video = await ctx.runQuery(internal.propertyVideo.current, { propertyId: args.propertyId });
    if (video?.state === "ready") {
      await ctx.scheduler.runAfter(VIDEO_POLL_SECONDS * 1000, internal.propertyVideoActions.fetchReels, {
        propertyId: args.propertyId,
        run: video.run,
        n: 0,
      });
    }
    return { ok: true };
  },
});
