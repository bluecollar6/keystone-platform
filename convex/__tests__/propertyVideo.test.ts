import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { etaText, filmToKeep, makeEstimate, photoNumber, safeFileName, sceneCost, videoStep } from "../lib/propertyVideo";
import type { WorkerStatus } from "../lib/propertyVideo";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * A stand-in for the video maker: it answers the same addresses with the same
 * shapes, and keeps a note of everything it was asked.
 */
function fakeWorker() {
  const asked: { method: string; path: string; password: string | null; files: number; body: unknown }[] = [];
  const state = {
    photos: 0,
    // What each look at the status says, in order; the last one repeats.
    statuses: [] as WorkerStatus[],
    pack: { reels: [] as { file: string; label: string; seconds: number }[], making: false },
    // The film's shots and each reel's chosen shots. Null: a video maker from before reels took a choice.
    reelShots: null as null | Record<string, unknown>,
    refuse: null as null | { path: string; status: number; error: string },
    down: false,
    // Names of photos the video maker turns away (too small, unreadable).
    skip: [] as string[],
    chat: { items: [] as unknown[], busy: false, watching: false, suggest: "Is anything missing from the film?" } as Record<string, unknown>,
  };
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (state.down) throw new Error("connect ECONNREFUSED");
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const form = init?.body instanceof FormData ? init.body : null;
    const sentNames = form ? form.getAll("photos").map((file) => (file as File).name) : [];
    const files = sentNames.length;
    asked.push({
      method,
      path: url.pathname,
      password: headers.get("x-app-password"),
      files,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    if (headers.get("x-app-password") !== "secret") return json({ error: "Sign in first." }, 401);
    if (state.refuse && url.pathname.endsWith(state.refuse.path) && method === "POST") {
      return json({ error: state.refuse.error }, state.refuse.status);
    }
    if (method === "POST" && url.pathname === "/api/projects") return json({ project: { slug: "1-a-st-cape-coral" } });
    if (method === "POST" && url.pathname.endsWith("/photos")) {
      const skipped = sentNames.filter((name) => state.skip.includes(name));
      state.photos += files - skipped.length;
      return json({ added: files - skipped.length, skipped: skipped.map((name) => ({ name, reason: "too small" })) });
    }
    if (url.pathname.includes("/assistant")) return json(state.chat);
    if (method === "PUT") return json(state.statuses[0] ?? {});
    if (url.pathname.includes("/walkthrough/clip/")) return new Response(new Uint8Array(16), { status: 200 });
    if (url.pathname.endsWith("/walkthrough")) {
      if (method === "POST") return json({});
      return json(state.statuses.length > 1 ? state.statuses.shift() : state.statuses[0] ?? {});
    }
    if (url.pathname.endsWith("/walkthrough/reelshots") && state.reelShots) return json(state.reelShots);
    if (url.pathname.endsWith("/package")) return json(state.pack);
    if (url.pathname.includes("/walkthrough/film/")) return new Response(new Uint8Array(32), { status: 200 });
    return json({ error: "Not found." }, 404);
  });
  return { asked, state, fetchMock };
}

const PLANNING: WorkerStatus = { job: { action: "plan", running: true, code: null, label: "Sorting the photos into rooms", eta: 400 } };
const PLANNED: WorkerStatus = {
  job: { action: "plan", running: false, code: 0 },
  shots: [{}, {}, { left: true }, { landing: true }, {}],
  estimate: { sure: 2, dollars: 1.12, upTo: 2.24, atlas: 1, atlasDollars: 0.99 },
  films: [],
};
const MAKING: WorkerStatus = { ...PLANNED, job: { action: "make", running: true, code: null, label: "Making and checking the clips", eta: 1800 } };
const MADE: WorkerStatus = {
  ...PLANNED,
  job: { action: "make", running: false, code: 0 },
  estimate: { sure: 0, dollars: 0, atlas: 0, atlasDollars: 0 },
  films: [
    { name: "house-smooth.mp4", share: false, mb: 143 },
    { name: "house-smooth-share.mp4", share: true, mb: 43 },
  ],
  filmPoster: "house-poster.jpg",
};

async function setup(photos = 8) {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const propertyId = await asA.mutation(api.properties.create, { address: "1 A St", city: "Cape Coral", state: "FL" });
  const storageIds: Id<"_storage">[] = [];
  for (let i = 0; i < photos; i++) {
    storageIds.push(
      await t.run(async (ctx) => {
        const id = await ctx.storage.store(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));
        await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(id, { contentType: "image/jpeg" });
        return id;
      }),
    );
  }
  if (storageIds.length) await asA.mutation(api.properties.addPhotos, { propertyId, storageIds });
  const video = async () => (await asA.query(api.properties.get, { id: propertyId }))!;
  return { t, asA, asB, propertyId, video };
}

