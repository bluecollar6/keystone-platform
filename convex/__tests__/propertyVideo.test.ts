import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { etaText, filmToKeep, makeEstimate, videoStep } from "../lib/propertyVideo";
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
    refuse: null as null | { path: string; status: number; error: string },
    down: false,
  };
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (state.down) throw new Error("connect ECONNREFUSED");
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const form = init?.body instanceof FormData ? init.body : null;
    const files = form ? form.getAll("photos").length : 0;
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
      state.photos += files;
      return json({ added: files, skipped: [] });
    }
    if (url.pathname.endsWith("/walkthrough")) {
      if (method === "POST") return json({});
      return json(state.statuses.length > 1 ? state.statuses.shift() : state.statuses[0] ?? {});
    }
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
    expect(videoStep("making", MADE)).toEqual({ kind: "ready", film: { name: "house-smooth-share.mp4", mb: 43 }, poster: "house-poster.jpg" });
    // A house whose film already exists is ready, not waiting to be paid for again.
    expect(videoStep("planning", MADE).kind).toBe("ready");
    // A restart loses the job: the record must not sit on "making" for ever.
    expect(videoStep("making", { ...PLANNED, job: null })).toMatchObject({ kind: "stopped", message: expect.stringContaining("restarted") });
    expect(videoStep("planning", { job: null })).toMatchObject({ kind: "stopped" });
    expect(videoStep("making", { job: { action: "make", running: false, code: 1, log: ["step 2", "Kling refused the photo", " "] } })).toEqual({
      kind: "stopped", message: "The video maker stopped while making the film: Kling refused the photo",
    });
  });

  it("works out the price and the film to keep", () => {
    expect(makeEstimate(PLANNED)).toEqual({ estimateUsd: 2.11, upToUsd: 3.23, nothingToMake: false });
    expect(makeEstimate({})).toEqual({ estimateUsd: 0, upToUsd: 0, nothingToMake: true });
    expect(filmToKeep({ films: [{ name: "a.mp4" }] })).toEqual({ name: "a.mp4", mb: 0 });
    expect(filmToKeep({})).toBeNull();
    expect([etaText(undefined), etaText(40), etaText(700), etaText(5400)]).toEqual(["", "about a minute left", "about 12 minutes left", "about 1.5 hours left"]);
  });
});
