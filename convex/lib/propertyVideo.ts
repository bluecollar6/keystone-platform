/**
 * The promo video: what the video maker says about a house, turned into what
 * the property page shows.
 *
 * The video maker is estate-vision's own app (photos in, a walk-through film
 * out). It runs as a separate worker; Estate Vision sends it the property's
 * photos, asks it to plan and then to make the film, and copies the finished
 * film back onto the property. Nothing here talks to it: these are the plain
 * rules, kept apart so they can be tested without a worker.
 */

/** Planning reads and sorts every photo. The video maker's own figure is $2 to $3. */
export const VIDEO_PLAN_ESTIMATE_USD = 3;
/** Fewer photos than this do not make a film worth paying for. */
export const VIDEO_MIN_PHOTOS = 8;
/** Photos sent to the video maker in one request. */
export const VIDEO_PHOTO_BATCH = 5;
/** How often a running job is checked, and for how long before giving up. */
export const VIDEO_POLL_SECONDS = 30;
export const VIDEO_MAX_POLLS = 600; // five hours
/** Checks in a row that may fail to reach the video maker before the job is marked stopped. */
export const VIDEO_MAX_MISSES = 10;
/** The reels are made after the film. They are waited for this many checks, then left. */
export const VIDEO_REEL_POLLS = 80;
/** A film larger than this is not copied onto the property. */
export const VIDEO_MAX_FILM_MB = 400;
/** A price that rose by more than this since it was shown is shown again before spending. */
export const VIDEO_PRICE_TOLERANCE_USD = 0.5;
/** The most scenes that can be lined up to be made again in one go. */
export const VIDEO_MAX_QUEUE = 12;

export const VIDEO_STATES = ["sending", "planning", "planned", "making", "ready", "stopped"] as const;
export type VideoState = (typeof VIDEO_STATES)[number];
/** The states in which the video maker is at work and is checked on a timer. */
export const VIDEO_WORKING: readonly VideoState[] = ["sending", "planning", "making"];

/** The parts of the video maker's status this app reads. Everything else is ignored. */
export type WorkerStatus = {
  job?: {
    action?: string;
    running?: boolean;
    code?: number | null;
    label?: string;
    eta?: number;
    noCredit?: boolean;
    log?: string[];
  } | null;
  shots?: WorkerShot[] | null;
  rules?: { house?: string; all?: string } | null;
  takeCost?: { worldlabs?: number; kling?: number } | null;
  estimate?: { dollars?: number; upTo?: number; atlasDollars?: number; sure?: number; atlas?: number } | null;
  films?: { name: string; share?: boolean; mb?: number; at?: number }[];
  filmPoster?: string | null;
};

/** One photo of the plan, as the video maker describes it. */
export type WorkerShot = {
  photo?: string;
  move?: string;
  prompt?: string;
  why?: string;
  endNext?: boolean;
  landing?: boolean;
  left?: boolean;
  alone?: boolean;
  films?: string;
  follows?: number;
  want?: number;
  scene?: { move?: string; reach?: string; side?: string; hold?: string[] };
  clips?: { file?: string; chosen?: boolean; checked?: boolean; clean?: number | null; summary?: string; problem?: string | null; model?: string | null }[];
};

export type WorkerFilm = { name: string; mb: number; at: number };

export type VideoStep =
  | { kind: "working"; label: string; etaSeconds?: number }
  | { kind: "planned"; scenes: number; estimateUsd: number; upToUsd: number }
  | { kind: "ready"; film: WorkerFilm; poster: string | null }
  | { kind: "stopped"; message: string; scenes: number };

const usd = (n: number) => Math.round(n * 100) / 100;

/** What making the planned film costs: the expected figure, and the most it can come to. */
export function makeEstimate(status: WorkerStatus): { estimateUsd: number; upToUsd: number; nothingToMake: boolean } {
  const e = status.estimate ?? {};
  const atlas = e.atlasDollars ?? 0;
  const estimateUsd = usd((e.dollars ?? 0) + atlas);
  return {
    estimateUsd,
    upToUsd: usd(Math.max(e.upTo ?? 0, e.dollars ?? 0) + atlas),
    nothingToMake: !e.sure && !e.atlas,
  };
}