let worker: ReturnType<typeof fakeWorker>;

beforeEach(() => {
  vi.useFakeTimers();
  worker = fakeWorker();
  vi.stubGlobal("fetch", worker.fetchMock);
  process.env.VIDEO_MAKER_URL = "https://video.example/";
  process.env.VIDEO_MAKER_PASSWORD = "secret";
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete process.env.VIDEO_MAKER_URL;
  delete process.env.VIDEO_MAKER_PASSWORD;
});

describe("promo video", () => {
  it("says so and asks the video maker nothing when it is not connected", async () => {
    delete process.env.VIDEO_MAKER_PASSWORD;
    const { asA, propertyId, video } = await setup();
    expect((await video()).video).toMatchObject({ connected: false, planEstimateUsd: 3, minPhotos: 8 });
    expect(await asA.action(api.propertyVideoActions.plan, { propertyId })).toMatchObject({ ok: false, message: expect.stringContaining("not connected") });
    expect(worker.fetchMock).not.toHaveBeenCalled();
  });

  it("will not plan with too few photos, or for another workspace's property", async () => {
    const few = await setup(3);
    expect(await few.asA.action(api.propertyVideoActions.plan, { propertyId: few.propertyId })).toMatchObject({ ok: false, message: expect.stringContaining("at least 8 photos") });
    const full = await setup();
    for (const call of [
      full.asB.action(api.propertyVideoActions.plan, { propertyId: full.propertyId }),
      full.asB.action(api.propertyVideoActions.make, { propertyId: full.propertyId, shownUsd: 99 }),
      full.asB.action(api.propertyVideoActions.refresh, { propertyId: full.propertyId }),
    ]) {
      expect(await call).toEqual({ ok: false, message: "Property not found." });
    }
    expect(worker.fetchMock).not.toHaveBeenCalled();
  });

  it("sends the photos, plans, shows the price, makes the film only at that price, and brings it back", async () => {
    const { t, asA, propertyId, video } = await setup();
    worker.state.statuses = [PLANNING, PLANNED];

    expect(await asA.action(api.propertyVideoActions.plan, { propertyId })).toEqual({ ok: true });
    expect((await video()).property.video).toMatchObject({ slug: "1-a-st-cape-coral", state: "sending", photosTotal: 8 });
    // A second press while it is working starts nothing.
    expect(await asA.action(api.propertyVideoActions.plan, { propertyId })).toMatchObject({ ok: false });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(worker.asked[0]).toMatchObject({ method: "POST", path: "/api/projects", body: { name: "1 A St, Cape Coral, FL" }, password: "secret" });
    expect(worker.asked.filter((call) => call.path.endsWith("/photos")).map((call) => call.files)).toEqual([5, 3]);
    expect(worker.asked.filter((call) => call.method === "POST" && call.path.endsWith("/walkthrough")).map((call) => call.body)).toEqual([{ action: "plan" }]);
    expect((await video()).property.video).toMatchObject({
      state: "planned", scenes: 3, estimateUsd: 2.11, upToUsd: 3.23, photosSent: 8, photosAdded: 8,
    });

    // The price went up since it was shown: nothing is made, and the new price is on the record.
    worker.state.statuses = [{ ...PLANNED, estimate: { sure: 4, dollars: 2.24, upTo: 4.48, atlas: 1, atlasDollars: 0.99 } }];
    expect(await asA.action(api.propertyVideoActions.make, { propertyId, shownUsd: 2.11 })).toMatchObject({ ok: false, message: expect.stringContaining("$3.23") });
    expect(worker.asked.some((call) => (call.body as { action?: string } | null)?.action === "make")).toBe(false);
    expect((await video()).property.video).toMatchObject({ state: "planned", estimateUsd: 3.23 });

    worker.state.statuses = [{ ...PLANNED, estimate: { sure: 4, dollars: 2.24, upTo: 4.48, atlas: 1, atlasDollars: 0.99 } }, MAKING, MADE];
    worker.state.pack = { reels: [{ file: "house-reel-1.mp4", label: "The pool", seconds: 21 }], making: false };
    expect(await asA.action(api.propertyVideoActions.make, { propertyId, shownUsd: 3.23 })).toEqual({ ok: true });
    expect((await video()).property.video).toMatchObject({ state: "making" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const done = await video();
    expect(done.property.video).toMatchObject({ state: "ready", filmName: "house-smooth-share.mp4" });
    expect(done.video.filmUrl).toEqual(expect.any(String));
    expect(done.video.posterUrl).toEqual(expect.any(String));
    expect(done.video.reels).toMatchObject([{ label: "The pool", seconds: 21, url: expect.any(String) }]);
    // The copy made for sharing is the one brought over, never the 143 MB original.
    expect(worker.asked.filter((call) => call.path.includes("/film/")).map((call) => call.path.split("/").at(-1))).toEqual([
      "house-smooth-share.mp4", "house-poster.jpg", "house-reel-1.mp4",
    ]);
    // Making it a second time is refused.
    expect(await asA.action(api.propertyVideoActions.make, { propertyId, shownUsd: 99 })).toMatchObject({ ok: false });
  });

  it("stops with the reason when the video account runs out of credits, and Check again picks the job back up", async () => {
    const { t, asA, propertyId, video } = await setup();
    worker.state.statuses = [{ job: { action: "plan", running: false, code: 1, noCredit: true, log: ["out of credits"] } }];
    await asA.action(api.propertyVideoActions.plan, { propertyId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await video()).property.video).toMatchObject({ state: "stopped", message: expect.stringContaining("out of credits") });

    worker.state.statuses = [PLANNED];
    expect(await asA.action(api.propertyVideoActions.refresh, { propertyId })).toEqual({ ok: true });
    expect((await video()).property.video).toMatchObject({ state: "planned", scenes: 3 });
    expect((await video()).property.video?.message).toBeUndefined();
  });

  it("marks the job stopped when the video maker stops answering, and when it refuses the plan", async () => {
    const first = await setup();
    worker.state.statuses = [PLANNING];
    await first.asA.action(api.propertyVideoActions.plan, { propertyId: first.propertyId });
    // The photos go, the plan starts, then the video maker goes away.
    const original = worker.fetchMock.getMockImplementation()!;
    worker.fetchMock.mockImplementation(async (input, init) => {
      if ((init?.method ?? "GET") === "GET") throw new Error("connect ECONNREFUSED");
      return original(input, init);
    });
    await first.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await first.video()).property.video).toMatchObject({ state: "stopped", message: expect.stringContaining("has not answered") });

    worker.fetchMock.mockImplementation(original);
    const second = await setup();
    worker.state.refuse = { path: "/walkthrough", status: 400, error: "Import the listing photos first." };
    await second.asA.action(api.propertyVideoActions.plan, { propertyId: second.propertyId });
    await second.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await second.video()).property.video).toMatchObject({ state: "stopped", message: expect.stringContaining("Import the listing photos first.") });
  });
});

