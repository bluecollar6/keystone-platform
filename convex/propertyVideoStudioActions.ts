"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { apply, checkLater, house, press, startScene, statusOf, worker, workerFile } from "./lib/videoWorker";
import {
  VIDEO_MAX_FILM_MB,
  VIDEO_MAX_QUEUE,
  VIDEO_PRICE_TOLERANCE_USD,
  filmToKeep,
  makeEstimate,
  photoNumber,
  safeFileName,
  sceneCost,
  videoStep,
} from "./lib/propertyVideo";
import type { WorkerStatus } from "./lib/propertyVideo";

/**
 * Changing a film from the property page: the plan before it is paid for, one
 * scene, which take is used, the rules for this house, the editor to talk to,
 * the full-quality film and the listing kit.
 *
 * Every change goes through the video maker's own routes, the same ones its
 * own pages use, so a film changed here is made exactly as one changed there.
 * Changes to the plan are free. Anything that spends has its price on the
 * button, and the price is checked again before the video maker is asked.
 */

type Refusal = { ok: false; message: string };
const no = (message: string): Refusal => ({ ok: false, message });
const done = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));
type Done = { ok: true } | Refusal;

const WORKING = ["sending", "planning", "making"];
const BUSY = "Wait for the video maker to finish what it is doing first.";

type Open = { ok: true; slug: string; state: string; filmName: string | null; filmAt: number; hasReels: boolean };

async function open(ctx: ActionCtx, propertyId: Id<"properties">, { idle = true } = {}): Promise<Open | Refusal> {
  const context: Open | Refusal = await ctx.runQuery(internal.propertyVideo.videoContext, { propertyId, forMaking: false });
  if (!context.ok) return context;
  if (idle && WORKING.includes(context.state)) return no(BUSY);
  return context;
}

/** After a free change: the record shows the plan and its new price, or the film when nothing is left to make. */
async function settle(ctx: ActionCtx, propertyId: Id<"properties">, context: Open, status: WorkerStatus) {
  const run = await ctx.runMutation(internal.propertyVideo.patch, { propertyId, changes: {} });
  const { nothingToMake } = makeEstimate(status);
  const step = videoStep(nothingToMake && filmToKeep(status) ? "making" : "planning", status);
  await apply(ctx, propertyId, run, context.slug, step, { name: context.filmName, at: context.filmAt, hasReels: context.hasReels });
}

/** A paid job has started: the record follows it. */
async function follow(ctx: ActionCtx, propertyId: Id<"properties">, phase: "planning" | "making", label: string, queue: string[] = []) {
  const run = await ctx.runMutation(internal.propertyVideo.patch, {
    propertyId,
    newRun: true,
    changes: { state: phase, phase, label, queue },
  });
  await checkLater(ctx, propertyId, run);
}

/** The plan, scene by scene, with this property's own pictures. */
export type StudioScene = {
  photo: string;
  position: number;
  photoUrl: string | null;
  kind: "scene" | "landing" | "left";
  move: string;
  prompt: string;
  why: string;
  endNext: boolean;
  filmedBy: "worldlabs" | "kling";
  canWorldLabs: boolean;
  settings: { move: "in" | "back"; reach: string; side: string; hold: string[] };
  againUsd: number;
  waiting: boolean;
  takes: { file: string; chosen: boolean; score: number | null; summary: string; problem: string | null }[];
};
export type StudioView = {
  ok: true;
  busy: boolean;
  houseRules: string;
  hasFilm: boolean;
  fullFilm: { name: string; mb: number } | null;
  estimateUsd: number;
  upToUsd: number;
  nothingToMake: boolean;
  scenes: StudioScene[];
};

