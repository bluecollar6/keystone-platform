import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { HOMES_MAX } from "../lib/website";
import { STAGE_UNDO_MS } from "../lib/propertyStages";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// A house moved to another stage by mistake can be put back with the Undo in its toast: the stage it came from, when it
// had moved there, and the place on the website and photo tick the move took away. Only the newest move, and only while
// nobody has moved the house again since.

afterEach(() => {
  vi.useRealTimers();
});

const TICK = { at: 10, clerkUserId: "user_test_default" };

async function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_assistant", role: "assistant", name: "Assistant", email: "assistant@example.test", createdAt: 1 } as never);
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_agent", role: "agent", name: "Agent", email: "agent@example.test", createdAt: 1 } as never);
  });
  const home = (fields: Partial<Doc<"properties">> = {}, organizationId = orgA) =>
    t.run((ctx) =>
      ctx.db.insert("properties", { organizationId, address: "12 Palm Ave", stage: "live", stageChangedAt: 500, photoCount: 0, photosReadCount: 0, createdAt: 1, ...fields }),
    );
  const row = async (id: Id<"properties">) => (await t.run((ctx) => ctx.db.get(id)))!;
  /** The house's place on the website and its photo tick. */
  const site = async (id: Id<"properties">) => {
    const house = await row(id);
    return [house.onWebsiteAt, house.websitePhotosOk];
  };
  const later = () => vi.advanceTimersByTime(1000);
  return {
    t,
    home,
    row,
    site,
    later,
    owner: t.withIdentity(makeIdentity("org_a")),
    viewer: t.withIdentity(makeIdentity("org_a", "user_assistant")),
    agent: t.withIdentity(makeIdentity("org_a", "user_agent")),
    other: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

it("a move says when it was made; its Undo puts back the stage, its date, and the website place and tick it took", async () => {
  const s = await setup();
  const id = await s.home({ onWebsiteAt: 300, websitePhotosOk: TICK });
  const moved = await s.owner.mutation(api.properties.setStage, { id, stage: "closed" });
  expect(moved).toEqual({ movedAt: 1_000_000 });
  expect(await s.row(id)).toMatchObject({ stage: "closed", stageChangedAt: 1_000_000 });
  expect(await s.site(id)).toEqual([undefined, undefined]);
  s.later();
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "live", to: "closed" })).toEqual({ ok: true });
  const back = await s.row(id);
  expect(back).toMatchObject({ stage: "live", stageChangedAt: 500, onWebsiteAt: 300, websitePhotosOk: TICK });
  expect(back.stageUndo).toBeUndefined();
  // Once only.
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "live", to: "closed" })).toEqual({ ok: false, reason: "moved" });
  expect((await s.row(id)).stage).toBe("live");
});

it("a move to the stage it is already in changes nothing and leaves nothing to undo", async () => {
  const s = await setup();
  const id = await s.home();
  expect(await s.owner.mutation(api.properties.setStage, { id, stage: "live" })).toBeNull();
  const same = await s.row(id);
  expect(same.stageChangedAt).toBe(500);
  expect(same.stageUndo).toBeUndefined();
});

it("moved again since, by anyone, the older Undo is refused and the house stays where it is", async () => {
  const s = await setup();
  const id = await s.home({ stage: "marketing" });
  await s.owner.mutation(api.properties.setStage, { id, stage: "live" });
  // In the same moment too: the stages it was moved between tell the two moves apart.
  await s.owner.mutation(api.properties.setStage, { id, stage: "under_contract" });
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "marketing", to: "live" })).toEqual({ ok: false, reason: "moved" });
  s.later();
  await s.owner.mutation(api.properties.setStage, { id, stage: "closed" });
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "live", to: "under_contract" })).toEqual({ ok: false, reason: "moved" });
  expect((await s.row(id)).stage).toBe("closed");
  // The newest move is still undone.
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_001_000, from: "under_contract", to: "closed" })).toEqual({ ok: true });
  expect((await s.row(id)).stage).toBe("under_contract");
});

it(`with ${HOMES_MAX} homes on the website meanwhile, the house is moved back but not put back on it`, async () => {
  const s = await setup();
  const id = await s.home({ onWebsiteAt: 300, websitePhotosOk: TICK });
  await s.owner.mutation(api.properties.setStage, { id, stage: "closed" });
  for (let i = 0; i < HOMES_MAX; i++) await s.home({ address: `${i} Other St`, onWebsiteAt: 400 + i });
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "live", to: "closed" })).toEqual({ ok: true, websiteFull: true });
  expect((await s.row(id)).stage).toBe("live");
  expect(await s.site(id)).toEqual([undefined, TICK]);
});