describe("reading the video maker's status", () => {
  it("turns a status into the step the page shows", () => {
    expect(videoStep("planning", PLANNING)).toEqual({ kind: "working", label: "Sorting the photos into rooms", etaSeconds: 400 });
    expect(videoStep("planning", PLANNED)).toEqual({ kind: "planned", scenes: 3, estimateUsd: 2.11, upToUsd: 3.23 });
    expect(videoStep("making", MADE)).toEqual({ kind: "ready", film: { name: "house-smooth-share.mp4", mb: 43, at: 0 }, poster: "house-poster.jpg" });
    // A house whose film already exists is ready, not waiting to be paid for again.
    expect(videoStep("planning", MADE).kind).toBe("ready");
    // A restart loses the job: the record must not sit on "making" for ever.
    expect(videoStep("making", { ...PLANNED, job: null })).toMatchObject({ kind: "stopped", message: expect.stringContaining("restarted") });
    expect(videoStep("planning", { job: null })).toMatchObject({ kind: "stopped" });
    expect(videoStep("making", { job: { action: "make", running: false, code: 1, log: ["step 2", "Kling refused the photo", " "] } })).toEqual({
      kind: "stopped", scenes: 0, message: "The video maker stopped while making the film: Kling refused the photo",
    });
    // The planner's AI account running dry is said in plain words, and no stale plan is reported.
    const dry = videoStep("planning", { job: { action: "plan", running: false, code: 1, log: ["BadRequestError: 400 Your credit balance is too low to access the Anthropic API.", "Sorting the photos into rooms failed (exit 1)."] } });
    expect(dry).toMatchObject({ kind: "stopped", scenes: 0 });
    expect(dry.kind === "stopped" && dry.message).toContain("(Anthropic) has run out of credit");
    expect(dry.kind === "stopped" && dry.message).toContain("plan the video again");
  });

  it("works out the price and the film to keep", () => {
    expect(makeEstimate(PLANNED)).toEqual({ estimateUsd: 2.11, upToUsd: 3.23, nothingToMake: false });
    expect(makeEstimate({})).toEqual({ estimateUsd: 0, upToUsd: 0, nothingToMake: true });
    expect(filmToKeep({ films: [{ name: "a.mp4", at: 7 }] })).toEqual({ name: "a.mp4", mb: 0, at: 7 });
    expect(filmToKeep({})).toBeNull();
    expect([etaText(undefined), etaText(40), etaText(700), etaText(5400)]).toEqual(["", "about a minute left", "about 12 minutes left", "about 1.5 hours left"]);
  });
});

