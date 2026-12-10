import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { DELETED_KEPT_FROM, MAX_PROPERTIES_SUMMED, SPEND_RECORDED_FROM, spendMonth } from "../lib/assistantSpend";
import { LISTING_IMPORT_ESTIMATE_USD } from "../lib/propertyStages";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return {
    t,
    orgA,
    orgB,
    asA: t.withIdentity(makeIdentity("org_a", "user_a")),
    asA2: t.withIdentity(makeIdentity("org_a", "user_a2")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

type T = ReturnType<typeof createTestConvex>;
const row = (t: T, organizationId: Id<"organizations">, month: string, usd: number, count: number) =>
  t.run(async (ctx) => {
    await ctx.db.insert("assistantSpend", { organizationId, kind: "listing_import", month, usd, count, updatedAt: Date.now() });
  });
const style = (t: T, organizationId: Id<"organizations">, clerkUserId: string, lookSpendUsd?: number) =>
  t.run(async (ctx) => {
    await ctx.db.insert("agentStyles", { organizationId, clerkUserId, lookSpendUsd, updatedAt: Date.now() });
  });

/** A property with what the assistant has cost on it so far; `extra` sets archivedAt, the stage and so on. */
const property = (t: T, organizationId: Id<"organizations">, aiSpendUsd: number | undefined, extra: Record<string, unknown> = {}) =>
  t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("properties", {
      organizationId, address: "1 Palm Way", stage: "prospect", stageChangedAt: now, photoCount: 0, photosReadCount: 0,
      createdAt: now, aiSpendUsd, ...extra,
    } as never);
  });

describe("what the assistant has cost: the summary", () => {
  it("needs a signed-in member and a real month", async () => {
    const { t, asA } = await setup();
    await expect(t.query(api.assistantSpend.summary, { month: "2026-12" })).rejects.toThrow();
    await expect(asA.query(api.assistantSpend.summary, { month: "2026-13" })).rejects.toThrow("Invalid month");
    await expect(asA.query(api.assistantSpend.summary, { month: "december" })).rejects.toThrow("Invalid month");
  });

  it("gives a new workspace zeros, with the price of one import", async () => {
    const { asA } = await setup();
    expect(await asA.query(api.assistantSpend.summary, { month: "2026-12" })).toMatchObject({
      imports: { monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 },
      designUsd: 0,
      properties: { usd: 0, withSpend: 0, deletedUsd: 0, capped: false },
      altogetherUsd: 0,
      importEstimateUsd: LISTING_IMPORT_ESTIMATE_USD,
    });
  });

  it("separates this month from all time", async () => {
    const { t, orgA, asA } = await setup();
    await row(t, orgA, "2026-11", 0.09, 3);
    await row(t, orgA, "2026-12", 0.12, 4);
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).imports).toEqual({
      monthUsd: 0.12, monthCount: 4, allUsd: 0.21, allCount: 7,
    });
    expect((await asA.query(api.assistantSpend.summary, { month: "2027-01" })).imports).toEqual({
      monthUsd: 0, monthCount: 0, allUsd: 0.21, allCount: 7,
    });
  });

  it("adds up every member's flyer copying and look matching, and only this workspace's", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    await style(t, orgA, "user_a", 0.08);
    await style(t, orgA, "user_a2", 0.15);
    await style(t, orgA, "user_a3");
    await style(t, orgB, "user_b", 1);
    await row(t, orgB, "2026-12", 0.5, 2);
    const a = await asA.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(a.designUsd).toBe(0.23);
    expect(a.imports.allCount).toBe(0);
    const b = await asB.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(b).toMatchObject({ designUsd: 1, imports: { monthUsd: 0.5, monthCount: 2 } });
  });

  it("says from when imports were recorded only for a workspace older than that", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    await t.run(async (ctx) => {
      await ctx.db.patch(orgA, { createdAt: SPEND_RECORDED_FROM - 1 });
      await ctx.db.patch(orgB, { createdAt: SPEND_RECORDED_FROM + 1 });
    });
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).recordedFrom).toBe(SPEND_RECORDED_FROM);
    expect((await asB.query(api.assistantSpend.summary, { month: "2026-12" })).recordedFrom).toBeNull();
  });
});