export const view = action({
  args: { propertyId: v.id("properties") },
  handler: async (ctx, args): Promise<StudioView | Refusal> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    const status = await statusOf(context.slug);
    if (!status.ok) return no(status.message);
    const urls: (string | null)[] = await ctx.runQuery(internal.propertyVideo.sentPhotoUrls, { propertyId: args.propertyId });
    const data = status.data;
    const full = (data.films ?? []).find((film) => !film.share) ?? null;
    return {
      ok: true as const,
      busy: Boolean(data.job?.running),
      houseRules: data.rules?.house ?? "",
      hasFilm: Boolean(filmToKeep(data)),
      fullFilm: full && full.name !== filmToKeep(data)?.name ? { name: full.name, mb: full.mb ?? 0 } : null,
      ...makeEstimate(data),
      scenes: (data.shots ?? []).map((shot, index): StudioScene => {
        const number = photoNumber(shot.photo);
        return {
          photo: shot.photo ?? "",
          position: index + 1,
          photoUrl: number ? urls[number - 1] ?? null : null,
          kind: shot.left ? ("left" as const) : shot.landing ? ("landing" as const) : ("scene" as const),
          move: shot.move ?? "",
          prompt: shot.prompt ?? "",
          why: shot.why ?? "",
          endNext: Boolean(shot.endNext),
          filmedBy: shot.films === "worldlabs" ? ("worldlabs" as const) : ("kling" as const),
          canWorldLabs: Boolean(shot.alone),
          settings: {
            move: shot.scene?.move === "back" ? ("back" as const) : ("in" as const),
            reach: shot.scene?.reach ?? "normal",
            side: shot.scene?.side ?? "auto",
            hold: shot.scene?.hold ?? [],
          },
          againUsd: sceneCost(shot, data.takeCost),
          waiting: (shot.want ?? 0) > 0,
          takes: (shot.clips ?? []).map((clip) => ({
            file: clip.file ?? "",
            chosen: Boolean(clip.chosen),
            score: clip.checked ? clip.clean ?? null : null,
            summary: clip.summary ?? "",
            problem: clip.problem ?? null,
          })),
        };
      }),
    };
  },
});

/** The plan as the agent changed it: the order, what is left out, what links, and each scene's words. Free. */
export const savePlan = action({
  args: {
    propertyId: v.id("properties"),
    shots: v.array(v.object({ photo: v.string(), cut: v.boolean(), endNext: v.boolean(), prompt: v.optional(v.string()) })),
  },
  returns: done,
  handler: async (ctx, args): Promise<Done> => {
    const context = await open(ctx, args.propertyId);
    if (!context.ok) return context;
    if (!args.shots.length || args.shots.length > 80 || args.shots.some((shot) => !photoNumber(shot.photo))) {
      return no("That plan could not be read. Close the editor and open it again.");
    }
    const saved = await worker<WorkerStatus>(`${house(context.slug)}/walkthrough/plan`, {
      method: "PUT",
      json: { shots: args.shots.map((shot) => ({ ...shot, prompt: shot.prompt?.slice(0, 600) })) },
      timeoutMs: 90_000,
    });
    if (!saved.ok) return no(saved.message);
    await settle(ctx, args.propertyId, context, saved.data);
    return { ok: true };
  },
});

/** Rules for this house, read the next time the film is planned. Free. */
export const saveRules = action({
  args: { propertyId: v.id("properties"), house: v.string() },
  returns: done,
  handler: async (ctx, args): Promise<Done> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    // Only this house's rules: the rules for every house belong to the video maker's owner.
    const saved = await worker<WorkerStatus>(`${house(context.slug)}/walkthrough/rules`, {
      method: "PUT",
      json: { house: args.house.slice(0, 2000) },
      timeoutMs: 90_000,
    });
    return saved.ok ? { ok: true } : no(saved.message);
  },
});

/** Plan the film afresh, with the rules as they now stand. The old plan and film are put aside, not deleted. */
export const planAgain = action({
  args: { propertyId: v.id("properties") },
  returns: done,
  handler: async (ctx, args): Promise<Done> => {
    const context = await open(ctx, args.propertyId);
    if (!context.ok) return context;
    const started = await press(context.slug, "plan", { setAside: true });
    if (!started.ok) return no(started.message);
    await follow(ctx, args.propertyId, "planning", "Planning the video");
    return { ok: true };
  },
});

/** One scene's settings: who films it, how the camera moves, what is held still, its words. Free until it is made. */
export const editScene = action({
  args: {
    propertyId: v.id("properties"),
    photo: v.string(),
    engine: v.optional(v.union(v.literal("worldlabs"), v.literal("kling"))),
    move: v.optional(v.union(v.literal("in"), v.literal("back"))),
    reach: v.optional(v.union(v.literal("short"), v.literal("normal"), v.literal("far"))),
    side: v.optional(v.union(v.literal("auto"), v.literal("left"), v.literal("right"))),
    hold: v.optional(v.array(v.union(v.literal("mirror"), v.literal("screen")))),
    prompt: v.optional(v.string()),
  },
  returns: done,
  handler: async (ctx, { propertyId, ...scene }): Promise<Done> => {
    const context = await open(ctx, propertyId);
    if (!context.ok) return context;
    if (!photoNumber(scene.photo)) return no("That scene is not in the plan.");
    const saved = await worker<WorkerStatus>(`${house(context.slug)}/walkthrough/scene`, {
      method: "PUT",
      json: { ...scene, prompt: scene.prompt?.slice(0, 600) },
      timeoutMs: 90_000,
    });
    if (!saved.ok) return no(saved.message);
    await settle(ctx, propertyId, context, saved.data);
    return { ok: true };
  },
});