const SHOTS = [
  { photo: "listing-02.jpg", move: "push in", prompt: "slow push in toward the entry", why: "Head-on.", films: "worldlabs", alone: true, follows: 0, scene: { move: "in", reach: "far", side: "auto", hold: ["mirror"] }, clips: [{ file: "02.t1.mp4", chosen: true, checked: true, clean: 5, summary: "Clean." }, { file: "02.t2.mp4", chosen: false, checked: true, clean: 2, problem: "2s: warp: the door bends" }] },
  { photo: "listing-01.jpg", move: "orbit left", prompt: "orbit left around the sofa", endNext: true, films: "kling", alone: false, follows: 1, want: 1, clips: [] },
  { photo: "listing-03.jpg", landing: true, films: "kling" },
  { photo: "listing-05.jpg", left: true, films: "kling" },
];
const WITH_FILM: WorkerStatus = {
  job: null,
  shots: SHOTS,
  rules: { house: "Open on the pool.", all: "Secret rules for every house." },
  takeCost: { worldlabs: 1.12, kling: 0.69 },
  estimate: { sure: 1, dollars: 0.56, upTo: 0.56, atlas: 0, atlasDollars: 0 },
  films: [{ name: "house-smooth.mp4", share: false, mb: 143, at: 5 }, { name: "house-smooth-share.mp4", share: true, mb: 43, at: 5 }],
  filmPoster: null,
};

/** A property whose video is planned, with its photos sent (the second one turned away). */
async function planned() {
  const made = await setup();
  worker.state.skip = ["photo-02.jpg"];
  worker.state.statuses = [PLANNED];
  await made.asA.action(api.propertyVideoActions.plan, { propertyId: made.propertyId });
  await made.t.finishAllScheduledFunctions(vi.runAllTimers);
  worker.asked.length = 0;
  return made;
}
const posts = () => worker.asked.filter((call) => call.method !== "GET").map((call) => [call.method, call.path.split("/").slice(4).join("/"), call.body]);

