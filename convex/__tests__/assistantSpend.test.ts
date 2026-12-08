import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { MAX_PROPERTIES_SUMMED, SPEND_RECORDED_FROM, spendMonth } from "../lib/assistantSpend";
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
      properties: { usd: 0, withSpend: 0, capped: false },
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
    expect(summary.properties).toEqual({ usd: 0.35, withSpend: 3, capped: false });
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
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({ usd: 0.4, withSpend: 1, capped: false });
    const b = await asB.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(b.properties).toEqual({ usd: 5, withSpend: 2, capped: false });
    expect(b.altogetherUsd).toBe(5);
    await expect(t.query(api.assistantSpend.summary, { month: "2026-12" })).rejects.toThrow();
  });

  it("loses a property's spend when it is deleted for good, as the card says", async () => {
    const { t, orgA, asA } = await setup();
    await property(t, orgA, 0.25);
    const gone = await property(t, orgA, 0.5);
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).altogetherUsd).toBe(0.75);
    // The workspace owner deletes it (the default test identity owns org_a).
    const owner = t.withIdentity(makeIdentity("org_a"));
    expect(await owner.mutation(api.propertyRemove.remove, { id: gone })).toEqual({ ok: true });
    const after = await asA.query(api.assistantSpend.summary, { month: "2026-12" });
    expect(after.properties).toEqual({ usd: 0.25, withSpend: 1, capped: false });
    expect(after.altogetherUsd).toBe(0.25);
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
      usd: 11.99, withSpend: MAX_PROPERTIES_SUMMED, capped: false,
    });
    await property(t, orgA, 0.01);
    // One more: the oldest ($7) drops out, and the card is told there are more.
    expect((await asA.query(api.assistantSpend.summary, { month: "2026-12" })).properties).toEqual({
      usd: 5, withSpend: MAX_PROPERTIES_SUMMED, capped: true,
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
