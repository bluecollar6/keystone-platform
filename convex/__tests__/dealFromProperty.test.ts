import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { DEAL_MESSAGES } from "../lib/deals";
import { REFUSAL_WORDS } from "../lib/team";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * A house under contract starts its deal from its own page (queue #23). The deal is linked to the house, so the
 * house's "Open the deal checklist" step ticks itself; a canceled deal lets go of the house, and reopening it takes
 * the house back only when no other deal has it.
 */

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_owner", role: "owner", name: "Olive", email: "o@example.test", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_viewer", role: "assistant", viewOnly: true, name: "Vera", email: "v@example.test", createdAt: 1 });
  });
  const a = t.withIdentity(makeIdentity("org_a", "user_owner"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const viewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
  const seller = await createTestContact(t, orgA, { primaryName: "Sam Seller" });
  const house = async (stage: "under_contract" | "live" | "closed" = "under_contract", as = a) => {
    const id = await as.mutation(api.properties.create, { address: "12 Palm Way", city: "Cape Coral" });
    await t.run((ctx) => ctx.db.patch(id, { stage, sellerContactId: as === a ? seller : undefined }));
    return id;
  };
  const start = (propertyId?: Id<"properties">, as = a) =>
    as.mutation(api.transactions.create, { contactId: seller, propertyAddress: "12 Palm Way, Cape Coral", type: "seller", status: "pending", propertyId });
  const linked = async (id: Id<"properties">) => (await t.run((ctx) => ctx.db.get(id)))?.transactionId;
  const stepDone = async (id: Id<"properties">) =>
    (await a.query(api.properties.get, { id }))!.steps.find((step) => step.key === "transaction_opened")!.done;
  const deals = () => t.run((ctx) => ctx.db.query("transactions").collect());
  return { t, orgA, orgB, a, b, viewer, seller, house, start, linked, stepDone, deals };
}

async function said(work: Promise<unknown>): Promise<unknown> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("starting a deal from a house", () => {
  it("links the deal and the house, and the house's step is done", async () => {
    const { house, start, linked, stepDone, t } = await setup();
    const id = await house();
    expect(await stepDone(id)).toBe(false);
    const deal = await start(id);
    expect(await linked(id)).toBe(deal);
    expect((await t.run((ctx) => ctx.db.get(deal)))?.propertyId).toBe(id);
    expect(await stepDone(id)).toBe(true);
  });

  it("without a house, a deal is started exactly as before, and no house changes", async () => {
    const { house, start, linked, t } = await setup();
    const id = await house();
    const deal = await start();
    expect(await linked(id)).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(deal)))?.propertyId).toBeUndefined();
  });

  it("another workspace's house: refused as not there, nothing made", async () => {
    const { b, house, start, deals } = await setup();
    const theirs = await house("under_contract", b);
    expect(await said(start(theirs))).toBe(DEAL_MESSAGES.houseGone);
    expect(await deals()).toEqual([]);
  });

  it("a house that is not under contract: refused in its own words, nothing made", async () => {
    const { house, start, deals, linked } = await setup();
    for (const stage of ["live", "closed"] as const) {
      const id = await house(stage);
      expect(await said(start(id))).toBe(DEAL_MESSAGES.houseNotUnderContract);
      expect(await linked(id)).toBeUndefined();
    }
    expect(await deals()).toEqual([]);
  });

  it("an archived house: refused, nothing made", async () => {
    const { t, house, start, deals } = await setup();
    const id = await house();
    await t.run((ctx) => ctx.db.patch(id, { archivedAt: 5 }));
    expect(await said(start(id))).toBe(DEAL_MESSAGES.houseArchived);
    expect(await deals()).toEqual([]);
  });

  it("a house that already has a deal: refused, and the first link stays", async () => {
    const { house, start, linked, deals } = await setup();
    const id = await house();
    const first = await start(id);
    expect(await said(start(id))).toBe(DEAL_MESSAGES.houseHasDeal);
    expect(await linked(id)).toBe(first);
    expect(await deals()).toHaveLength(1);
  });

  it("someone who may only look: refused with the look words", async () => {
    const { viewer, house, start, deals } = await setup();
    const id = await house();
    expect(await said(start(id, viewer))).toBe(REFUSAL_WORDS.look);
    expect(await deals()).toEqual([]);
  });
});