describe("changing the film from the property page", () => {
  it("shows the plan with this property's own pictures, even when a photo was turned away", async () => {
    const { asA, propertyId, video } = await planned();
    expect((await video()).property.video).toMatchObject({ photosAdded: 7 });
    expect((await video()).property.video?.photoIds).toHaveLength(7);
    worker.state.statuses = [WITH_FILM];
    const view = await asA.action(api.propertyVideoStudioActions.view, { propertyId });
    if (!view.ok) throw new Error(view.message);
    expect(view).toMatchObject({ houseRules: "Open on the pool.", hasFilm: true, fullFilm: { name: "house-smooth.mp4", mb: 143 }, estimateUsd: 0.56, nothingToMake: false });
    // The rules for every house belong to the video maker's owner and never reach an agent.
    expect(JSON.stringify(view)).not.toContain("Secret rules");
    expect(view.scenes.map((scene) => [scene.photo, scene.kind, scene.filmedBy, scene.againUsd, scene.waiting])).toEqual([
      ["listing-02.jpg", "scene", "worldlabs", 1.12, false],
      ["listing-01.jpg", "scene", "kling", 1.38, true],
      ["listing-03.jpg", "landing", "kling", 0.69, false],
      ["listing-05.jpg", "left", "kling", 0.69, false],
    ]);
    expect(view.scenes[0]).toMatchObject({ settings: { move: "in", reach: "far", hold: ["mirror"] }, takes: [{ file: "02.t1.mp4", chosen: true, score: 5 }, { file: "02.t2.mp4", chosen: false, problem: "2s: warp: the door bends" }] });
    // Photo 2 was turned away, so the video maker's third photo is this property's fourth.
    const own = (await video()).photos.map((photo) => photo._id);
    expect((await video()).property.video?.photoIds?.slice(0, 3)).toEqual([own[0], own[2], own[3]]);
    expect(view.scenes.every((scene) => typeof scene.photoUrl === "string")).toBe(true);
  });

  it("saves a changed plan for free and puts the new price on the record", async () => {
    const { asA, asB, propertyId, video } = await planned();
    worker.state.statuses = [{ ...PLANNED, estimate: { sure: 3, dollars: 1.68, upTo: 1.68, atlas: 0, atlasDollars: 0 } }];
    const shots = [{ photo: "listing-02.jpg", cut: false, endNext: false, prompt: "pull back from the door" }, { photo: "listing-01.jpg", cut: true, endNext: false }];
    expect(await asB.action(api.propertyVideoStudioActions.savePlan, { propertyId, shots })).toEqual({ ok: false, message: "Property not found." });
    expect(await asA.action(api.propertyVideoStudioActions.savePlan, { propertyId, shots: [{ photo: "../../etc/passwd", cut: false, endNext: false }] })).toMatchObject({ ok: false });
    expect(posts()).toEqual([]);
    expect(await asA.action(api.propertyVideoStudioActions.savePlan, { propertyId, shots })).toEqual({ ok: true });
    expect(posts()).toEqual([["PUT", "walkthrough/plan", { shots }]]);
    expect((await video()).property.video).toMatchObject({ state: "planned", estimateUsd: 1.68 });
  });

  it("makes several scenes again one after another for the total shown, and drops the rest if one stops", async () => {
    const { t, asA, propertyId, video } = await planned();
    worker.state.statuses = [WITH_FILM];
    const photos = ["listing-01.jpg", "listing-02.jpg"];
    // Two scenes cost $1.38 + $1.12: the price of one is not enough.
    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos, shownUsd: 1.38 })).toMatchObject({ ok: false, message: expect.stringContaining("$2.50") });
    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos: [], shownUsd: 9 })).toMatchObject({ ok: false });
    expect(posts()).toEqual([]);

    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos, shownUsd: 2.5 })).toEqual({ ok: true });
    expect((await video()).property.video).toMatchObject({ state: "making", queue: ["listing-02.jpg"], label: "Making the first scene again (1 more waiting)" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(posts()).toEqual([
      ["PUT", "walkthrough/scene", { photo: "listing-01.jpg", again: true }],
      ["POST", "walkthrough", { action: "scene", only: 2 }],
      ["PUT", "walkthrough/scene", { photo: "listing-02.jpg", again: true }],
      ["POST", "walkthrough", { action: "scene", only: 1 }],
    ]);
    expect((await video()).property.video).toMatchObject({ state: "ready", queue: [], filmAt: 5 });

    // A job that stops takes the waiting scenes with it and says they cost nothing.
    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos, shownUsd: 2.5 })).toEqual({ ok: true });
    worker.asked.length = 0;
    worker.state.statuses = [{ ...WITH_FILM, job: { action: "scene", running: false, code: 1, log: ["Kling refused the photo"] } }];
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(posts()).toEqual([]);
    const stopped = (await video()).property.video;
    expect(stopped).toMatchObject({ state: "stopped", queue: [] });
    expect(stopped?.message).toContain("The 1 scene still waiting was not made and cost nothing.");
  });

  it("makes one scene again only at the price shown, uses another take for free, and plans again", async () => {
    const { t, asA, propertyId, video } = await planned();
    worker.state.statuses = [WITH_FILM];
    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos: ["listing-01.jpg"], shownUsd: 0.69 })).toMatchObject({ ok: false, message: expect.stringContaining("$1.38") });
    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos: ["listing-05.jpg"], shownUsd: 9 })).toMatchObject({ ok: false, message: expect.stringContaining("no clip of its own") });
    expect(posts()).toEqual([]);

    expect(await asA.action(api.propertyVideoStudioActions.remakeScenes, { propertyId, photos: ["listing-01.jpg"], shownUsd: 1.38 })).toEqual({ ok: true });
    expect(posts()).toEqual([
      ["PUT", "walkthrough/scene", { photo: "listing-01.jpg", again: true }],
      ["POST", "walkthrough", { action: "scene", only: 2 }],
    ]);
    expect((await video()).property.video).toMatchObject({ state: "making", label: "Making the scene again" });
    // While it is being made nothing else can be changed.
    expect(await asA.action(api.propertyVideoStudioActions.chooseTake, { propertyId, photo: "listing-02.jpg", file: "02.t2.mp4" })).toMatchObject({ ok: false, message: expect.stringContaining("Wait") });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await video()).property.video).toMatchObject({ state: "ready", filmAt: 5 });

    worker.asked.length = 0;
    expect(await asA.action(api.propertyVideoStudioActions.chooseTake, { propertyId, photo: "listing-02.jpg", file: "02.t2.mp4" })).toEqual({ ok: true });
    expect(posts()).toEqual([
      ["PUT", "walkthrough/take", { photo: "listing-02.jpg", chosen: "02.t2.mp4" }],
      ["POST", "walkthrough", { action: "film" }],
    ]);
    // The film cut again has the same name and a new time: it is brought over again.
    worker.state.statuses = [{ ...WITH_FILM, films: WITH_FILM.films!.map((film) => ({ ...film, at: 9 })) }];
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await video()).property.video).toMatchObject({ state: "ready", filmAt: 9 });

    worker.asked.length = 0;
    expect(await asA.action(api.propertyVideoStudioActions.saveRules, { propertyId, house: "Open on the pool." })).toEqual({ ok: true });
    expect(await asA.action(api.propertyVideoStudioActions.planAgain, { propertyId })).toEqual({ ok: true });
    expect(posts()).toEqual([
      ["PUT", "walkthrough/rules", { house: "Open on the pool." }],
      ["POST", "walkthrough", { action: "plan", setAside: true }],
    ]);
    expect((await video()).property.video).toMatchObject({ state: "planning" });
  });

  it("saves how a scene is filmed, and hands over a take, the full film or the flyer only by a plain file name", async () => {
    const { asA, asB, propertyId } = await planned();
    worker.state.statuses = [WITH_FILM];
    expect(await asA.action(api.propertyVideoStudioActions.editScene, { propertyId, photo: "listing-02.jpg", engine: "worldlabs", move: "back", reach: "far", side: "left", hold: ["screen"] })).toEqual({ ok: true });
    expect(posts()).toEqual([["PUT", "walkthrough/scene", { photo: "listing-02.jpg", engine: "worldlabs", move: "back", reach: "far", side: "left", hold: ["screen"] }]]);

    expect(await asA.action(api.propertyVideoStudioActions.fileLink, { propertyId, kind: "take", name: "02.t2.mp4" })).toMatchObject({ ok: true, url: expect.any(String) });
    expect(worker.asked.at(-1)?.path).toContain("/walkthrough/clip/02.t2.mp4");
    expect(await asA.action(api.propertyVideoStudioActions.fileLink, { propertyId, kind: "full", name: "house-smooth.mp4" })).toMatchObject({ ok: true });
    expect(await asA.action(api.propertyVideoStudioActions.fileLink, { propertyId, kind: "full", name: "someone-elses.mp4" })).toMatchObject({ ok: false });
    for (const name of ["../../secret.mp4", "a/b.mp4", ""]) {
      expect(await asA.action(api.propertyVideoStudioActions.fileLink, { propertyId, kind: "take", name })).toMatchObject({ ok: false });
    }
    expect(await asB.action(api.propertyVideoStudioActions.fileLink, { propertyId, kind: "take", name: "02.t2.mp4" })).toEqual({ ok: false, message: "Property not found." });
  });

  it("carries the conversation with the editor, and follows a job the editor starts", async () => {
    const { t, asA, asB, propertyId, video } = await planned();
    worker.state.chat = {
      items: [
        { kind: "you", text: "Open on the pool" },
        { kind: "tool", text: "Looked at the plan" },
        { kind: "assistant", text: "Done. The pool is first now." },
        { kind: "card", id: "c1", summary: "Make scene 3 again", costNote: "About $0.69", state: "waiting" },
      ],
      busy: false, watching: false, suggest: "Want the kitchen shorter?", cost: 0.4,
    };
    expect(await asB.action(api.propertyVideoStudioActions.chat, { propertyId })).toEqual({ ok: false, message: "Property not found." });
    const chat = await asA.action(api.propertyVideoStudioActions.chatSend, { propertyId, text: "  Open on the pool  " });
    expect(worker.asked.at(-1)).toMatchObject({ method: "POST", body: { text: "Open on the pool" } });
    expect(chat).toMatchObject({ ok: true, suggest: "Want the kitchen shorter?", items: [
      { kind: "you", text: "Open on the pool" }, { kind: "note", text: "Looked at the plan" }, { kind: "editor" },
      { kind: "card", id: "c1", text: "Make scene 3 again", cost: "About $0.69", state: "waiting" },
    ] });
    // What the chat has cost the video maker's owner is not the agent's to see.
    expect(JSON.stringify(chat)).not.toContain("0.4");
    expect(await asA.action(api.propertyVideoStudioActions.chatSend, { propertyId, text: "   " })).toMatchObject({ ok: false });

    // Yes on the card starts a job at the video maker: the property's record picks it up.
    worker.state.chat = { ...worker.state.chat, watching: true };
    worker.state.statuses = [MAKING, MADE];
    expect(await asA.action(api.propertyVideoStudioActions.chatAnswer, { propertyId, id: "c1", yes: true })).toMatchObject({ ok: true });
    expect(worker.asked.some((call) => call.path.endsWith("/assistant/answer") && (call.body as { yes?: boolean }).yes === true)).toBe(true);
    expect((await video()).property.video).toMatchObject({ state: "making" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await video()).property.video).toMatchObject({ state: "ready" });
  });

  it("shows the listing kit that comes with the film", async () => {
    const { asA, propertyId } = await planned();
    Object.assign(worker.state.pack, { kit: {
      posts: [{ kind: "just-listed", text: "Lake view.", hashtags: ["#JustListed", "#CapeCoral"] }],
      email: { subject: "Just listed", text: "Hello,", html: "<html>" },
      flyer: { pdfUrl: "/api/projects/x/walkthrough/film/x-kit-flyer.pdf", pngUrl: null },
    } });
    expect(await asA.action(api.propertyVideoStudioActions.kit, { propertyId })).toEqual({
      ok: true, making: false,
      posts: [{ kind: "just listed", text: "Lake view.\n\n#JustListed #CapeCoral" }],
      email: { subject: "Just listed", text: "Hello," },
      flyer: "x-kit-flyer.pdf",
    });
  });

  it("knows a photo's number, a safe file name and what a scene costs to make again", () => {
    expect([photoNumber("listing-07.jpg"), photoNumber("listing-12.png"), photoNumber("../x.jpg"), photoNumber(undefined)]).toEqual([7, 12, 0, 0]);
    expect(["a-b_1.t2.mp4", "..", "a/b.mp4", ".hidden", "a..b.mp4"].map(safeFileName)).toEqual([true, false, false, false, false]);
    expect(sceneCost({ films: "kling", follows: 2 }, null)).toBe(2.07);
  });
});

