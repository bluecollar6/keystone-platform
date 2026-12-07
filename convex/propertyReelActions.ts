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
/** A track's name in the video maker's music library. */
const TRACK = /^[a-z0-9-]{1,40}$/;

type ReelShots = {
  /** Whether the video maker could rank the shots this time. */
  ranked?: boolean;
  shots?: {
    id?: string;
    photo?: string | null;
    room?: string | null;
    side?: string | null;
    weak?: boolean;
    suggested?: boolean;
    why?: string;
  }[];
  reels?: { n?: number; label?: string; pick?: string[]; music?: string; seconds?: number | null }[];
  tracks?: { name?: string; words?: string }[];
};
/** What is drawn over a reel. Text left out is not drawn. The pictures are the agent's own, from this site's file store. */
const reelGraphics = v.object({
  banner: v.optional(v.string()),
  hook: v.optional(v.string()),
  price: v.optional(v.string()),
  ask: v.optional(v.string()),
  rooms: v.boolean(),
  bar: v.boolean(),
  photoUrl: v.optional(v.string()),
  logoUrl: v.optional(v.string()),
});
/** A file in this site's own store, and nothing else: the video maker fetches it. */
const ownFile = (url: string | undefined) => {
  try {
    const parsed = new URL(url ?? "");
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".convex.cloud") ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
};
const line = (text: string | undefined, max: number) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, max) || undefined;
/** A reel of this many shots is suggested when the page does not say how many. */
const DEFAULT_SUGGESTED = 7;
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
    /** The room, as the video maker named it from the photos. Empty when it has no name. */
    room: string;
    inside: boolean;
    /** A room that rarely helps a reel: a secondary bath, a closet, a garage. */
    weak: boolean;
    /** The video maker would choose this shot itself, and why (or why not). */
    suggested: boolean;
    why: string;
  }[];
  /** False when the video maker could not rank the shots: nothing is suggested, and everything else still works. */
  ranked: boolean;
  /** `seconds`: the length asked for on this reel, or 0 when none was (it is then cut short, as before). */
  reels: { number: number; label: string; chosen: string[]; music: string; seconds: number }[];
  /** The music a reel can have. Made for the video maker, so it is cleared for these films. */
  tracks: { name: string; words: string }[];
};

/** The film's shots with this property's own pictures, and what each reel is cut from now. */
export const view = action({
  // `count`: how many shots a reel should have, so the video maker can suggest that many.
  args: { propertyId: v.id("properties"), count: v.optional(v.number()) },
  handler: async (ctx, args): Promise<ReelView | Refusal> => {
    const context = await ctx.runQuery(internal.propertyVideo.videoContext, { propertyId: args.propertyId, forMaking: false });
    if (!context.ok) return context;
    const place = house(context.slug);
    const [status, found, pack, urls] = await Promise.all([
      statusOf(context.slug),
      // Ranking the shots reads a still of each one the first time: allow it two minutes.
      worker<ReelShots>(`${place}/walkthrough/reelshots?suggest=${Math.min(16, Math.max(3, Math.round(args.count ?? DEFAULT_SUGGESTED)))}`, { timeoutMs: 120_000 }),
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
          room: (shot.room ?? "").slice(0, 60),
          inside: shot.side === "inside",
          weak: shot.weak === true,
          suggested: shot.suggested === true,
          why: (shot.why ?? "").slice(0, 120),
        }];
      }),
      ranked: found.data.ranked === true,
      tracks: (found.data.tracks ?? []).flatMap((track) =>
        track.name && TRACK.test(track.name) ? [{ name: track.name, words: (track.words ?? "").slice(0, 160) }] : [],
      ),
      reels: (found.data.reels ?? []).flatMap((reel) =>
        reel.n && REEL_NUMBERS.includes(reel.n)
          ? [{ number: reel.n, label: reel.label ?? `Reel ${reel.n}`, chosen: reel.pick ?? [], music: reel.music ?? "", seconds: reel.seconds ?? 0 }]
          : [],
      ),
    };
  },
});

/**
 * Cut one reel from the chosen shots, with the chosen music. Free. An empty
 * list gives the reel back to the video maker's own choice. The new reel is copied onto the property
 * when it is done.
 */
export const make = action({
  // `music`: a track from the video maker's library for this reel. Left out, the reel keeps the one it has.
  // `seconds`: how long the reel should run, 15 to 30.
  // `graphics`: the banner, hook line, price, ask, room names, bar and the agent's pictures drawn over it.
  args: { propertyId: v.id("properties"), reel: v.number(), shots: v.array(v.string()), music: v.optional(v.string()), seconds: v.optional(v.number()), graphics: v.optional(reelGraphics) },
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
    if (args.music !== undefined && !TRACK.test(args.music)) return no("Choose one of the music tracks listed.");
    if (args.seconds !== undefined && !(args.seconds >= 15 && args.seconds <= 30)) return no("A reel runs 15 to 30 seconds.");

    const asked = await worker<unknown>(`${house(context.slug)}/walkthrough`, {
      method: "POST",
      json: { action: "reels", only: args.reel, pick: shots, ...(args.music ? { music: args.music } : {}), ...(args.seconds ? { seconds: Math.round(args.seconds) } : {}),
        ...(args.graphics
          ? {
              graphics: {
                rooms: args.graphics.rooms,
                bar: args.graphics.bar,
                banner: line(args.graphics.banner, 34),
                hook: line(args.graphics.hook, 80),
                price: line(args.graphics.price, 16),
                ask: line(args.graphics.ask, 40),
                photoUrl: ownFile(args.graphics.photoUrl),
                logoUrl: ownFile(args.graphics.logoUrl),
              },
            }
          : {}),
      },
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