/** The film to show: the smaller copy made for sharing when there is one. */
export function filmToKeep(status: WorkerStatus): WorkerFilm | null {
  const films = status.films ?? [];
  const pick = films.find((film) => film.share) ?? films[0];
  return pick ? { name: pick.name, mb: pick.mb ?? 0, at: pick.at ?? 0 } : null;
}

function lastLine(log: string[] | undefined): string {
  const lines = (log ?? []).map((line) => line.trim()).filter(Boolean);
  return (lines[lines.length - 1] ?? "").slice(0, 200);
}

/**
 * Where a planning or making job has got to, from the video maker's status.
 * `phase` is what this app last asked for.
 */
export function videoStep(phase: "planning" | "making", status: WorkerStatus): VideoStep {
  const job = status.job ?? null;
  // What is planned at the video maker right now. A plan put aside or never finished leaves none.
  const scenes = (status.shots ?? []).filter((shot) => !shot.left && !shot.landing).length;
  if (job?.running) {
    return {
      kind: "working",
      label: job.label || (phase === "planning" ? "Planning the video" : "Making the video"),
      etaSeconds: typeof job.eta === "number" && job.eta > 0 ? Math.round(job.eta) : undefined,
    };
  }
  if (job && job.code) {
    if (job.noCredit) {
      return { kind: "stopped", scenes, message: "The video account is out of credits. Add credits, then press Check again." };
    }
    // The planner's own AI account (Anthropic) has run dry: say so in plain words, not as a crash.
    if ((job.log ?? []).some((entry) => /credit balance is too low/i.test(entry))) {
      return {
        kind: "stopped",
        scenes,
        message: `The AI account the video maker uses to ${phase === "planning" ? "plan the film" : "check the film"} (Anthropic) has run out of credit, so it stopped. Add credit to that account, then ${phase === "planning" ? "plan the video again" : "press Check again"}.`,
      };
    }
    const line = lastLine(job.log);
    return {
      kind: "stopped",
      scenes,
      message: `The video maker stopped while ${phase === "planning" ? "planning" : "making the film"}${line ? `: ${line}` : "."}`,
    };
  }
  const film = filmToKeep(status);
  if (phase === "making") {
    if (film) return { kind: "ready", film, poster: status.filmPoster ?? null };
    return {
      kind: "stopped",
      scenes,
      message: "The video maker restarted before the film was finished. The clips already made are kept. Press Check again.",
    };
  }
  if (scenes > 0) {
    const { estimateUsd, upToUsd, nothingToMake } = makeEstimate(status);
    if (nothingToMake && film) return { kind: "ready", film, poster: status.filmPoster ?? null };
    return { kind: "planned", scenes, estimateUsd, upToUsd };
  }
  return {
    kind: "stopped",
    scenes,
    message: "The video maker restarted before the plan was finished. Nothing was made. Plan the video again.",
  };
}

/** "about 12 minutes", for a job's time left. */
export function etaText(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return "";
  if (seconds < 90) return "about a minute left";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} minutes left`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `about ${hours} hours left`;
}

/** "listing-07.jpg" is the seventh photo sent: 7. Zero when the name is not one of the video maker's. */
export function photoNumber(name: string | undefined): number {
  const match = String(name ?? "").match(/^listing-(\d+)\.\w+$/);
  return match ? Number(match[1]) : 0;
}

/** A file name safe to ask the video maker for: no folders, nothing odd. */
export function safeFileName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(name) && !name.includes("..");
}

/** What one more take of a scene costs: its own clip, and one for each scene chained after it. */
export function sceneCost(shot: WorkerShot, takeCost: WorkerStatus["takeCost"]): number {
  const each = shot.films === "worldlabs" ? takeCost?.worldlabs ?? 1.12 : takeCost?.kling ?? 0.69;
  return Math.round(each * (1 + (shot.follows ?? 0)) * 100) / 100;
}
