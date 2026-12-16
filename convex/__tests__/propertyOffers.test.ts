import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  NO_CONTINGENCIES,
  OFFERS_MAX,
  OFFER_WITHDRAWN,
  WITHDRAWN_BY_MISTAKE_MS,
  OFFER_ROW_HEADINGS,
  cleanOffer,
  formatOfferDate,
  isRealDate,
  offerRows,
  offersForSellerPage,
  sameOffer,
  type OfferTerms,
} from "../lib/offers";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const now = Date.now();
  const [house, other] = await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
    const property = { address: "12 Palm Way", stage: "live", stageChangedAt: now, photoCount: 0, photosReadCount: 0, createdAt: now };
    return [
      await ctx.db.insert("properties", { organizationId: orgA, ...property } as never),
      await ctx.db.insert("properties", { organizationId: orgB, ...property, address: "9 Bay St" } as never),
    ] as Id<"properties">[];
  });
  return {
    t,
    house,
    other,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const offer = (label: string, priceCents: number, extra: Partial<OfferTerms> = {}): OfferTerms => ({
  label,
  priceCents,
  contingencies: { ...NO_CONTINGENCIES },
  ...extra,
});

describe("offers: the terms as shown", () => {
  it("every offer gets the same rows, in the same order, each term as entered and nothing worked out", () => {
    const rows = offerRows(
      offer("Offer 1", 42_500_000, {
        financing: "fha",
        downPaymentPercentHundredths: 350,
        earnestMoneyCents: 1_000_000,
        closingDate: "2027-03-05",
        contingencies: { inspection: true, financing: true, appraisal: false, saleOfBuyersHome: false },
        otherContingencies: "HOA documents",
        contingencyNotes: "Inspection 10 days",
        concessionsCents: 500_000,
        escalationUpToCents: 45_000_000,
        escalationByCents: 100_000,
        notes: "Pre-approval attached",
      }),
    );
    expect(rows.map((row) => row.heading)).toEqual([...OFFER_ROW_HEADINGS]);
    expect(Object.fromEntries(rows.map((row) => [row.heading, row.value]))).toEqual({
      Price: "$425,000.00",
      Financing: "FHA",
      "Down payment": "3.5% of the price",
      "Earnest money deposit": "$10,000.00",
      "Closing date": "March 5, 2027",
      Contingencies: "Inspection, Financing, HOA documents",
      "Contingency periods and notes": "Inspection 10 days",
      "Seller concessions": "$5,000.00",
      Escalation: "Up to $450,000.00, in steps of $1,000.00",
      Notes: "Pre-approval attached",
    });
    const empty = Object.fromEntries(offerRows(offer("Offer 2", 40_000_000)).map((row) => [row.heading, row.value]));
    expect(empty).toMatchObject({ Financing: "not entered", "Down payment": "not entered", "Closing date": "not entered", Contingencies: "not entered" });
    // An offer that states it has none says so plainly.
    const none = offerRows(offer("Cash", 1, { noContingencies: true })).find((row) => row.heading === "Contingencies");
    expect(none).toEqual({ heading: "Contingencies", value: "None", entered: true });
    expect(offerRows(offer("x", 1, { financing: "other", financingOther: "Seller financing" }))[1].value).toBe("Other: Seller financing");
  });

  it("dates are real calendar dates and never slip a day", () => {
    expect(isRealDate("2027-02-28")).toBe(true);
    expect(isRealDate("2028-02-29")).toBe(true);
    for (const bad of ["2027-02-29", "2027-13-01", "2027-1-5", "05/03/2027", "1999-12-31", "", "2027-02-30"]) expect(isRealDate(bad)).toBe(false);
    expect(formatOfferDate("2027-01-01")).toBe("January 1, 2027");
  });

  it("keeps only what applies, trimmed, and compares field by field whatever the order", () => {
    expect(cleanOffer(offer("  Offer 1 ", 1, { financing: "cash", financingOther: "ignored", notes: "   " }))).toEqual(
      offer("Offer 1", 1, { financing: "cash" }),
    );
    const typed = offer("Offer 1", 5, { earnestMoneyCents: 2 });
    const backend = { contingencies: { appraisal: false, financing: false, inspection: false, saleOfBuyersHome: false }, earnestMoneyCents: 2, label: "Offer 1", priceCents: 5 };
    expect(sameOffer(typed, backend)).toBe(true);
    expect(sameOffer(typed, { ...backend, earnestMoneyCents: 3 })).toBe(false);
    expect(sameOffer(typed, { ...backend, contingencies: { ...backend.contingencies, appraisal: true } })).toBe(false);
  });
});

describe("offers: saving and reading", () => {
  it("keeps No contingencies as a plain yes, and only when ticked", async () => {
    const { owner, house } = await setup();
    await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Cash", 1, { noContingencies: true }) });
    await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Loan", 2, { noContingencies: false }) });
    const [cash, loan] = await owner.query(api.propertyOffers.list, { propertyId: house });
    expect(cash.noContingencies).toBe(true);
    expect(loan.noContingencies).toBeUndefined();
    expect(sameOffer(offer("Cash", 1, { noContingencies: true }), cash)).toBe(true);
    expect(sameOffer(offer("Cash", 1), cash)).toBe(false);
  });

  it("keeps the order they were entered in, never by price; moves one place at a time", async () => {
    const { owner, house } = await setup();
    for (const [label, price] of [["Offer 1", 40_000_000], ["Offer 2", 45_000_000], ["Offer 3", 42_500_000]] as const) {
      await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer(label, price) });
    }
    const labels = async () => (await owner.query(api.propertyOffers.list, { propertyId: house })).map((row) => row.label);
    expect(await labels()).toEqual(["Offer 1", "Offer 2", "Offer 3"]);
    const [first, , third] = await owner.query(api.propertyOffers.list, { propertyId: house });
    await owner.mutation(api.propertyOffers.move, { id: third._id, direction: "earlier" });
    expect(await labels()).toEqual(["Offer 1", "Offer 3", "Offer 2"]);
    // At the ends nothing moves.
    await owner.mutation(api.propertyOffers.move, { id: first._id, direction: "earlier" });
    expect(await labels()).toEqual(["Offer 1", "Offer 3", "Offer 2"]);
    await owner.mutation(api.propertyOffers.remove, { id: first._id });
    expect(await labels()).toEqual(["Offer 3", "Offer 2"]);
    // A new one goes at the end.
    await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 4", 1) });
    expect(await labels()).toEqual(["Offer 3", "Offer 2", "Offer 4"]);
  });

  it("an update replaces every term (a cleared term is gone), and one made from an older copy is refused", async () => {
    const { owner, house } = await setup();
    const id = await owner.mutation(api.propertyOffers.add, {
      propertyId: house,
      terms: offer("Offer 1", 40_000_000, { earnestMoneyCents: 500_000, notes: "Cash" }),
    });
    const [before] = await owner.query(api.propertyOffers.list, { propertyId: house });
    await owner.mutation(api.propertyOffers.update, { id, terms: offer("Offer 1", 41_000_000), basedOn: before.updatedAt });
    const [after] = await owner.query(api.propertyOffers.list, { propertyId: house });
    expect(after).toMatchObject({ priceCents: 41_000_000 });
    expect(after.earnestMoneyCents).toBeUndefined();
    expect(after.notes).toBeUndefined();
    expect(after.updatedAt).toBeGreaterThan(before.updatedAt);
    await expect(
      owner.mutation(api.propertyOffers.update, { id, terms: offer("Offer 1", 1), basedOn: before.updatedAt }),
    ).rejects.toThrow("This offer was just saved somewhere else. Your terms are still on the screen: check them and save again.");
    expect((await owner.query(api.propertyOffers.list, { propertyId: house }))[0].priceCents).toBe(41_000_000);
  });

  it("a withdrawn offer stays on file with its terms, keeps its place, and can be ticked back on and un-withdrawn", async () => {
    const { t, owner, house } = await setup();
    const one = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 1", 40_000_000) });
    const two = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 2", 41_500_000) });
    const listed = () => owner.query(api.propertyOffers.list, { propertyId: house });
    const [, before] = await listed();
    await expect(owner.mutation(api.propertyOffers.showOnSellerPage, { id: two, on: true })).rejects.toThrow(
      "Only a withdrawn offer can be ticked on or off the seller's page.",
    );
    await owner.mutation(api.propertyOffers.withdraw, { id: two, withdrawn: true });
    const [first, withdrawn] = await listed();
    expect(first._id).toBe(one);
    expect(withdrawn).toMatchObject({ _id: two, label: "Offer 2", priceCents: 41_500_000 });
    expect(withdrawn.withdrawnAt).toEqual(expect.any(Number));
    expect(withdrawn.onSellerPage).toBeUndefined();
    // Not a change to the terms: an editor open elsewhere can still save.
    expect(withdrawn.updatedAt).toBe(before.updatedAt);
    // Marking it again keeps the first date.
    await owner.mutation(api.propertyOffers.withdraw, { id: two, withdrawn: true });
    expect((await listed())[1].withdrawnAt).toBe(withdrawn.withdrawnAt);

    await owner.mutation(api.propertyOffers.showOnSellerPage, { id: two, on: true });
    expect((await listed())[1].onSellerPage).toBe(true);
    // Saving its terms keeps it withdrawn and ticked on.
    await owner.mutation(api.propertyOffers.update, { id: two, terms: offer("Offer 2", 41_000_000), basedOn: before.updatedAt });
    expect((await listed())[1]).toMatchObject({ priceCents: 41_000_000, withdrawnAt: withdrawn.withdrawnAt, onSellerPage: true });
    await owner.mutation(api.propertyOffers.showOnSellerPage, { id: two, on: false });
    expect((await listed())[1].onSellerPage).toBeUndefined();

    // Un-withdrawn: a standing offer again, the tick forgotten.
    await owner.mutation(api.propertyOffers.showOnSellerPage, { id: two, on: true });
    await owner.mutation(api.propertyOffers.withdraw, { id: two, withdrawn: false });
    const [, slip] = await listed();
    expect(slip.withdrawnAt).toBeUndefined();
    expect(slip.onSellerPage).toBeUndefined();
    // Taken back within minutes: a slip, so nothing says the buyer ever withdrew.
    expect(slip.backIn).toBeUndefined();

    // Really withdrawn, then back: when each was is kept, as a note; not a term, so updatedAt stays.
    const outAt = Date.now() - WITHDRAWN_BY_MISTAKE_MS - 1_000;
    await t.run((ctx) => ctx.db.patch(two, { withdrawnAt: outAt }));
    await owner.mutation(api.propertyOffers.withdraw, { id: two, withdrawn: false });
    const [, back] = await listed();
    expect(back.backIn).toEqual({ withdrawnAt: outAt, backAt: expect.any(Number) });
    expect(back.updatedAt).toBe(slip.updatedAt);
    // Saving its terms keeps the note; so does un-withdrawing a standing offer.
    await owner.mutation(api.propertyOffers.update, { id: two, terms: offer("Offer 2", 2), basedOn: back.updatedAt });
    expect((await listed())[1].backIn).toEqual(back.backIn);
    await owner.mutation(api.propertyOffers.withdraw, { id: two, withdrawn: false });
    expect((await listed())[1].backIn).toEqual(back.backIn);
    expect(OFFER_WITHDRAWN.backIn("December 8, 2026", "December 9, 2026")).toBe(
      "Was withdrawn on December 8, 2026; back in on December 9, 2026. Only you and your team see this.",
    );
    expect(OFFER_WITHDRAWN.backIn("December 8, 2026", "December 8, 2026")).toBe("Was withdrawn and put back in on December 8, 2026. Only you and your team see this.");
  });

  it("put back in by mistake and withdrawn again within minutes: withdrawn from the day it was, tick and all; later, it is a new withdrawal", async () => {
    const { t, owner, house } = await setup();
    const id = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("The Garcias", 40_000_000) });
    const now = async () => (await owner.query(api.propertyOffers.list, { propertyId: house }))[0];
    const mark = (withdrawn: boolean) => owner.mutation(api.propertyOffers.withdraw, { id, withdrawn });
    const wentOut = Date.now() - 2 * 86_400_000;
    for (const onSellerPage of [true, undefined]) {
      await t.run((ctx) => ctx.db.patch(id, { withdrawnAt: wentOut, onSellerPage }));
      await mark(false);
      expect(await now()).not.toHaveProperty("withdrawnAt");
      await mark(true);
      const again = await now();
      expect(again.withdrawnAt).toBe(wentOut);
      expect(again.onSellerPage).toBe(onSellerPage);
      expect(again.backIn).toBeUndefined();
    }
    // Back in for longer than that, then withdrawn again: today's date, no tick, and the note stays on file.
    await mark(false);
    const cameBack = Date.now() - WITHDRAWN_BY_MISTAKE_MS - 1_000;
    await t.run((ctx) => ctx.db.patch(id, { backIn: { withdrawnAt: wentOut, backAt: cameBack, onSellerPage: true } }));
    await mark(true);
    const later = await now();
    expect(later.withdrawnAt).toBeGreaterThan(cameBack);
    expect(later.onSellerPage).toBeUndefined();
    // Taken back at once: that was the slip, and the earlier note is as it was.
    await mark(false);
    expect((await now()).backIn).toEqual({ withdrawnAt: wentOut, backAt: cameBack, onSellerPage: true });
  });

  it("the seller's page: offers not withdrawn, and a withdrawn one only when ticked on, headed as withdrawn", () => {
    const one = { ...offer("Offer 1", 1), _id: "o1" };
    const two = { ...offer("Offer 2", 2), _id: "o2", withdrawnAt: 5 };
    const three = { ...offer("Offer 3", 3), _id: "o3", withdrawnAt: 6, onSellerPage: true };
    // The date in words comes from the screen's own calendar; here a stand-in that shows which time it was given.
    const page = offersForSellerPage([one, two, three], (time) => `day ${time}`);
    expect(page.offers.map((each) => [each._id, each.label])).toEqual([["o1", "Offer 1"], ["o3", "Offer 3 (withdrawn day 6)"]]);
    expect(page.leftOut).toBe(1);
    expect(offersForSellerPage([one], (time) => `day ${time}`).offers[0]).toBe(one);
    expect(OFFER_WITHDRAWN.printed("Mr Castillo", "December 8, 2026")).toBe("Mr Castillo (withdrawn December 8, 2026)");
    expect(OFFER_WITHDRAWN.stillCounts(12)).toBe("A withdrawn offer still counts toward the 12.");
    expect(OFFER_WITHDRAWN.leftOut(1)).toBe("The PDF leaves out 1 withdrawn offer. To include it, tick Show on the seller's page under it.");
    expect(OFFER_WITHDRAWN.leftOut(2)).toBe("The PDF leaves out 2 withdrawn offers. To include one, tick Show on the seller's page under it.");
  });

  it("another workspace can do nothing with them, and nothing reaches across", async () => {
    const { owner, stranger, house, other } = await setup();
    const id = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 1", 1) });
    await expect(stranger.query(api.propertyOffers.list, { propertyId: house })).rejects.toThrow("Property not found");
    await expect(stranger.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("x", 1) })).rejects.toThrow("Property not found");
    await expect(stranger.mutation(api.propertyOffers.update, { id, terms: offer("x", 1), basedOn: 0 })).rejects.toThrow("Offer not found");
    await expect(stranger.mutation(api.propertyOffers.remove, { id })).rejects.toThrow("Offer not found");
    await expect(stranger.mutation(api.propertyOffers.move, { id, direction: "later" })).rejects.toThrow("Offer not found");
    await expect(stranger.mutation(api.propertyOffers.withdraw, { id, withdrawn: true })).rejects.toThrow("Offer not found");
    await expect(stranger.mutation(api.propertyOffers.showOnSellerPage, { id, on: true })).rejects.toThrow("Offer not found");
    await expect(owner.query(api.propertyOffers.list, { propertyId: other })).rejects.toThrow("Property not found");
    expect(await owner.query(api.propertyOffers.list, { propertyId: house })).toHaveLength(1);
  });

  it("a member who may only view can read them but change nothing", async () => {
    const { owner, helper, house } = await setup();
    const id = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 1", 1) });
    expect(await helper.query(api.propertyOffers.list, { propertyId: house })).toHaveLength(1);
    await expect(helper.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("x", 1) })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.propertyOffers.update, { id, terms: offer("x", 1), basedOn: 0 })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.propertyOffers.remove, { id })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.propertyOffers.move, { id, direction: "later" })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.propertyOffers.withdraw, { id, withdrawn: true })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.propertyOffers.showOnSellerPage, { id, on: true })).rejects.toThrow("but not change it");
  });

  it("refuses the 13th offer and anything the screen refuses", async () => {
    const { owner, house } = await setup();
    const add = (terms: OfferTerms) => owner.mutation(api.propertyOffers.add, { propertyId: house, terms });
    await expect(add(offer("x".repeat(61), 1))).rejects.toThrow("name");
    await expect(add(offer("   ", 1))).rejects.toThrow("name");
    await expect(add(offer("a", 0))).rejects.toThrow("offer price");
    await expect(add(offer("a", 10_000_000_001))).rejects.toThrow("offer price");
    await expect(add(offer("a", 1, { closingDate: "2027-02-30" }))).rejects.toThrow("real closing date");
    await expect(add(offer("a", 1, { earnestMoneyCents: -1 }))).rejects.toThrow("at most");
    await expect(add(offer("a", 1, { downPaymentCents: 1, downPaymentPercentHundredths: 1 }))).rejects.toThrow("not both");
    await expect(add(offer("a", 1, { downPaymentPercentHundredths: 10_001 }))).rejects.toThrow("0 to 100");
    await expect(add(offer("a", 1, { notes: "x".repeat(1001) }))).rejects.toThrow("at most 1000");
    await expect(
      add(offer("a", 1, { noContingencies: true, contingencies: { ...NO_CONTINGENCIES, inspection: true } })),
    ).rejects.toThrow("An offer with no contingencies cannot also have one: untick one or the other.");
    await expect(add(offer("a", 1, { noContingencies: true, otherContingencies: "HOA documents" }))).rejects.toThrow(
      "no contingencies",
    );
    for (let n = 1; n <= OFFERS_MAX; n++) await add(offer(`Offer ${n}`, n));
    await expect(add(offer("Offer 13", 13))).rejects.toThrow("up to 12 offers");
  });

  it("keep their property from being deleted until they are removed one by one; other properties keep theirs", async () => {
    const { owner, house, t } = await setup();
    const second = await t.run(async (ctx) => {
      const { _id, _creationTime, ...rest } = (await ctx.db.get(house))!;
      void [_id, _creationTime];
      return await ctx.db.insert("properties", { ...rest, address: "14 Palm Way" });
    });
    const first = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 1", 1) });
    const next = await owner.mutation(api.propertyOffers.add, { propertyId: house, terms: offer("Offer 2", 2) });
    await owner.mutation(api.propertyOffers.add, { propertyId: second, terms: offer("Offer 1", 3) });
    await expect(owner.mutation(api.propertyRemove.remove, { id: house })).rejects.toThrow("This house has 2 offers, so it is kept");
    expect((await t.run((ctx) => ctx.db.query("propertyOffers").collect())).length).toBe(3);
    await owner.mutation(api.propertyOffers.remove, { id: first });
    await owner.mutation(api.propertyOffers.remove, { id: next });
    expect(await owner.mutation(api.propertyRemove.remove, { id: house })).toEqual({ ok: true });
    const left = await t.run((ctx) => ctx.db.query("propertyOffers").collect());
    expect(left.map((row) => row.propertyId)).toEqual([second]);
  });
});