/** Make one or several scenes again, one after the other, and cut the film with them. `shownUsd` is the price the button showed. */
export const remakeScenes = action({
  args: { propertyId: v.id("properties"), photos: v.array(v.string()), shownUsd: v.number() },
  returns: done,
  handler: async (ctx, args): Promise<Done> => {
    const context = await open(ctx, args.propertyId);
    if (!context.ok) return context;
    const photos = [...new Set(args.photos)];
    if (!photos.length) return no("Choose a scene to make again.");
    if (photos.length > VIDEO_MAX_QUEUE) return no(`Up to ${VIDEO_MAX_QUEUE} scenes can be lined up at once.`);
    const status = await statusOf(context.slug);
    if (!status.ok) return no(status.message);
    const shots = status.data.shots ?? [];
    let cost = 0;
    for (const photo of photos) {
      const shot = shots.find((s) => s.photo === photo);
      if (!shot || shot.left || shot.landing) return no("One of those scenes has no clip of its own in the film.");
      cost += sceneCost(shot, status.data.takeCost);
    }
    if (cost > args.shownUsd + VIDEO_PRICE_TOLERANCE_USD) {
      return no(`The price has changed to about $${cost.toFixed(2)}. Nothing was spent. Check it and press again.`);
    }
    // The video maker makes one scene at a time: the first starts now, the rest wait their turn.
    const started = await startScene(context.slug, shots, photos[0]);
    if (!started.ok) return no(started.message);
    const rest = photos.slice(1);
    await follow(
      ctx,
      args.propertyId,
      "making",
      rest.length ? `Making the first scene again (${rest.length} more waiting)` : "Making the scene again",
      rest,
    );
    return { ok: true };
  },
});

/** Use a different take of a scene, and cut the film again with it. Free: nothing new is filmed. */
export const chooseTake = action({
  args: { propertyId: v.id("properties"), photo: v.string(), file: v.string() },
  returns: done,
  handler: async (ctx, args): Promise<Done> => {
    const context = await open(ctx, args.propertyId);
    if (!context.ok) return context;
    if (!safeFileName(args.file)) return no("That take is not on this scene.");
    const chosen = await worker<WorkerStatus>(`${house(context.slug)}/walkthrough/take`, {
      method: "PUT",
      json: { photo: args.photo, chosen: args.file },
      timeoutMs: 90_000,
    });
    if (!chosen.ok) return no(chosen.message);
    const started = await press(context.slug, "film");
    if (!started.ok) return no(started.message);
    await follow(ctx, args.propertyId, "making", "Cutting the film");
    return { ok: true };
  },
});

type Pack = {
  reels?: unknown[];
  why?: string | null;
  making?: boolean;
  kit?: {
    posts?: { id?: string; kind?: string; text?: string; hashtags?: string[] }[];
    email?: { subject?: string; text?: string };
    flyer?: { pdfUrl?: string | null };
  } | null;
};

/** The listing kit the video maker writes after a film: posts and an announcement email. */
export type KitView = {
  ok: true;
  making: boolean;
  posts: { kind: string; text: string }[];
  email: { subject: string; text: string } | null;
  flyer: string | null;
};

export const kit = action({
  args: { propertyId: v.id("properties") },
  handler: async (ctx, args): Promise<KitView | Refusal> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    const pack = await worker<Pack>(`${house(context.slug)}/package`);
    if (!pack.ok) return no(pack.message);
    const found = pack.data.kit;
    return {
      ok: true as const,
      making: Boolean(pack.data.making),
      posts: (found?.posts ?? []).map((post) => ({
        kind: (post.kind ?? "").replace(/-/g, " "),
        text: [post.text ?? "", (post.hashtags ?? []).join(" ")].filter(Boolean).join("\n\n"),
      })),
      email: found?.email?.text ? { subject: found.email.subject ?? "", text: found.email.text } : null,
      flyer: found?.flyer?.pdfUrl ? decodeURIComponent(found.flyer.pdfUrl.split("/").pop() ?? "") : null,
    };
  },
});

const HOUR = 60 * 60 * 1000;

/**
 * A link to one of the house's files: a take to watch, the full-quality film,
 * the kit's flyer. The file is copied over for the link and removed later.
 */