describe("what happens to the house afterwards", () => {
  it("canceling the deal lets go of the house; the step is not done; a new deal can be linked", async () => {
    const { a, house, start, linked, stepDone } = await setup();
    const id = await house();
    const first = await start(id);
    await a.mutation(api.transactions.updateStatus, { id: first, status: "canceled" });
    expect(await linked(id)).toBeUndefined();
    expect(await stepDone(id)).toBe(false);
    const second = await start(id);
    expect(await linked(id)).toBe(second);
  });

  it("canceling lets go of every house of the workspace pointing at the deal, also one linked by hand", async () => {
    const { t, a, b, house, start, linked } = await setup();
    const own = await house();
    const byHand = await house();
    const theirs = await house("under_contract", b);
    const deal = await start(own);
    await t.run(async (ctx) => {
      await ctx.db.patch(byHand, { transactionId: deal });
      await ctx.db.patch(theirs, { transactionId: deal });
    });
    await a.mutation(api.transactions.updateStatus, { id: deal, status: "canceled" });
    expect(await linked(own)).toBeUndefined();
    expect(await linked(byHand)).toBeUndefined();
    // Another workspace's row is never touched.
    expect(await linked(theirs)).toBe(deal);
  });

  it("reopening a canceled deal takes the house back when it is free", async () => {
    const { a, house, start, linked } = await setup();
    const id = await house();
    const deal = await start(id);
    await a.mutation(api.transactions.updateStatus, { id: deal, status: "canceled" });
    await a.mutation(api.transactions.updateStatus, { id: deal, status: "pending" });
    expect(await linked(id)).toBe(deal);
  });

  it("…and not when another deal has it since", async () => {
    const { a, house, start, linked } = await setup();
    const id = await house();
    const first = await start(id);
    await a.mutation(api.transactions.updateStatus, { id: first, status: "canceled" });
    const second = await start(id);
    await a.mutation(api.transactions.updateStatus, { id: first, status: "active" });
    expect(await linked(id)).toBe(second);
  });

  it("closing the deal keeps the link", async () => {
    const { a, house, start, linked } = await setup();
    const id = await house();
    const deal = await start(id);
    await a.mutation(api.transactions.updateStatus, { id: deal, status: "closed" });
    expect(await linked(id)).toBe(deal);
  });

  it("deleting a deal lets go of the house", async () => {
    const { t, a, house, start, linked } = await setup();
    const id = await house();
    const deal = await start(id);
    await a.mutation(api.transactions.remove, { id: deal });
    vi.useFakeTimers();
    try {
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await linked(id)).toBeUndefined();
  });
});

describe("the house a new deal is started for (?property=)", () => {
  it("its own house, with its seller and any deal it has; null for another workspace's or none", async () => {
    const { a, b, house, start, seller } = await setup();
    const id = await house();
    expect(await a.query(api.transactions.houseForNewDeal, { id })).toEqual({
      _id: id,
      address: "12 Palm Way, Cape Coral",
      seller: { _id: seller, primaryName: "Sam Seller" },
      problem: null,
      dealId: null,
    });
    const deal = await start(id);
    expect(await a.query(api.transactions.houseForNewDeal, { id })).toMatchObject({ dealId: deal });
    expect(await b.query(api.transactions.houseForNewDeal, { id })).toBeNull();
    expect(await a.query(api.transactions.houseForNewDeal, { id: "nonsense" })).toBeNull();
  });

  it("says why a house that cannot start one cannot", async () => {
    const { t, a, house } = await setup();
    const live = await house("live");
    expect(await a.query(api.transactions.houseForNewDeal, { id: live })).toMatchObject({ problem: DEAL_MESSAGES.houseNotUnderContract });
    const archived = await house();
    await t.run((ctx) => ctx.db.patch(archived, { archivedAt: 5 }));
    expect(await a.query(api.transactions.houseForNewDeal, { id: archived })).toMatchObject({ problem: DEAL_MESSAGES.houseArchived });
  });
});