describe("a reel from the shots the agent chooses", () => {
  /** A property whose film is made and brought over, with one reel. */
  async function filmed() {
    const made = await setup();
    worker.state.statuses = [PLANNED];
    await made.asA.action(api.propertyVideoActions.plan, { propertyId: made.propertyId });
    await made.t.finishAllScheduledFunctions(vi.runAllTimers);
    worker.state.statuses = [PLANNED, MAKING, MADE];
    worker.state.pack = { reels: [{ file: "house-reel-1.mp4", label: "The tour", seconds: 21 }], making: false };
    await made.asA.action(api.propertyVideoActions.make, { propertyId: made.propertyId, shownUsd: 2.11 });
    await made.t.finishAllScheduledFunctions(vi.runAllTimers);
    worker.state.statuses = [{ ...WITH_FILM, job: { action: "make", running: false, code: 0 } }];
    worker.state.reelShots = {
      ranked: true,
      shots: [
        { id: "s01", photo: "listing-02.jpg", room: "Front of house", side: "outside", weak: false, suggested: true, why: "opens the reel" },
        { id: "s02", photo: "listing-01.jpg", room: "Kitchen", side: "inside", weak: false, suggested: true, why: "best kitchen shot (must-see room)" },
        { id: "s04", photo: "listing-05.jpg", room: "Guest bath 3", side: "inside", weak: true, suggested: false, why: "left out: never on its own" },
      ],
      reels: [{ n: 1, label: "The tour", pick: [], music: "deep-house" }, { n: 2, label: "Inside", pick: ["s01", "s02"], music: "piano-pop", seconds: 20 }, { n: 3, label: "Outside", pick: [], music: "tropical-house" }],
      tracks: [{ name: "deep-house", words: "Luxury deep house" }, { name: "piano-pop", words: "Bright piano pop" }, { name: "../bad", words: "x" }],
    };
    worker.asked.length = 0;
    return made;
  }

  it("shows the film's shots with this property's pictures, what each costs to film again, and each reel's choice", async () => {
    const { asA, propertyId } = await filmed();
    const view = await asA.action(api.propertyReelActions.view, { propertyId, count: 5 });
    if (!view.ok) throw new Error(view.message);
    expect(view).toMatchObject({ busy: false, making: false, ranked: true });
    // The video maker is asked to suggest a reel of the size the page wants.
    expect(worker.asked.find((call) => call.path.endsWith("/reelshots"))).toBeDefined();
    expect(worker.fetchMock.mock.calls.map((call) => String(call[0])).find((url) => url.includes("reelshots"))).toContain("suggest=5");
    // Each shot's room, whether the video maker would choose it, and why.
    expect(view.shots.map((shot) => [shot.room, shot.inside, shot.weak, shot.suggested, shot.why])).toEqual([
      ["Front of house", false, false, true, "opens the reel"],
      ["Kitchen", true, false, true, "best kitchen shot (must-see room)"],
      ["Guest bath 3", true, true, false, "left out: never on its own"],
    ]);
    expect(view.tracks).toEqual([{ name: "deep-house", words: "Luxury deep house" }, { name: "piano-pop", words: "Bright piano pop" }]);
    // The last shot has no clip of its own, so it cannot be filmed again.
    expect(view.shots.map((shot) => [shot.id, shot.number, shot.photo, shot.againUsd])).toEqual([
      ["s01", 1, "listing-02.jpg", 1.12], ["s02", 2, "listing-01.jpg", 1.38], ["s04", 3, "listing-05.jpg", 0],
    ]);
    expect(view.shots.every((shot) => typeof shot.photoUrl === "string")).toBe(true);
    expect(view.reels).toEqual([
      { number: 1, label: "The tour", chosen: [], music: "deep-house", seconds: 0 },
      { number: 2, label: "Inside", chosen: ["s01", "s02"], music: "piano-pop", seconds: 20 },
      { number: 3, label: "Outside", chosen: [], music: "tropical-house", seconds: 0 },
    ]);
    expect(posts()).toEqual([]);
  });

  it("cuts one reel from the chosen shots for free, and brings the new reel onto the property", async () => {
    const { t, asA, propertyId, video } = await filmed();
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 4, shots: ["s01", "s02"] })).toMatchObject({ ok: false });
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: ["s01"] })).toMatchObject({ ok: false, message: "Choose at least two shots for a reel." });
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: ["s01", "../x"] })).toMatchObject({ ok: false });
    expect(posts()).toEqual([]);

    worker.state.pack = { reels: [{ file: "house-reel-1.mp4", label: "The tour", seconds: 12 }], making: false };
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: ["s04", "s01", "s04"] })).toEqual({ ok: true });
    expect(posts()).toEqual([["POST", "walkthrough", { action: "reels", only: 1, pick: ["s04", "s01"] }]]);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await video()).video.reels).toMatchObject([{ label: "The tour", seconds: 12, url: expect.any(String) }]);

    // An empty list gives the reel back to the video maker's own choice. A track asked for goes with it.
    worker.asked.length = 0;
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: [], music: "../../etc" })).toMatchObject({ ok: false });
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: [], seconds: 8 })).toMatchObject({ ok: false });
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: [], music: "piano-pop", seconds: 30 })).toEqual({ ok: true });
    expect(posts()).toEqual([["POST", "walkthrough", { action: "reels", only: 1, pick: [], music: "piano-pop", seconds: 30 }]]);
    // Graphics: text is trimmed, and a picture is only taken from this site's own file store.
    worker.asked.length = 0;
    expect(await asA.action(api.propertyReelActions.make, {
      propertyId, reel: 1, shots: [],
      graphics: { banner: "  Just   listed ", hook: "", rooms: true, bar: false, photoUrl: "https://example.com/me.jpg", logoUrl: "https://adept-zebra-565.convex.cloud/api/storage/abc" },
    })).toEqual({ ok: true });
    expect(posts()).toEqual([["POST", "walkthrough", {
      action: "reels", only: 1, pick: [],
      graphics: { rooms: true, bar: false, banner: "Just listed", logoUrl: "https://adept-zebra-565.convex.cloud/api/storage/abc" },
    }]]);
  });

  it("says why when the video maker refuses, is not restarted yet, or the film is not made", async () => {
    const { asA, propertyId } = await filmed();
    worker.state.refuse = { path: "/walkthrough", status: 400, error: "The reels and the listing kit are being made already." };
    expect(await asA.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: ["s01", "s02"] })).toEqual({
      ok: false, message: "The reels and the listing kit are being made already.",
    });
    worker.state.reelShots = null;
    expect(await asA.action(api.propertyReelActions.view, { propertyId })).toMatchObject({ ok: false, message: expect.stringContaining("restarted") });

    const other = await planned();
    expect(await other.asA.action(api.propertyReelActions.make, { propertyId: other.propertyId, reel: 1, shots: ["s01", "s02"] })).toMatchObject({
      ok: false, message: expect.stringContaining("Make the promo video first"),
    });
  });

  it("another workspace cannot see or cut this property's reels", async () => {
    const { asB, propertyId } = await filmed();
    expect(await asB.action(api.propertyReelActions.view, { propertyId })).toEqual({ ok: false, message: "Property not found." });
    expect(await asB.action(api.propertyReelActions.make, { propertyId, reel: 1, shots: ["s01", "s02"] })).toEqual({ ok: false, message: "Property not found." });
    expect(worker.asked).toEqual([]);
  });
});
