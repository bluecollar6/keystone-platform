import type { FunctionArgs } from "convex/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { logger } from "./logger";
import { VIDEO_MAX_FILM_MB, VIDEO_POLL_SECONDS } from "./propertyVideo";
import type { VideoStep, WorkerShot, WorkerStatus } from "./propertyVideo";

/**
 * Talking to the video maker: one request, one file, and writing what it said
 * onto the property's video record. Used only from actions.
 */

const UNREACHABLE = "Could not reach the video maker. It may be switched off. Try again in a minute.";

type Reply<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/** One request to the video maker. Reads are tried up to three times; a request that starts work is sent once. */
export async function worker<T>(path: string, init: { method?: "GET" | "POST" | "PUT"; json?: unknown; form?: FormData; timeoutMs?: number } = {}): Promise<Reply<T>> {
  const base = process.env.VIDEO_MAKER_URL?.replace(/\/+$/, "");
  const password = process.env.VIDEO_MAKER_PASSWORD;
  if (!base || !password) return { ok: false, status: 0, message: "The video maker is not connected yet." };
  const method = init.method ?? "GET";
  const attempts = method === "GET" ? 3 : 1;
  let last: Reply<T> = { ok: false, status: 0, message: UNREACHABLE };
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
    try {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { "x-app-password": password, ...(init.json !== undefined ? { "content-type": "application/json" } : {}) },
        body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
        signal: AbortSignal.timeout(init.timeoutMs ?? 60_000),
      });
      if (response.ok) return { ok: true, data: (await response.json()) as T };
      let message = "";
      try {
        message = String(((await response.json()) as { error?: unknown }).error ?? "");
      } catch {
        // Not JSON: the status is all there is.
      }
      last = { ok: false, status: response.status, message: message || `The video maker answered ${response.status}.` };
      // A refusal is an answer; only a busy or failing server is asked again.
      if (response.status < 500 && response.status !== 429) return last;
    } catch (error) {
      logger.error("Could not reach the video maker", { path: path.split("?")[0], error: String(error) });
      last = { ok: false, status: 0, message: UNREACHABLE };
    }
  }
  return last;
}

/** A file of the house (its film, a poster, a reel), as bytes. */
export async function workerFile(slug: string, name: string, kind: "film" | "clip" = "film"): Promise<Blob | null> {
  const base = process.env.VIDEO_MAKER_URL?.replace(/\/+$/, "");
  const password = process.env.VIDEO_MAKER_PASSWORD;
  if (!base || !password) return null;
  try {
    const response = await fetch(
      `${base}/api/projects/${encodeURIComponent(slug)}/walkthrough/${kind}/${encodeURIComponent(name)}`,
      { headers: { "x-app-password": password }, signal: AbortSignal.timeout(5 * 60_000) },
    );
    if (!response.ok) return null;
    const type = name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".pdf") ? "application/pdf" : name.endsWith(".png") ? "image/png" : "application/octet-stream";
    return new Blob([await response.arrayBuffer()], { type });
  } catch (error) {
    logger.error("Could not fetch a file from the video maker", { error: String(error) });
    return null;
  }
}

export const house = (slug: string) => `/api/projects/${encodeURIComponent(slug)}`;
export const statusOf = (slug: string) => worker<WorkerStatus>(`${house(slug)}/walkthrough`, { timeoutMs: 90_000 });
export const press = (slug: string, button: "plan" | "make" | "scene" | "film", more: Record<string, unknown> = {}) =>
  worker<WorkerStatus>(`${house(slug)}/walkthrough`, { method: "POST", json: { action: button, ...more } });

export const checkLater = (ctx: ActionCtx, propertyId: Id<"properties">, run: number, n = 0, misses = 0) =>
  ctx.scheduler.runAfter(VIDEO_POLL_SECONDS * 1000, internal.propertyVideoActions.poll, { propertyId, run, n, misses });

/** Write a step into the record. A finished film is copied over first. */
/** Have one scene made again. The video maker films it, then cuts the film again with it. */
export async function startScene(slug: string, shots: WorkerShot[], photo: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const index = shots.findIndex((shot) => shot.photo === photo);
  if (index < 0 || shots[index].left || shots[index].landing) {
    return { ok: false, message: "That scene has no clip of its own in the film." };
  }
  const asked = await worker<WorkerStatus>(`${house(slug)}/walkthrough/scene`, {
    method: "PUT",
    json: { photo, again: true },
    timeoutMs: 90_000,
  });
  if (!asked.ok) return { ok: false, message: asked.message };
  const started = await press(slug, "scene", { only: index + 1 });
  return started.ok ? { ok: true } : { ok: false, message: started.message };
}

export async function apply(ctx: ActionCtx, propertyId: Id<"properties">, run: number, slug: string, step: VideoStep, kept: { name: string | null; at: number; hasReels: boolean }) {
  const patch = (changes: FunctionArgs<typeof internal.propertyVideo.patch>["changes"]) =>
    ctx.runMutation(internal.propertyVideo.patch, { propertyId, run, changes });
  if (step.kind === "working") return patch({ label: step.label, etaSeconds: step.etaSeconds });
  // A stopped job also records what is really planned, so the page offers the right next button.
  if (step.kind === "stopped") return patch({ state: "stopped", message: step.message, scenes: step.scenes });
  if (step.kind === "planned") {
    return patch({ state: "planned", scenes: step.scenes, estimateUsd: step.estimateUsd, upToUsd: step.upToUsd });
  }
  // The film is on the property already: nothing to copy. Reels not yet brought over are looked for again.
  if (kept.name === step.film.name && kept.at === step.film.at) {
    await patch({ state: "ready" });
    if (!kept.hasReels) await ctx.scheduler.runAfter(0, internal.propertyVideoActions.fetchReels, { propertyId, run, n: 0 });
    return null;
  }
  if (step.film.mb > VIDEO_MAX_FILM_MB) {
    return patch({ state: "stopped", message: `The film is made, but at ${step.film.mb} MB it is too large to bring over. Open it in the video maker.` });
  }
  await patch({ label: "Bringing the film over" });
  const film = await workerFile(slug, step.film.name);
  if (!film) {
    return patch({ state: "stopped", message: "The film is made, but it could not be brought over. Press Check again." });
  }
  const poster = step.poster ? await workerFile(slug, step.poster) : null;
  const saved = await ctx.runMutation(internal.propertyVideo.saveFilm, {
    propertyId,
    run,
    filmStorageId: await ctx.storage.store(film),
    posterStorageId: poster ? await ctx.storage.store(poster) : undefined,
    filmName: step.film.name,
    filmAt: step.film.at,
  });
  if (saved) await ctx.scheduler.runAfter(VIDEO_POLL_SECONDS * 1000, internal.propertyVideoActions.fetchReels, { propertyId, run, n: 0 });
  return null;
}