describe("what the assistant has cost: altogether, with the properties", () => {
  it("adds up every property, archived and closed ones too, and counts only those that cost something", async () => {
    const { t, orgA, asA } = await setup();
    await property(t, orgA, 0.1);
    await property(t, orgA, 0.2, { archivedAt: Date.now() });
    await property(t, orgA, 0.05, { stage: "closed" });
    await property(t, orgA, undefined);
    await property(t, orgA, 0);
    await row(t, orgA, "2026-12", 0.03, 1);
    await style(t, orgA, "user_a", 0.08);
    const summary = await asA.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(summary.properties).toEqual({ usd: 0.35, withSpend: 3, deletedUsd: 0, capped: false });
    expect(summary.altogetherUsd).toBe(0.46);
  });

  it("rounds so small amounts add up cleanly", async () => {
    const { t, orgA, asA } = await setup();
    await property(t, orgA, 0.1);
    await property(t, orgA, 0.2);
    const summary = await asA.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(summary.properties.usd).toBe(0.3);
    expect(summary.altogetherUsd).toBe(0.3);
  });

  it("never mixes in another workspace's properties, and still turns away a signed-out caller", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    await property(t, orgA, 0.4);
    await property(t, orgB, 2);
    await property(t, orgB, 3);
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({ usd: 0.4, withSpend: 1, deletedUsd: 0, capped: false });
    const b = await asB.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(b.properties).toEqual({ usd: 5, withSpend: 2, deletedUsd: 0, capped: false });
    expect(b.altogetherUsd).toBe(5);
    await expect(t.query(api.assistantSpend.summary, { month: "2026-12" })).rejects.toThrow();
  });

  it("A25: keeps what a property cost when it is deleted for good, as an amount only, in its own workspace", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    await property(t, orgA, 0.25);
    const gone = await property(t, orgA, 0.5);
    const free = await property(t, orgA, undefined);
    await property(t, orgB, 1);
    // The workspace owner deletes them (the default test identity owns org_a).
    const owner = t.withIdentity(makeIdentity("org_a"));
    const before = (await asA.query(api.assistantSpend.summary, { month: "2026-12" })).altogetherUsd;
    expect(before).toBe(0.75);
    expect(await owner.mutation(api.propertyRemove.remove, { id: gone })).toEqual({ ok: true });
    expect(await owner.mutation(api.propertyRemove.remove, { id: free })).toEqual({ ok: true });
    const after = await asA.query(api.assistantSpend.summary, { month: spendMonth(Date.now()) });
    expect(after.properties).toEqual({ usd: 0.75, withSpend: 1, deletedUsd: 0.5, capped: false });
    expect(after.altogetherUsd).toBe(before);
    // Never counted as a listing import, this month or ever.
    expect(after.imports).toEqual({ monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 });
    const rows = await t.run((ctx) => ctx.db.query("assistantSpend").collect());
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["_creationTime", "_id", "count", "kind", "month", "organizationId", "updatedAt", "usd"]);
    expect(rows[0]).toMatchObject({ organizationId: orgA, kind: "deleted_property", usd: 0.5 });
    expect((await asB.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({ usd: 1, withSpend: 1, deletedUsd: 0, capped: false });
  });

  it("A25: a refused delete moves nothing", async () => {
    const { t, orgA, asA, asB } = await setup();
    const id = await property(t, orgA, 0.5, { video: { slug: "x", state: "making", phase: "making", run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1 } });
    expect((await t.withIdentity(makeIdentity("org_a")).mutation(api.propertyRemove.remove, { id })).ok).toBe(false);
    await expect(asB.mutation(api.propertyRemove.remove, { id })).rejects.toThrow();
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({ usd: 0.5, withSpend: 1, deletedUsd: 0, capped: false });
  });

  it("A25: a photo reading or a description that comes back after the property was deleted is still counted", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    const id = await property(t, orgA, 0.1);
    const photoId = await t.run(async (ctx) => {
      const storageId = await ctx.storage.store(new Blob(["x"]));
      return await ctx.db.insert("propertyPhotos", { organizationId: orgA, propertyId: id, storageId, position: 0, createdAt: 1 } as never);
    });
    await t.withIdentity(makeIdentity("org_a")).mutation(api.propertyRemove.remove, { id });
    const reading = {
      roomType: "kitchen", isExterior: false, sceneDescription: "A kitchen", fixedFeatures: [], materials: [], furniture: [], palette: [],
      light: "", exits: [], appeal: "hero" as const, model: "m", readAt: 1, costUsd: 0.02,
    };
    await asA.mutation(internal.propertyAssistant.saveReading, { photoId, propertyId: id, reading });
    await asA.mutation(internal.propertyAssistant.saveDescriptionDraft, { propertyId: id, headline: "h", description: "d", sellingPoints: [], model: "m", costUsd: 0.03 });
    const summary = await asA.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(summary.properties).toEqual({ usd: 0.15, withSpend: 0, deletedUsd: 0.15, capped: false });
    expect((await asB.query(api.assistantSpend.summary, { month: "2026-12" })).altogetherUsd).toBe(0);
    expect((await t.run((ctx) => ctx.db.query("assistantSpend").collect())).every((one) => one.organizationId !== orgB)).toBe(true);
  });

  it("A25: says from when deleted properties' costs are kept only for a workspace older than that", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    await t.run(async (ctx) => {
      await ctx.db.patch(orgA, { createdAt: DELETED_KEPT_FROM - 1 });
      await ctx.db.patch(orgB, { createdAt: DELETED_KEPT_FROM });
    });
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).deletedKeptFrom).toBe(DELETED_KEPT_FROM);
    expect((await asB.query(api.assistantSpend.summary, { month: "2026-12" })).deletedKeptFrom).toBeNull();
  });

  it(`adds up only the newest ${MAX_PROPERTIES_SUMMED}, and says when there are more`, async () => {
    const { t, orgA, asA } = await setup();
    // The oldest costs a different amount, to show which one is left out.
    await property(t, orgA, 7);
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let i = 0; i < MAX_PROPERTIES_SUMMED - 1; i++) {
        await ctx.db.insert("properties", {
          organizationId: orgA, address: `${i} Palm Way`, stage: "prospect", stageChangedAt: now, photoCount: 0,
          photosReadCount: 0, createdAt: now, aiSpendUsd: 0.01,
        } as never);
      }
    });
    // Exactly the bound: the oldest is included and nothing is capped.
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({
      usd: 11.99, withSpend: MAX_PROPERTIES_SUMMED, deletedUsd: 0, capped: false,
    });
    await property(t, orgA, 0.01);
    // One more: the oldest ($7) drops out, and the card is told there are more.
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({
      usd: 5, withSpend: MAX_PROPERTIES_SUMMED, deletedUsd: 0, capped: true,
    });
  });
});

describe("what the assistant has cost: recording an import", () => {
  it("writes only to the caller's workspace, this month, and ignores costs that make no sense", async () => {
    const { t, orgA, orgB, asA, asB } = await setup();
    const month = spendMonth(Date.now());
    await asB.mutation(internal.assistantSpend.recordListingImport, { costUsd: 0.031 });
    await asB.mutation(internal.assistantSpend.recordListingImport, { costUsd: 0.02 });
    await asB.mutation(internal.assistantSpend.recordListingImport, { costUsd: Number.NaN });
    await asB.mutation(internal.assistantSpend.recordListingImport, { costUsd: -1 });
    await asB.mutation(internal.assistantSpend.recordListingImport, { costUsd: Number.POSITIVE_INFINITY });
    const rows = await t.run(async (ctx) => ctx.db.query("assistantSpend").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ organizationId: orgB, kind: "listing_import", month, usd: 0.051, count: 2 });
    expect(rows.some((r) => r.organizationId === orgA)).toBe(false);
    expect((await asA.query(api.assistantSpend.summary, { month })).imports.allCount).toBe(0);
    await expect(t.mutation(internal.assistantSpend.recordListingImport, { costUsd: 0.03 })).rejects.toThrow();
  });
});
