import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { NO_CONTINGENCIES } from "../lib/offers";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * A house that has any showing or offer is not deleted for good (the owner's yes of 2026-12-15): the Delete box
 * offers to archive it instead. Once its showings and offers are removed one by one, it may be deleted as before.
 */

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_owner" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_owner", role: "owner", name: "Olive", email: "o@example.test", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_viewer", role: "assistant", viewOnly: true, name: "Vera", email: "v@example.test", createdAt: 1 });
  });
  const a = t.withIdentity(makeIdentity("org_a", "user_owner"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const viewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
  const house = async () => {
    const id = await a.mutation(api.properties.create, { address: "12 Palm Way", city: "Cape Coral" });
    // Something spent on it and something made for it, so a refusal can be seen to have touched nothing.
    await t.run(async (ctx) => {
      await ctx.db.patch(id, { aiSpendUsd: 0.5 });
      await ctx.db.insert("propertySocialPosts", {
        organizationId: orgA, propertyId: id, occasion: "just_listed", platform: "facebook", text: "x", generatedAt: 1, updatedAt: 1,
      });
    });
    await a.mutation(api.netSheets.save, { propertyId: id, salePriceCents: 42_500_000, lines: [], basedOn: null });
    return id;
  };
  const showing = (propertyId: Id<"properties">, date = "2026-12-02") =>
    a.mutation(api.propertyShowings.add, {
      propertyId,
      terms: { date, time: "10:30", priceCameUp: false, conditionCameUp: false, followUp: false },
    });
  const offer = (propertyId: Id<"properties">, label = "Offer 1") =>
    a.mutation(api.propertyOffers.add, { propertyId, terms: { label, priceCents: 42_000_000, contingencies: { ...NO_CONTINGENCIES } } });
  const left = (id: Id<"properties">) =>
    t.run(async (ctx) => ({
      house: (await ctx.db.get(id)) !== null,
      showings: (await ctx.db.query("propertyShowings").collect()).length,
      offers: (await ctx.db.query("propertyOffers").collect()).length,
      posts: (await ctx.db.query("propertySocialPosts").collect()).length,
      netSheets: (await ctx.db.query("sellerNetSheets").collect()).length,
      spend: (await ctx.db.query("assistantSpend").collect()).length,
    }));
  return { t, orgA, a, b, viewer, house, showing, offer, left };
}

async function said(work: Promise<unknown>): Promise<string> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("a house with showings or offers is kept", () => {
  it("with a showing, it is not deleted, says why, and nothing is touched or counted as spent", async () => {
    const { a, house, showing, left } = await setup();
    const id = await house();
    await showing(id);
    expect(await said(a.mutation(api.propertyRemove.remove, { id }))).toBe(
      "This house has 1 showing, so it is kept: it is not deleted for good. Archive it to hide it from your list. " +
        "To delete it for good, remove its showings and offers first, one by one.",
    );
    expect(await left(id)).toEqual({ house: true, showings: 1, offers: 0, posts: 1, netSheets: 1, spend: 0 });
  });

  it("with an offer, the same", async () => {
    const { a, house, offer, left } = await setup();
    const id = await house();
    await offer(id);
    expect(await said(a.mutation(api.propertyRemove.remove, { id }))).toBe(
      "This house has 1 offer, so it is kept: it is not deleted for good. Archive it to hide it from your list. " +
        "To delete it for good, remove its showings and offers first, one by one.",
    );
    expect(await left(id)).toEqual({ house: true, showings: 0, offers: 1, posts: 1, netSheets: 1, spend: 0 });
  });

  it("with both, the words count both", async () => {
    const { a, house, showing, offer } = await setup();
    const id = await house();
    await showing(id, "2026-12-02");
    await showing(id, "2026-12-03");
    await showing(id, "2026-12-04");
    await offer(id);
    expect(await said(a.mutation(api.propertyRemove.remove, { id }))).toBe(
      "This house has 3 showings and 1 offer, so it is kept: it is not deleted for good. Archive it to hide it from your list. " +
        "To delete it for good, remove its showings and offers first, one by one.",
    );
  });

  it("an archived house with showings is refused the same way", async () => {
    const { a, house, showing, left } = await setup();
    const id = await house();
    await showing(id);
    await a.mutation(api.properties.setArchived, { id, archived: true });
    expect(await said(a.mutation(api.propertyRemove.remove, { id }))).toContain("This house has 1 showing, so it is kept");
    expect((await left(id)).house).toBe(true);
  });

  it("after its showings and offers are removed one by one, it is deleted as before", async () => {
    const { a, house, showing, offer, left } = await setup();
    const id = await house();
    const seen = await showing(id);
    const made = await offer(id);
    await a.mutation(api.propertyShowings.remove, { id: seen });
    expect(await said(a.mutation(api.propertyRemove.remove, { id }))).toContain("This house has 1 offer, so it is kept");
    await a.mutation(api.propertyOffers.remove, { id: made });
    expect(await a.mutation(api.propertyRemove.remove, { id })).toEqual({ ok: true });
    expect(await left(id)).toEqual({ house: false, showings: 0, offers: 0, posts: 0, netSheets: 0, spend: 1 });
  });

  it("with neither, it is deleted as before", async () => {
    const { a, house, left } = await setup();
    const id = await house();
    expect(await a.mutation(api.propertyRemove.remove, { id })).toEqual({ ok: true });
    expect(await left(id)).toEqual({ house: false, showings: 0, offers: 0, posts: 0, netSheets: 0, spend: 1 });
  });

  it("another workspace still gets 'Property not found', and cannot read what a house keeps", async () => {
    const { a, b, house, showing } = await setup();
    const id = await house();
    await showing(id);
    await expect(b.mutation(api.propertyRemove.remove, { id })).rejects.toThrow("Property not found");
    expect(await b.query(api.propertyRemove.keeps, { id })).toBeNull();
    expect(await a.query(api.propertyRemove.keeps, { id })).toEqual({ showings: 1, offers: 0, archived: false });
  });

  it("what a house keeps: its counts and whether it is archived; any member may read it", async () => {
    const { a, viewer, house, showing, offer } = await setup();
    const id = await house();
    expect(await a.query(api.propertyRemove.keeps, { id })).toEqual({ showings: 0, offers: 0, archived: false });
    await showing(id, "2026-12-02");
    await showing(id, "2026-12-03");
    await offer(id, "Offer 1");
    await offer(id, "Offer 2");
    await a.mutation(api.properties.setArchived, { id, archived: true });
    expect(await viewer.query(api.propertyRemove.keeps, { id })).toEqual({ showings: 2, offers: 2, archived: true });
  });

  it("a video being made is still answered first", async () => {
    const { t, a, house, showing } = await setup();
    const id = await house();
    await showing(id);
    await t.run((ctx) =>
      ctx.db.patch(id, { video: { slug: "x", state: "making", phase: "making", run: 1, photosTotal: 1, photosSent: 1, photosAdded: 1, updatedAt: 1 } }),
    );
    expect(await a.mutation(api.propertyRemove.remove, { id })).toMatchObject({ ok: false, message: expect.stringContaining("video is being made") });
  });

  it("a house with a deal and nothing kept is deleted; the deal keeps its address, and canceling and reopening it still work", async () => {
    const { t, orgA, a, house } = await setup();
    const id = await house();
    const seller = await createTestContact(t, orgA, { primaryName: "Sam Seller" });
    await t.run((ctx) => ctx.db.patch(id, { stage: "under_contract", sellerContactId: seller }));
    const deal = await a.mutation(api.transactions.create, {
      contactId: seller, propertyAddress: "12 Palm Way, Cape Coral", type: "seller", status: "pending", propertyId: id,
    });
    expect(await a.mutation(api.propertyRemove.remove, { id })).toEqual({ ok: true });
    expect(await t.run((ctx) => ctx.db.get(deal))).toMatchObject({ propertyAddress: "12 Palm Way, Cape Coral", propertyId: id });
    await a.mutation(api.transactions.updateStatus, { id: deal, status: "canceled" });
    await a.mutation(api.transactions.updateStatus, { id: deal, status: "pending" });
    expect(await t.run((ctx) => ctx.db.get(deal))).toMatchObject({ status: "pending" });
  });
});