it("undone back to a stage that cannot be on the website, a place given meanwhile goes", async () => {
  const s = await setup();
  const id = await s.home({ stage: "marketing" });
  await s.owner.mutation(api.properties.setStage, { id, stage: "live" });
  await s.t.run((ctx) => ctx.db.patch(id, { onWebsiteAt: 900, websitePhotosOk: TICK }));
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "marketing", to: "live" })).toEqual({ ok: true });
  expect((await s.row(id)).stage).toBe("marketing");
  expect(await s.site(id)).toEqual([undefined, undefined]);
});

it("refused for someone who can only look, for another workspace, and for a house archived since", async () => {
  const s = await setup();
  const id = await s.home({ onWebsiteAt: 300 });
  await s.owner.mutation(api.properties.setStage, { id, stage: "closed" });
  const undo = { id, movedAt: 1_000_000, from: "live" as const, to: "closed" as const };
  await expect(s.viewer.mutation(api.properties.undoStage, undo)).rejects.toThrow("but not change it");
  await expect(s.other.mutation(api.properties.undoStage, undo)).rejects.toThrow("Property not found");
  await s.owner.mutation(api.properties.setArchived, { id, archived: true });
  expect(await s.owner.mutation(api.properties.undoStage, undo)).toEqual({ ok: false, reason: "archived" });
  expect((await s.row(id)).stage).toBe("closed");
  expect((await s.site(id))[0]).toBeUndefined();
});

it("more than five minutes after the move, its Undo is refused as too late; just inside, it is not", async () => {
  const s = await setup();
  const late = await s.home({ onWebsiteAt: 300 });
  await s.owner.mutation(api.properties.setStage, { id: late, stage: "closed" });
  vi.advanceTimersByTime(STAGE_UNDO_MS + 1);
  expect(await s.owner.mutation(api.properties.undoStage, { id: late, movedAt: 1_000_000, from: "live", to: "closed" })).toEqual({ ok: false, reason: "late" });
  expect((await s.row(late)).stage).toBe("closed");
  expect(await s.site(late)).toEqual([undefined, undefined]);
  const inTime = await s.home();
  const { movedAt } = (await s.owner.mutation(api.properties.setStage, { id: inTime, stage: "closed" }))!;
  vi.advanceTimersByTime(STAGE_UNDO_MS);
  expect(await s.owner.mutation(api.properties.undoStage, { id: inTime, movedAt, from: "live", to: "closed" })).toEqual({ ok: true });
});

it("archiving or restoring a house forgets its last move: an Undo after both is refused and gives nothing back", async () => {
  const s = await setup();
  const id = await s.home({ onWebsiteAt: 300, websitePhotosOk: TICK });
  await s.owner.mutation(api.properties.setStage, { id, stage: "closed" });
  await s.owner.mutation(api.properties.setArchived, { id, archived: true });
  expect((await s.row(id)).stageUndo).toBeUndefined();
  await s.owner.mutation(api.properties.setArchived, { id, archived: false });
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt: 1_000_000, from: "live", to: "closed" })).toEqual({ ok: false, reason: "moved" });
  expect((await s.row(id)).stage).toBe("closed");
  expect(await s.site(id)).toEqual([undefined, undefined]);
  // Restoring alone forgets it too.
  await s.owner.mutation(api.properties.setArchived, { id, archived: true });
  s.later();
  const { movedAt } = (await s.owner.mutation(api.properties.setStage, { id, stage: "live" }))!;
  await s.owner.mutation(api.properties.setArchived, { id, archived: false });
  expect(await s.owner.mutation(api.properties.undoStage, { id, movedAt, from: "closed", to: "live" })).toEqual({ ok: false, reason: "moved" });
});

it("an agent may undo their move, and it gives back only what the move took", async () => {
  const s = await setup();
  // Taken off the website before, the photo tick kept: the move takes the tick, and only the tick comes back.
  const id = await s.home({ websitePhotosOk: TICK });
  const { movedAt } = (await s.agent.mutation(api.properties.setStage, { id, stage: "closed" }))!;
  expect(await s.site(id)).toEqual([undefined, undefined]);
  expect(await s.agent.mutation(api.properties.undoStage, { id, movedAt, from: "live", to: "closed" })).toEqual({ ok: true });
  expect(await s.row(id)).toMatchObject({ stage: "live", stageChangedAt: 500 });
  expect(await s.site(id)).toEqual([undefined, TICK]);
});