export const fileLink = action({
  args: { propertyId: v.id("properties"), kind: v.union(v.literal("take"), v.literal("full"), v.literal("flyer")), name: v.string() },
  handler: async (ctx, args): Promise<{ ok: true; url: string } | Refusal> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    if (!safeFileName(args.name)) return no("That file is not part of this video.");
    if (args.kind === "full") {
      const status = await statusOf(context.slug);
      if (!status.ok) return no(status.message);
      const film = (status.data.films ?? []).find((f) => f.name === args.name);
      if (!film) return no("That film is no longer there. Close the editor and open it again.");
      if ((film.mb ?? 0) > VIDEO_MAX_FILM_MB) return no(`At ${film.mb} MB the full-quality film is too large to bring over.`);
    }
    const file = await workerFile(context.slug, args.name, args.kind === "take" ? "clip" : "film");
    if (!file) return no("The file could not be brought over. Try again.");
    const storageId = await ctx.storage.store(file);
    await ctx.scheduler.runAfter(args.kind === "full" ? 24 * HOUR : 2 * HOUR, internal.propertyVideo.deleteFile, { storageId });
    const url = await ctx.storage.getUrl(storageId);
    return url ? { ok: true, url } : no("The file could not be brought over. Try again.");
  },
});

// ─── The editor: a conversation about this film ──────────────────────

type Chat = {
  items?: { kind?: string; text?: string; id?: string; summary?: string; costNote?: string; state?: string; result?: string | null; title?: string }[];
  busy?: boolean;
  doing?: string;
  watching?: boolean;
  suggest?: string | null;
};

export type ChatItem = { kind: "card" | "you" | "editor" | "note"; id: string; text: string; cost: string; state: string; result: string };

export type ChatView = { ok: true; busy: boolean; doing: string; suggest: string | null; items: ChatItem[] };

async function chatView(ctx: ActionCtx, propertyId: Id<"properties">, context: Open, chat: Chat): Promise<ChatView> {
  // The editor can start a paid job when the agent presses Yes on its card. The record then follows that job.
  if (chat.watching && !WORKING.includes(context.state)) {
    const status = await statusOf(context.slug);
    if (status.ok && status.data.job?.running) {
      await follow(ctx, propertyId, status.data.job.action === "plan" ? "planning" : "making", status.data.job.label || "Making the video");
    }
  }
  return {
    ok: true as const,
    busy: Boolean(chat.busy),
    doing: chat.doing ?? "",
    suggest: chat.suggest ?? null,
    items: (chat.items ?? []).flatMap((item): ChatItem[] => {
      if (item.kind === "card") {
        return [{ kind: "card", id: item.id ?? "", text: item.summary ?? "", cost: item.costNote ?? "", state: item.state ?? "", result: item.result ?? "" }];
      }
      const kind = item.kind === "you" ? "you" : item.kind === "assistant" ? "editor" : "note";
      const text = item.text ?? item.title ?? "";
      return text ? [{ kind, id: "", text, cost: "", state: "", result: "" }] : [];
    }),
  };
}

/** The conversation so far. */
export const chat = action({
  args: { propertyId: v.id("properties") },
  handler: async (ctx, args): Promise<ChatView | Refusal> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    const got = await worker<Chat>(`${house(context.slug)}/assistant`);
    return got.ok ? chatView(ctx, args.propertyId, context, got.data) : no(got.message);
  },
});

/** Say something to the editor. Each message costs a few cents of the video maker's own account. */
export const chatSend = action({
  args: { propertyId: v.id("properties"), text: v.string() },
  handler: async (ctx, args): Promise<ChatView | Refusal> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    const text = args.text.trim().slice(0, 1500);
    if (!text) return no("Type something first.");
    const got = await worker<Chat>(`${house(context.slug)}/assistant`, { method: "POST", json: { text } });
    return got.ok ? chatView(ctx, args.propertyId, context, got.data) : no(got.message);
  },
});

/** Yes or No on one of the editor's cards. Yes is the only way the editor can spend or replace the film. */
export const chatAnswer = action({
  args: { propertyId: v.id("properties"), id: v.string(), yes: v.boolean() },
  handler: async (ctx, args): Promise<ChatView | Refusal> => {
    const context = await open(ctx, args.propertyId, { idle: false });
    if (!context.ok) return context;
    if (args.yes && WORKING.includes(context.state)) return no(BUSY);
    const got = await worker<Chat>(`${house(context.slug)}/assistant/answer`, {
      method: "POST",
      json: { id: args.id.slice(0, 80), yes: args.yes },
      timeoutMs: 90_000,
    });
    return got.ok ? chatView(ctx, args.propertyId, context, got.data) : no(got.message);
  },
});
