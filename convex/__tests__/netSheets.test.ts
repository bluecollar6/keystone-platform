import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  NET_SHEET_FROM_OFFER,
  NET_SHEET_MAX_LINES,
  concessionsLine,
  concessionsLineAt,
  concessionsMemoryOf,
  concessionsStatus,
  concessionsStillFrom,
  formatCents,
  lineSignature,
  lineState,
  lineAmount,
  netSheetTotals,
  parseDollars,
  parsePercent,
  percentOf,
  priceFromStatus,
  sameNetSheet,
  shortfallText,
  type NetSheetLine,
} from "../lib/netSheet";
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
    const property = { address: "12 Palm Way", stage: "prospect", stageChangedAt: now, photoCount: 0, photosReadCount: 0, createdAt: now };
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

const line = (key: string, extra: Partial<NetSheetLine> = {}): NetSheetLine => ({ key, label: key, credit: false, ...extra });

describe("seller net sheet: the arithmetic", () => {
  it("takes a percent of the price in whole cents, rounding half up, and adds exactly", () => {
    expect(percentOf(41_234_567, 600)).toBe(2_474_074); // 6% of $412,345.67 = $24,740.74
    expect(formatCents(percentOf(41_234_567, 600))).toBe("$24,740.74");
    expect(percentOf(35_000_000, 70)).toBe(245_000); // 0.70% of $350,000 = $2,450.00
    expect(percentOf(1_001, 5_000)).toBe(501); // half a cent rounds up
    expect(percentOf(999, 5_000)).toBe(500);
    const totals = netSheetTotals(41_234_567, [
      line("commission", { percentHundredths: 600 }),
      line("payoff", { amountCents: 18_000_012 }),
      line("hoa", { amountCents: 25_050, credit: true }),
      line("repairs"),
    ]);
    expect(totals.costsCents).toBe(2_474_074 + 18_000_012);
    expect(totals.creditsCents).toBe(25_050);
    expect(totals.netCents).toBe(41_234_567 - 2_474_074 - 18_000_012 + 25_050);
    expect(totals.blank).toBe(1);
  });

  it("an empty sheet has no net until there is a price; a percent with no price is not counted", () => {
    expect(netSheetTotals(null, [])).toMatchObject({ netCents: null, costsCents: 0, creditsCents: 0, blank: 0 });
    expect(netSheetTotals(null, [line("commission", { percentHundredths: 600 })])).toMatchObject({ netCents: null, blank: 1 });
    expect(netSheetTotals(50_000_000, [])).toMatchObject({ netCents: 50_000_000 });
    // Costs above the price: a negative net, said as it is.
    expect(netSheetTotals(10_000, [line("payoff", { amountCents: 25_000 })]).netCents).toBe(-15_000);
    expect(formatCents(-15_000)).toBe("-$150.00");
  });

  it("reads dollars and percents the way people type them, and refuses the rest", () => {
    expect(parseDollars("412,345.67")).toEqual({ cents: 41_234_567 });
    expect(parseDollars("$412,345.67")).toEqual({ cents: 41_234_567 });
    expect(parseDollars(" 412345 ")).toEqual({ cents: 41_234_500 });
    expect(parseDollars("0.5")).toEqual({ cents: 50 });
    for (const bad of ["", "-5", "1.234", "abc", "1e5", "100000000.01"]) expect(parseDollars(bad)).toHaveProperty("error");
    expect(parseDollars("100,000,000")).toEqual({ cents: 10_000_000_000 });
    expect(parsePercent("6")).toEqual({ hundredths: 600 });
    expect(parsePercent("0.70")).toEqual({ hundredths: 70 });
    expect(parsePercent("6%")).toEqual({ hundredths: 600 });
    for (const bad of ["100.01", "-1", "six"]) expect(parsePercent(bad)).toHaveProperty("error");
  });

  it("takes commas only as thousands groups, and never rounds a percent", () => {
    expect(parseDollars("1,234,567.89")).toEqual({ cents: 123_456_789 });
    expect(parseDollars("$1,000")).toEqual({ cents: 100_000 });
    for (const slip of ["1,23", "412,34", "1,2345", ",123", "123,", "1,,234", "12,345,67"]) {
      expect(parseDollars(slip)).toEqual({ error: "Enter an amount in dollars, like 412,345.67." });
    }
    expect(parsePercent("2.875")).toEqual({ error: "Enter a percent from 0 to 100 with at most two decimals, like 6 or 0.70." });
    expect(parsePercent("6.125%")).toEqual({ error: "Enter a percent from 0 to 100 with at most two decimals, like 6 or 0.70." });
  });

  it("says what is true below zero, with and without credits, and shows nothing as $0.00", () => {
    // Price 100,000, costs 150,000, credit 20,000: the costs are 30,000 more than price and credits together.
    const totals = netSheetTotals(10_000_000, [line("payoff", { amountCents: 15_000_000 }), line("hoa", { amountCents: 2_000_000, credit: true })]);
    expect(shortfallText(totals.netCents!, totals.creditsCents)).toBe(
      "The costs entered are $30,000.00 more than the sale price and credits together.",
    );
    expect(shortfallText(-15_000, 0)).toBe("The costs entered are $150.00 more than the sale price.");
    expect(lineAmount(0, false)).toBe("$0.00");
    expect(lineAmount(0, true)).toBe("$0.00");
    expect(lineAmount(125_050, false)).toBe("-$1,250.50");
    expect(lineAmount(25_050, true)).toBe("+$250.50");
  });

  it("two sheets are the same whatever order a line's fields arrive in", () => {
    const typed = { salePriceCents: 100, lines: [{ key: "a", label: "Repairs", credit: false, amountCents: 5 }] };
    const fromBackend = { salePriceCents: 100, lines: [{ amountCents: 5, credit: false, key: "a", label: "Repairs" }] };
    expect(sameNetSheet(typed, fromBackend)).toBe(true);
    expect(sameNetSheet(typed, { ...fromBackend, lines: [{ ...fromBackend.lines[0], amountCents: 6 }] })).toBe(false);
    expect(sameNetSheet(typed, { salePriceCents: 100, lines: [{ key: "a", label: "Repairs", credit: false, percentHundredths: 5 }] })).toBe(false);
    expect(sameNetSheet(typed, { salePriceCents: 101, lines: typed.lines })).toBe(false);
    expect(sameNetSheet({ salePriceCents: null, lines: [] }, { salePriceCents: null, lines: [] })).toBe(true);
  });
});

describe("seller net sheet: from an offer", () => {
  const offerNow = (extra: Record<string, unknown> = {}) => ({ _id: "o2", label: "Offer 2", priceCents: 41_500_000, concessionsCents: 600_000, updatedAt: 10, ...extra });
  const took = { offerId: "o2", label: "Offer 2", priceCents: 41_500_000, concessionsCents: 600_000, termsAt: 10 };
  const day = "December 8, 2026";

  it("finds the Seller concessions line whatever its capitals and spacing, and no other", () => {
    expect(concessionsLineAt(["Commission", "seller  CONCESSIONS ", "Seller concessions"])).toBe(1);
    expect(concessionsLineAt(["Commission", "Concessions to the buyer"])).toBe(-1);
  });

  it("says where the offer stands: the same, changed in price or concessions, kept, withdrawn or removed", () => {
    expect(priceFromStatus(took, [offerNow()]).kind).toBe("same");
    // A change to its other terms does not count.
    expect(priceFromStatus(took, [offerNow({ updatedAt: 11, earnestMoneyCents: 1 })]).kind).toBe("same");
    expect(priceFromStatus(took, [offerNow({ updatedAt: 11, priceCents: 42_000_000 })]).kind).toBe("changed");
    expect(priceFromStatus(took, [offerNow({ updatedAt: 11, concessionsCents: undefined })]).kind).toBe("changed");
    const kept = { ...took, kept: { priceCents: 42_000_000, concessionsCents: 600_000, at: 12 } };
    expect(priceFromStatus(kept, [offerNow({ updatedAt: 11, priceCents: 42_000_000 })]).kind).toBe("kept");
    // Kept, then only another term edited: still kept (S2).
    expect(priceFromStatus(kept, [offerNow({ updatedAt: 13, priceCents: 42_000_000, earnestMoneyCents: 1 })]).kind).toBe("kept");
    // Kept, then its price or concessions changed again: asked again.
    expect(priceFromStatus(kept, [offerNow({ updatedAt: 13, priceCents: 43_000_000 })]).kind).toBe("changed");
    expect(priceFromStatus(kept, [offerNow({ updatedAt: 13, priceCents: 42_000_000, concessionsCents: 800_000 })]).kind).toBe("changed");
    // Withdrawn comes first and locks nothing.
    expect(priceFromStatus(took, [offerNow({ updatedAt: 11, priceCents: 1, withdrawnAt: 5 })]).kind).toBe("withdrawn");
    expect(priceFromStatus(took, []).kind).toBe("removed");
  });

  it("names the offer's concessions only while the line holds exactly that figure (S1, M2, nits)", () => {
    const none = { kind: "none" } as const;
    const amount = (cents: number) => ({ kind: "amount", cents }) as const;
    expect(concessionsLine([line("a", { label: "Commission" }), line("c", { label: "Seller concessions", amountCents: 600_000 })])).toEqual(amount(600_000));
    expect(concessionsLine([line("c", { label: "Seller concessions" })])).toEqual({ kind: "blank" });
    expect(concessionsLine([line("c", { label: "Seller concessions", percentHundredths: 200 })])).toEqual({ kind: "other" });
    expect(concessionsLine([])).toEqual(none);
    const took6 = { priceCents: 41_500_000, concessionsCents: 600_000 };
    const o2 = { offerId: "o2", label: "Offer 2" };
    const g = { offerId: "g", label: "The Garcias", cents: 600_000, termsAt: 1 };
    const fromO2 = { kind: "from", source: { ...g, offerId: "o2", label: "Offer 2" } } as const;
    const fromG = { kind: "from", source: g } as const;
    const typed = (cents: number) => ({ kind: "typed", cents }) as const;
    const unknown = (cents: number) => ({ kind: "unknown", cents }) as const;
    const empty = { kind: "empty" } as const;
    const noLine = { kind: "none" } as const;
    const said = "From Offer 2: sale price $415,000.00, as the offer said on December 8, 2026";
    // The offer has concessions.
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, fromO2, false)).toBe(
      "From Offer 2: sale price $415,000.00 and seller concessions $6,000.00, as the offer said on December 8, 2026.",
    );
    // Price and concessions from different offers: both said plainly.
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, fromG, false)).toBe(
      `${said}. The offer lists seller concessions of $6,000.00; the Seller concessions line holds $6,000.00 from The Garcias.`,
    );
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, typed(650_000), false)).toBe(`${said}; the Seller concessions line is as you typed it.`);
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, typed(650_000), false, { viewer: true })).toBe(`${said}; the Seller concessions line was typed on this sheet.`);
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, unknown(450_000), false)).toBe(
      `${said}. The offer lists seller concessions of $6,000.00; this sheet's Seller concessions line holds $4,500.00: check it.`,
    );
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, empty, false)).toBe(`${said}. The offer lists seller concessions of $6,000.00; the Seller concessions line is empty.`);
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, noLine, true)).toBe(
      `${said}. The offer lists seller concessions of $6,000.00: the sheet is full, so that line was not added.`,
    );
    expect(NET_SHEET_FROM_OFFER.took(o2, took6, day, noLine, false)).toBe(
      `${said}. The offer lists seller concessions of $6,000.00; this sheet has no Seller concessions line.`,
    );
    // The offer has none.
    const noConcessions = { priceCents: 41_500_000 };
    const lists = `${said}. The offer lists no seller concessions`;
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, empty, false)).toBe(`${lists}: that line is empty.`);
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, empty, false, { emptied: { label: "The Garcias", cents: 600_000 } })).toBe(
      `${lists}: the Seller concessions line, which held $6,000.00 from The Garcias, is now empty.`,
    );
    // Not known: left as it is, and said to need checking; never "as you typed it".
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, unknown(600_000), false)).toBe(
      `${lists}; this sheet's Seller concessions line holds $6,000.00: check it.`,
    );
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, unknown(600_000), false, { viewer: true })).toBe(
      `${lists}; this sheet's Seller concessions line holds $6,000.00.`,
    );
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, { kind: "unknown", cents: null }, false)).toBe(
      `${lists}; this sheet's Seller concessions line has a figure in it: check it.`,
    );
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, typed(250_000), false)).toBe(`${lists}: that line is as you typed it.`);
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, fromG, false)).toBe(`${lists}; the Seller concessions line holds $6,000.00 from The Garcias.`);
    expect(NET_SHEET_FROM_OFFER.took(o2, noConcessions, day, noLine, false)).toBe(`${lists}.`);
  });

  describe("the Seller concessions line's own state (one model: from an offer, typed, or not known)", () => {
    const conc = (extra: Partial<NetSheetLine>) => [line("c", { label: "Seller concessions", ...extra })];
    const g = { offerId: "g", label: "The Garcias", cents: 600_000, termsAt: 1 };

    it("from an offer exactly while the line holds its figure, again after a passing change; never dropped by one", () => {
      const memory = { source: g, baseline: lineSignature(conc({ amountCents: 600_000 })), known: true };
      expect(lineState(memory, conc({ amountCents: 600_000 }), 1).kind).toBe("from");
      expect(lineState(memory, conc({ amountCents: 6_000_000 }), 1)).toEqual({ kind: "typed", cents: 6_000_000 });
      expect(lineState(memory, conc({ percentHundredths: 100 }), 40_000_000)).toEqual({ kind: "typed", cents: 400_000 });
      // Back to the offer's figure: its again (the same memory, nothing forgotten).
      expect(lineState(memory, conc({ amountCents: 600_000 }), 1).kind).toBe("from");
      expect(lineState(memory, conc({}), 1)).toEqual({ kind: "empty" });
      expect(lineState(memory, [], 1)).toEqual({ kind: "none" });
    });

    it("not known stays not known until the line is changed here; a change makes it the agent's", () => {
      const unknownLine = conc({ amountCents: 600_000 });
      const memory = { source: null, baseline: lineSignature(unknownLine), known: false };
      expect(lineState(memory, unknownLine, 1)).toEqual({ kind: "unknown", cents: 600_000 });
      expect(lineState(memory, conc({ amountCents: 650_000 }), 1)).toEqual({ kind: "typed", cents: 650_000 });
      expect(lineState(memory, conc({ amountCents: 600_000, credit: true }), 1).kind).toBe("typed");
    });

    it("a saved sheet: its record; else its price's offer while the line holds that offer's figure; else not known", () => {
      const priceFrom = { offerId: "g", label: "The Garcias", priceCents: 41_000_000, concessionsCents: 600_000, termsAt: 1 };
      const record = { offerId: "m", label: "The Mercers", cents: 600_000, termsAt: 2 };
      expect(concessionsMemoryOf({ lines: conc({ amountCents: 600_000 }), concessionsFrom: record, priceFrom }).source).toEqual(record);
      // Never recorded (an old sheet), while the line holds the price's offer's figure: that offer's, as the From line
      // already says, so taking an offer with none empties it (M2, M1).
      const oldSheet = concessionsMemoryOf({ lines: conc({ amountCents: 600_000 }), priceFrom });
      expect(lineState(oldSheet, conc({ amountCents: 600_000 }), 1)).toEqual({ kind: "from", source: { offerId: "g", label: "The Garcias", cents: 600_000, termsAt: 1 } });
      // S8: saved as typed (null) stays typed, even when the figure equals the price's offer's.
      const savedTyped = concessionsMemoryOf({ lines: conc({ amountCents: 600_000 }), concessionsFrom: null, priceFrom });
      expect(lineState(savedTyped, conc({ amountCents: 600_000 }), 1)).toEqual({ kind: "typed", cents: 600_000 });
      // An old sheet whose line holds some other figure: not known, never typed (M1).
      const old = concessionsMemoryOf({ lines: conc({ amountCents: 600_000 }), priceFrom: { ...priceFrom, concessionsCents: undefined } });
      expect(lineState(old, conc({ amountCents: 600_000 }), 1)).toEqual({ kind: "unknown", cents: 600_000 });
      const noRecord = concessionsMemoryOf({ lines: conc({ amountCents: 600_000 }), priceFrom: null });
      expect(lineState(noRecord, conc({ amountCents: 600_000 }), 1).kind).toBe("unknown");
      // Saved as typed: typed.
      const typedSaved = concessionsMemoryOf({ lines: conc({ amountCents: 450_000 }), concessionsFrom: null, priceFrom });
      expect(lineState(typedSaved, conc({ amountCents: 450_000 }), 1).kind).toBe("typed");
    });

    it("where the line's offer stands: changed only when its concessions differ", () => {
      const offer = { _id: "g", label: "The Garcias", priceCents: 1, concessionsCents: 600_000, updatedAt: 5 };
      expect(concessionsStatus(g, [offer]).kind).toBe("same");
      expect(concessionsStatus(g, [{ ...offer, priceCents: 2, updatedAt: 9 }]).kind).toBe("same");
      expect(concessionsStatus(g, [{ ...offer, concessionsCents: 400_000 }]).kind).toBe("changed");
      expect(concessionsStatus(g, [{ ...offer, concessionsCents: undefined }]).kind).toBe("changed");
      expect(concessionsStatus(g, [{ ...offer, withdrawnAt: 1 }]).kind).toBe("withdrawn");
      expect(concessionsStatus(g, []).kind).toBe("removed");
    });
  });

  it("says the rest in plain words; kept names whichever figure changed", () => {
    expect(NET_SHEET_FROM_OFFER.changed("Offer 2", 42_000_000, 500_000)).toBe(
      "From Offer 2, changed after this sheet took its figures: the offer now says $420,000.00 and seller concessions $5,000.00.",
    );
    expect(NET_SHEET_FROM_OFFER.kept("Offer 2", took, day, { priceCents: 42_000_000, concessionsCents: 600_000 })).toBe(
      "This sheet keeps the figures from Offer 2 as of December 8, 2026: sale price $415,000.00. The offer now says $420,000.00.",
    );
    expect(NET_SHEET_FROM_OFFER.kept("Offer 2", took, day, { priceCents: 41_500_000, concessionsCents: 800_000 })).toBe(
      "This sheet keeps the figures from Offer 2 as of December 8, 2026: seller concessions $6,000.00. The offer now says seller concessions $8,000.00.",
    );
    expect(NET_SHEET_FROM_OFFER.kept("Offer 2", took, day, { priceCents: 42_000_000 })).toBe(
      "This sheet keeps the figures from Offer 2 as of December 8, 2026: sale price $415,000.00 and seller concessions $6,000.00. The offer now says $420,000.00 and no seller concessions.",
    );
    expect(NET_SHEET_FROM_OFFER.withdrawn("Offer 2", 41_500_000)).toBe(
      "From Offer 2, now withdrawn: this sheet still uses its price, $415,000.00. Use the list price, or type another.",
    );
    expect(NET_SHEET_FROM_OFFER.removed("Offer 2")).toBe("The offer you used (Offer 2) was removed. The sale price stays as saved.");
  });

  it("reads right whether an offer is called Offer 2 or by its buyers' name", () => {
    const took = { priceCents: 47_000_000, concessionsCents: 600_000 };
    const held = { kind: "amount", cents: 600_000 } as const;
    const mercers = { offerId: "m", label: "The Mercers" };
    expect(NET_SHEET_FROM_OFFER.took(mercers, { priceCents: 45_500_000 }, day, { kind: "empty" }, false, { emptied: { label: "The Garcias", cents: 600_000 } })).toBe(
      "From The Mercers: sale price $455,000.00, as the offer said on December 8, 2026. The offer lists no seller concessions: the Seller concessions line, which held $6,000.00 from The Garcias, is now empty.",
    );
    expect(NET_SHEET_FROM_OFFER.listPriceEmptied({ label: "The Garcias", cents: 600_000 })).toBe(
      "The Seller concessions line, which held $6,000.00 from The Garcias, is now empty.",
    );
    expect(NET_SHEET_FROM_OFFER.concessionsFrom("The Garcias", 600_000)).toBe("From The Garcias: $6,000.00");
    expect(NET_SHEET_FROM_OFFER.concessionsWithdrawn("The Garcias", 600_000)).toBe(
      "The Seller concessions line holds $6,000.00 from The Garcias, now withdrawn: check it.",
    );
    expect(NET_SHEET_FROM_OFFER.concessionsRemoved("The Okonkwos", 300_000)).toBe(
      "The Seller concessions line holds $3,000.00 from The Okonkwos, an offer since removed: check it.",
    );
    // S7: the PDF says which offer, true in every state.
    expect(NET_SHEET_FROM_OFFER.pdfPrice("The Garcias", day, true)).toBe("Sale price and seller concessions from The Garcias, as the offer stood on December 8, 2026.");
    expect(NET_SHEET_FROM_OFFER.pdfPrice("The Mercers", day, false)).toBe("Sale price from The Mercers, as the offer stood on December 8, 2026.");
    expect(NET_SHEET_FROM_OFFER.pdfPrice("Offer 2", day, false, "withdrawn")).toBe(
      "Sale price from Offer 2, as the offer stood on December 8, 2026. The offer has since been withdrawn.",
    );
    expect(NET_SHEET_FROM_OFFER.pdfPrice("The Garcias", day, true, "changed")).toBe(
      "Sale price and seller concessions from The Garcias, as the offer stood on December 8, 2026. The offer has changed since then.",
    );
    expect(NET_SHEET_FROM_OFFER.pdfConcessions("The Garcias", day, "removed")).toBe(
      "Seller concessions from The Garcias, as the offer stood on December 8, 2026. The offer has since been removed.",
    );
    // S4: the concessions' own offer changed.
    expect(NET_SHEET_FROM_OFFER.concessionsChanged("The Garcias", 400_000, 600_000)).toBe(
      "The seller concessions from The Garcias changed after this sheet took them: the offer now lists $4,000.00; this sheet has $6,000.00.",
    );
    expect(NET_SHEET_FROM_OFFER.concessionsChanged("The Garcias", undefined, 600_000)).toBe(
      "The seller concessions from The Garcias changed after this sheet took them: the offer now lists none; this sheet has $6,000.00.",
    );
    expect(NET_SHEET_FROM_OFFER.concessionsLock("The Garcias")).toBe("Choose first: the seller concessions from The Garcias changed since this sheet used them.");
    // Nits: a viewer is told facts only, never what to do.
    expect(NET_SHEET_FROM_OFFER.withdrawn("The Garcias", 47_000_000, 600_000, true)).toBe(
      "From The Garcias, now withdrawn: this sheet still uses its price, $470,000.00, and its seller concessions, $6,000.00.",
    );
    expect(NET_SHEET_FROM_OFFER.removed("The Okonkwos", 300_000, true)).toBe(
      "The offer this sheet used (The Okonkwos) was removed. The sale price and the seller concessions of $3,000.00 stay as saved.",
    );
    expect(NET_SHEET_FROM_OFFER.concessionsWithdrawn("The Garcias", 600_000, true)).toBe("The Seller concessions line holds $6,000.00 from The Garcias, now withdrawn.");
    expect(NET_SHEET_FROM_OFFER.changed("The Garcias", 48_000_000, undefined)).toBe(
      "From The Garcias, changed after this sheet took its figures: the offer now says $480,000.00 and no seller concessions.",
    );
    expect(NET_SHEET_FROM_OFFER.takeNew("The Garcias")).toBe("Use the new figures from The Garcias");
    expect(NET_SHEET_FROM_OFFER.lock("The Garcias")).toBe("Choose first: the figures from The Garcias changed since this sheet used them.");
    expect(NET_SHEET_FROM_OFFER.escalation(43_000_000)).toBe(
      "The offer can escalate up to $430,000.00. This sheet uses its offer price: type the price it reaches if it escalates.",
    );
    // Gone offers: the concessions are said only while the line holds exactly that offer's figure.
    expect(concessionsStillFrom(took, held)).toBe(600_000);
    expect(concessionsStillFrom(took, { kind: "amount", cents: 450_000 })).toBeUndefined();
    expect(concessionsStillFrom(took, { kind: "blank" })).toBeUndefined();
    expect(concessionsStillFrom({ priceCents: 1 }, held)).toBeUndefined();
    expect(NET_SHEET_FROM_OFFER.withdrawn("The Garcias", 47_000_000, 600_000)).toBe(
      "From The Garcias, now withdrawn: this sheet still uses its price, $470,000.00, and its seller concessions, $6,000.00. Use the list price, or type another, and check the Seller concessions line.",
    );
    expect(NET_SHEET_FROM_OFFER.withdrawn("The Garcias", 47_000_000)).toBe(
      "From The Garcias, now withdrawn: this sheet still uses its price, $470,000.00. Use the list price, or type another.",
    );
    expect(NET_SHEET_FROM_OFFER.removed("The Okonkwos", 300_000)).toBe(
      "The offer you used (The Okonkwos) was removed. The sale price and the seller concessions of $3,000.00 stay as saved: check both.",
    );
    expect(NET_SHEET_FROM_OFFER.removed("The Okonkwos")).toBe("The offer you used (The Okonkwos) was removed. The sale price stays as saved.");
  });

  async function withOffer() {
    const base = await setup();
    const terms = { label: "Offer 2", priceCents: 41_500_000, concessionsCents: 600_000, contingencies: { inspection: false, financing: false, appraisal: false, saleOfBuyersHome: false } };
    const offerId = await base.owner.mutation(api.propertyOffers.add, { propertyId: base.house, terms });
    const offerAt = (await base.t.run((ctx) => ctx.db.get(offerId)))!.updatedAt;
    const lines = [line("c", { label: "Seller concessions", amountCents: 600_000 })];
    const saveAs = async (salePriceCents: number, priceFrom: unknown) => {
      const before = await base.owner.query(api.netSheets.get, { propertyId: base.house });
      await base.owner.mutation(api.netSheets.save, { propertyId: base.house, salePriceCents, lines, basedOn: before?.updatedAt ?? null, priceFrom } as never);
      return (await base.owner.query(api.netSheets.get, { propertyId: base.house }))!.priceFrom;
    };
    const status = async () => {
      const sheet = await base.owner.query(api.netSheets.get, { propertyId: base.house });
      const offers = await base.owner.query(api.propertyOffers.list, { propertyId: base.house });
      return sheet?.priceFrom ? priceFromStatus(sheet.priceFrom, offers).kind : null;
    };
    return { ...base, terms, offerId, offerAt, saveAs, status };
  }

  it("records the offer's own figures when taken; keeps the record when the offer changes; drops it for a typed price", async () => {
    const { owner, t, offerId, offerAt, terms, saveAs, status } = await withOffer();
    expect(await saveAs(41_500_000, { offerId, take: { termsAt: offerAt } })).toEqual({
      offerId,
      label: "Offer 2",
      priceCents: 41_500_000,
      concessionsCents: 600_000,
      termsAt: offerAt,
    });
    // The offer changes: saving the sheet again keeps what it took, so the screen goes on saying so.
    await owner.mutation(api.propertyOffers.update, { id: offerId, terms: { ...terms, priceCents: 42_000_000 }, basedOn: offerAt });
    expect(await status()).toBe("changed");
    expect(await saveAs(41_500_000, { offerId })).toMatchObject({ priceCents: 41_500_000, termsAt: offerAt });
    // Kept on purpose: the offer's figures now are recorded as kept, read from the offer.
    const keptAt = (await t.run((ctx) => ctx.db.get(offerId)))!.updatedAt;
    expect(await saveAs(41_500_000, { offerId, keep: { termsAt: keptAt } })).toMatchObject({
      priceCents: 41_500_000,
      termsAt: offerAt,
      kept: { priceCents: 42_000_000, concessionsCents: 600_000, at: expect.any(Number) },
    });
    expect(await status()).toBe("kept");
    // Its new figures taken.
    const changedAt = (await t.run((ctx) => ctx.db.get(offerId)))!.updatedAt;
    expect(await saveAs(42_000_000, { offerId, take: { termsAt: changedAt } })).toEqual({
      offerId,
      label: "Offer 2",
      priceCents: 42_000_000,
      concessionsCents: 600_000,
      termsAt: changedAt,
    });
    // A price typed by hand: nothing recorded, whatever the screen sends.
    expect(await saveAs(41_000_000, { offerId })).toBeNull();
    expect(await saveAs(41_000_000, { offerId, take: { termsAt: changedAt } })).toBeNull();
    expect(await saveAs(42_000_000, null)).toBeNull();
  });

  it("S6: a take after the offer changed is refused, so the screen asks again; the screen's figures are never recorded", async () => {
    const { t, offerId, offerAt, saveAs, status } = await withOffer();
    await t.run((ctx) => ctx.db.patch(offerId, { concessionsCents: 800_000, updatedAt: offerAt + 5 }));
    await expect(saveAs(41_500_000, { offerId, take: { termsAt: offerAt } })).rejects.toThrow(NET_SHEET_FROM_OFFER.takeRefused);
    await expect(saveAs(41_500_000, { offerId, take: { termsAt: offerAt + 9 } })).rejects.toThrow(NET_SHEET_FROM_OFFER.takeRefused);
    expect(await saveAs(41_500_000, { offerId, take: { termsAt: offerAt + 5 } })).toMatchObject({ concessionsCents: 800_000, termsAt: offerAt + 5 });
    expect(await status()).toBe("same");
  });

  it("S13: a concessions figure kept by the agent is stored marked kept, stays kept on later saves, and is unmarked by a take", async () => {
    const { owner, t, house, offerId, offerAt, terms } = await withOffer();
    const lines = [line("c", { label: "Seller concessions", amountCents: 600_000 })];
    const save = async (concessionsFrom: unknown) => {
      const before = await owner.query(api.netSheets.get, { propertyId: house });
      await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 40_000_000, lines, basedOn: before?.updatedAt ?? null, priceFrom: null, concessionsFrom } as never);
      return (await owner.query(api.netSheets.get, { propertyId: house }))!.concessionsFrom;
    };
    expect(await save({ offerId, take: { termsAt: offerAt } })).toEqual({ offerId, label: "Offer 2", cents: 600_000, termsAt: offerAt });
    await owner.mutation(api.propertyOffers.update, { id: offerId, terms: { ...terms, concessionsCents: 400_000 }, basedOn: offerAt });
    expect(await save({ offerId, keep: true })).toEqual({ offerId, label: "Offer 2", cents: 600_000, termsAt: offerAt, kept: true });
    expect(await save({ offerId })).toMatchObject({ kept: true });
    const nowAt = (await t.run((ctx) => ctx.db.get(offerId)))!.updatedAt;
    // Taking and keeping at once is refused; a take of another figure is the offer's again (no mark, and here null:
    // the line does not hold the offer's new figure).
    await expect(save({ offerId, take: { termsAt: nowAt }, keep: true })).rejects.toThrow();
    expect(await save({ offerId, take: { termsAt: nowAt } })).toBeNull();
  });

  it("S16: a save that leaves the record out keeps it while the line holds its figure, and clears it when the line does not; typed stays typed", async () => {
    const { owner, house, offerId, offerAt } = await withOffer();
    const read = async () => (await owner.query(api.netSheets.get, { propertyId: house }))!;
    const save = async (cents: number | undefined, record: Record<string, unknown>) => {
      const before = await owner.query(api.netSheets.get, { propertyId: house });
      await owner.mutation(api.netSheets.save, {
        propertyId: house, salePriceCents: 40_000_000, priceFrom: null, basedOn: before?.updatedAt ?? null,
        lines: [line("c", { label: "Seller concessions", ...(cents !== undefined ? { amountCents: cents } : {}) })], ...record,
      } as never);
      return await read();
    };
    const taken = { concessionsFrom: { offerId, take: { termsAt: offerAt } } };
    const record = { offerId, label: "Offer 2", cents: 600_000, termsAt: offerAt };
    for (const other of [650_000, undefined]) {
      expect((await save(600_000, taken)).concessionsFrom).toEqual(record);
      expect((await save(600_000, {})).concessionsFrom).toEqual(record);
      // Another figure, or none: not known, so it is never called The offer's, nor "typed".
      expect(await save(other, {})).not.toHaveProperty("concessionsFrom");
      // And the old figure typed back by such a save does not bring the record back.
      expect(await save(600_000, {})).not.toHaveProperty("concessionsFrom");
    }
    // Kept ones the same.
    await save(600_000, taken);
    expect((await save(600_000, { concessionsFrom: { offerId, keep: true } })).concessionsFrom).toMatchObject({ kept: true });
    expect(await save(650_000, {})).not.toHaveProperty("concessionsFrom");
    expect((await save(650_000, { concessionsFrom: null })).concessionsFrom).toBeNull();
    expect((await save(700_000, {})).concessionsFrom).toBeNull();
  });

  it("S9: keeping figures after the offer changed again meanwhile is refused; the figures the agent saw are the ones kept", async () => {
    const { owner, t, offerId, offerAt, terms, saveAs } = await withOffer();
    await saveAs(41_500_000, { offerId, take: { termsAt: offerAt } });
    await owner.mutation(api.propertyOffers.update, { id: offerId, terms: { ...terms, priceCents: 42_000_000 }, basedOn: offerAt });
    const seenAt = (await t.run((ctx) => ctx.db.get(offerId)))!.updatedAt;
    // Changed again before the agent's Keep reached the server.
    await t.run((ctx) => ctx.db.patch(offerId, { priceCents: 43_000_000, updatedAt: seenAt + 7 }));
    await expect(saveAs(41_500_000, { offerId, keep: { termsAt: seenAt } })).rejects.toThrow(NET_SHEET_FROM_OFFER.keepRefused);
    expect(NET_SHEET_FROM_OFFER.keepRefused).toBe("That offer changed again while you were choosing. Choose again which figures this sheet uses.");
    expect(await saveAs(41_500_000, { offerId, keep: { termsAt: seenAt + 7 } })).toMatchObject({ kept: { priceCents: 43_000_000 } });
  });

  it("S6 (the reviewer's P1): figures the offer never had are never recorded as taken from it", async () => {
    const { owner, house, t, offerId, offerAt, terms } = await withOffer();
    await owner.mutation(api.propertyOffers.update, { id: offerId, terms, basedOn: offerAt });
    const now = (await t.run((ctx) => ctx.db.get(offerId)))!.updatedAt;
    const lines = [line("c", { label: "Seller concessions", amountCents: 1_234_500 })];
    // An old time: refused.
    await expect(
      owner.mutation(api.netSheets.save, {
        propertyId: house, salePriceCents: 99_900_000, lines, basedOn: null,
        priceFrom: { offerId, take: { termsAt: offerAt } }, concessionsFrom: { offerId, take: { termsAt: offerAt } },
      }),
    ).rejects.toThrow(NET_SHEET_FROM_OFFER.takeRefused);
    // The time it has now, with other figures in the boxes: saved, and nothing claimed from the offer.
    await owner.mutation(api.netSheets.save, {
      propertyId: house, salePriceCents: 99_900_000, lines, basedOn: null,
      priceFrom: { offerId, take: { termsAt: now } }, concessionsFrom: { offerId, take: { termsAt: now } },
    });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ priceFrom: null, concessionsFrom: null });
  });

  it("M1: once its offer is deleted the sheet still saves; only taking or keeping that offer's price is refused", async () => {
    const { t, offerId, offerAt, saveAs } = await withOffer();
    await saveAs(41_500_000, { offerId, take: { termsAt: offerAt } });
    await t.run((ctx) => ctx.db.delete(offerId));
    // Saved again at the same price: the record stays, so the screen can say the offer was removed.
    expect(await saveAs(41_500_000, { offerId })).toMatchObject({ offerId, priceCents: 41_500_000, label: "Offer 2" });
    // A typed price: saved, nothing recorded.
    expect(await saveAs(40_000_000, { offerId })).toBeNull();
    const gone = "That offer is no longer on this property. Choose an offer again, or type the price.";
    await expect(saveAs(41_500_000, { offerId, take: { termsAt: offerAt } })).rejects.toThrow(gone);
    await expect(saveAs(41_500_000, { offerId, keep: { termsAt: offerAt } })).rejects.toThrow(gone);
  });

  it("S5: the offer's name is refreshed at each save while it exists, and kept once it is gone", async () => {
    const { owner, house, t, offerId, offerAt, terms, saveAs } = await withOffer();
    await saveAs(41_500_000, { offerId, take: { termsAt: offerAt } });
    await owner.mutation(api.propertyOffers.update, { id: offerId, terms: { ...terms, label: "The Garcias" }, basedOn: offerAt });
    const sheet = await owner.query(api.netSheets.get, { propertyId: house });
    await owner.mutation(api.netSheets.save, {
      propertyId: house, salePriceCents: 41_500_000, lines: sheet!.lines, basedOn: sheet!.updatedAt,
      priceFrom: { offerId }, concessionsFrom: { offerId },
    });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({
      priceFrom: { label: "The Garcias", termsAt: offerAt },
      concessionsFrom: { label: "The Garcias", cents: 600_000 },
    });
    await t.run((ctx) => ctx.db.delete(offerId));
    expect(await saveAs(41_500_000, { offerId })).toMatchObject({ label: "The Garcias" });
  });

  it("never takes an offer from another property or another workspace; a plain re-save naming one records nothing", async () => {
    const { owner, house, other, t } = await setup();
    const elsewhere = await t.run(async (ctx) => {
      const otherOrgHouse = (await ctx.db.get(other))!;
      return await ctx.db.insert("propertyOffers", {
        organizationId: otherOrgHouse.organizationId,
        propertyId: other,
        position: 1,
        label: "Theirs",
        priceCents: 1,
        concessionsCents: 600_000,
        contingencies: { inspection: false, financing: false, appraisal: false, saleOfBuyersHome: false },
        createdAt: 1,
        updatedAt: 1,
        updatedBy: "x",
      });
    });
    await expect(
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null, priceFrom: { offerId: elsewhere, take: { termsAt: 1 } } }),
    ).rejects.toThrow("That offer is no longer on this property. Choose an offer again, or type the price.");
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null, priceFrom: { offerId: elsewhere } });
    expect((await owner.query(api.netSheets.get, { propertyId: house }))!.priceFrom).toBeNull();
    // Its concessions: never recorded, never named.
    await owner.mutation(api.netSheets.save, {
      propertyId: house, salePriceCents: 1, lines: [line("c", { label: "Seller concessions", amountCents: 600_000 })],
      basedOn: (await owner.query(api.netSheets.get, { propertyId: house }))!.updatedAt, concessionsFrom: { offerId: elsewhere, take: { termsAt: 1 } },
    });
    expect((await owner.query(api.netSheets.get, { propertyId: house }))!.concessionsFrom).toBeNull();
  });

  describe("where the Seller concessions figure came from, apart from the price", () => {
    const concessions = (cents?: number) => [line("c", { label: "Seller concessions", ...(cents !== undefined ? { amountCents: cents } : {}) })];
    async function saveWith(base: Awaited<ReturnType<typeof withOffer>>, salePriceCents: number, cents: number | undefined, concessionsFrom: unknown) {
      const before = await base.owner.query(api.netSheets.get, { propertyId: base.house });
      await base.owner.mutation(api.netSheets.save, {
        propertyId: base.house,
        salePriceCents,
        lines: concessions(cents),
        basedOn: before?.updatedAt ?? null,
        concessionsFrom,
      } as never);
      return (await base.owner.query(api.netSheets.get, { propertyId: base.house }))!.concessionsFrom;
    }

    it("records the offer's figure while the line holds it, even under a typed price; null once the line holds another", async () => {
      const base = await withOffer();
      const { offerId, offerAt } = base;
      const taken = { offerId, label: "Offer 2", cents: 600_000, termsAt: offerAt };
      expect(await saveWith(base, 41_500_000, 600_000, { offerId, take: { termsAt: offerAt } })).toEqual(taken);
      // The price typed by hand: the concessions are still the offer's, and saving again keeps that without a take.
      expect(await saveWith(base, 40_000_000, 600_000, { offerId })).toEqual(taken);
      expect(await saveWith(base, 40_000_000, 650_000, { offerId })).toBeNull();
      expect(await saveWith(base, 40_000_000, undefined, null)).toBeNull();
      // A take whose figure is not in the line records nothing.
      expect(await saveWith(base, 40_000_000, 500_000, { offerId, take: { termsAt: offerAt } })).toBeNull();
    });

    it("\"unknown\" unsets it (not known); a save that leaves it out keeps the record", async () => {
      const base = await withOffer();
      const { offerId, offerAt } = base;
      await saveWith(base, 41_500_000, 600_000, { offerId, take: { termsAt: offerAt } });
      expect(await saveWith(base, 41_500_000, 600_000, undefined)).toMatchObject({ offerId, cents: 600_000 });
      expect(await saveWith(base, 41_500_000, 600_000, "unknown")).toBeUndefined();
      const sheet = await base.owner.query(api.netSheets.get, { propertyId: base.house });
      expect(sheet).not.toHaveProperty("concessionsFrom");
    });

    it("S3 (the reviewer's P2): a removed offer never blocks a save: its take records null, its saved record is kept", async () => {
      const base = await withOffer();
      const { offerId, offerAt, t } = base;
      await t.run((ctx) => ctx.db.delete(offerId));
      // Taken on the screen, never saved, then removed: the save goes through.
      expect(await saveWith(base, 40_500_000, 600_000, { offerId, take: { termsAt: offerAt } })).toBeNull();
      const again = await withOffer();
      await saveWith(again, 41_500_000, 600_000, { offerId: again.offerId, take: { termsAt: again.offerAt } });
      await again.t.run((ctx) => ctx.db.delete(again.offerId));
      expect(await saveWith(again, 40_000_000, 600_000, { offerId: again.offerId })).toMatchObject({ offerId: again.offerId, cents: 600_000 });
    });

    it("an old sheet: its price's offer's figure in the line is kept as that offer's on a plain save", async () => {
      const base = await withOffer();
      const { offerId, offerAt } = base;
      await base.owner.mutation(api.netSheets.save, {
        propertyId: base.house, salePriceCents: 41_500_000, lines: concessions(600_000), basedOn: null, priceFrom: { offerId, take: { termsAt: offerAt } },
      });
      expect(await base.owner.query(api.netSheets.get, { propertyId: base.house })).not.toHaveProperty("concessionsFrom");
      expect(await saveWith(base, 41_500_000, 600_000, { offerId })).toMatchObject({ offerId, cents: 600_000, termsAt: offerAt });
    });
  });
});

describe("seller net sheet: saving and reading", () => {
  it("saves the agent's figures on the property and reads them back; saving again replaces them", async () => {
    const { owner, house, t } = await setup();
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toBeNull();
    await owner.mutation(api.netSheets.save, {
      propertyId: house,
      salePriceCents: 42_500_000,
      lines: [line("a", { label: "  Commission ", percentHundredths: 600 }), line("b", { label: "Repairs" })],
      basedOn: null,
    });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({
      salePriceCents: 42_500_000,
      lines: [{ key: "a", label: "Commission", credit: false, percentHundredths: 600 }, { key: "b", label: "Repairs", credit: false }],
    });
    // An empty sheet is allowed: no price, no lines.
    const first = await owner.query(api.netSheets.get, { propertyId: house });
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: null, lines: [], basedOn: first!.updatedAt });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: null, lines: [] });
    expect(await t.run((ctx) => ctx.db.query("sellerNetSheets").collect())).toHaveLength(1);
  });

  it("another workspace can neither read nor change it, nor reach its own sheet through someone else's property", async () => {
    const { owner, stranger, house, other } = await setup();
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    await expect(stranger.query(api.netSheets.get, { propertyId: house })).rejects.toThrow("Property not found");
    await expect(stranger.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null })).rejects.toThrow(
      "Property not found",
    );
    await expect(owner.query(api.netSheets.get, { propertyId: other })).rejects.toThrow("Property not found");
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 42_500_000 });
  });

  it("a member who may only view can read it but not change it; someone signed out gets nothing", async () => {
    const { owner, helper, house, t } = await setup();
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    expect(await helper.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 42_500_000 });
    await expect(helper.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null })).rejects.toThrow(
      "but not change it",
    );
    await expect(t.query(api.netSheets.get, { propertyId: house })).rejects.toThrow("Not authenticated");
  });

  it("refuses what the screen refuses: bad prices, too many lines, long or empty labels, both kinds on one line", async () => {
    const { owner, house } = await setup();
    const save = (salePriceCents: number | null, lines: NetSheetLine[]) =>
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents, lines, basedOn: null });
    await expect(save(0, [])).rejects.toThrow("sale price");
    await expect(save(-100, [])).rejects.toThrow("sale price");
    await expect(save(12.5, [])).rejects.toThrow("sale price");
    await expect(save(10_000_000_001, [])).rejects.toThrow("sale price");
    await expect(save(100, Array.from({ length: NET_SHEET_MAX_LINES + 1 }, (_, i) => line(`k${i}`)))).rejects.toThrow("30 lines");
    await expect(save(100, [line("a", { label: "   " })])).rejects.toThrow("description");
    await expect(save(100, [line("a", { label: "x".repeat(61) })])).rejects.toThrow("description");
    await expect(save(100, [line("a"), line("a")])).rejects.toThrow("told apart");
    await expect(save(100, [line("a", { amountCents: 5, percentHundredths: 5 })])).rejects.toThrow("not both");
    await expect(save(100, [line("a", { amountCents: -5 })])).rejects.toThrow("at most");
    await expect(save(100, [line("a", { percentHundredths: 10_001 })])).rejects.toThrow("0 to 100");
    await expect(save(100, [line("a", { percentHundredths: 6.5 })])).rejects.toThrow("0 to 100");
    // Exactly at the limits is fine.
    await save(10_000_000_000, [...Array.from({ length: NET_SHEET_MAX_LINES - 1 }, (_, i) => line(`k${i}`)), line("last", { label: "x".repeat(60), percentHundredths: 10_000 })]);
  });

  it("refuses a save made from an older copy, so nobody's figures are written over unseen", async () => {
    const { owner, house } = await setup();
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    const started = (await owner.query(api.netSheets.get, { propertyId: house }))!.updatedAt;
    // A teammate saves $450,000 from the copy they had.
    await new Promise((resolve) => setTimeout(resolve, 2));
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 45_000_000, lines: [], basedOn: started });
    const newer = (await owner.query(api.netSheets.get, { propertyId: house }))!.updatedAt;
    expect(newer).not.toBe(started);
    // This screen still had the first copy: refused, in plain words, and the newer figures stay.
    await expect(
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: started }),
    ).rejects.toThrow("This net sheet was just saved somewhere else. Your figures are still on the screen: check them and save again.");
    // A screen that never saw a sheet cannot write over one either.
    await expect(
      owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 1, lines: [], basedOn: null }),
    ).rejects.toThrow("saved somewhere else");
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 45_000_000 });
    // Once the screen has the newer copy, saving goes through.
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 43_000_000, lines: [], basedOn: newer });
    expect(await owner.query(api.netSheets.get, { propertyId: house })).toMatchObject({ salePriceCents: 43_000_000 });
  });

  it("goes when its property is deleted, and other properties keep theirs", async () => {
    const { owner, house, t } = await setup();
    const second = await t.run(async (ctx) => {
      const property = (await ctx.db.get(house))!;
      const { _id, _creationTime, ...rest } = property;
      void _id;
      void _creationTime;
      return await ctx.db.insert("properties", { ...rest, address: "14 Palm Way" });
    });
    await owner.mutation(api.netSheets.save, { propertyId: house, salePriceCents: 42_500_000, lines: [], basedOn: null });
    await owner.mutation(api.netSheets.save, { propertyId: second, salePriceCents: 30_000_000, lines: [], basedOn: null });
    expect(await owner.mutation(api.propertyRemove.remove, { id: house })).toEqual({ ok: true });
    const left = await t.run((ctx) => ctx.db.query("sellerNetSheets").collect());
    expect(left.map((sheet) => sheet.propertyId)).toEqual([second]);
  });

  it("keeps 'not yet known' only on a blank line that asks for it, and compares it like any other field", async () => {
    const { owner, house } = await setup();
    await owner.mutation(api.netSheets.save, {
      propertyId: house,
      salePriceCents: 42_500_000,
      lines: [
        line("repairs", { showUnknown: true }),
        line("payoff", { amountCents: 100, showUnknown: true }),
        line("commission", { percentHundredths: 600, showUnknown: true }),
        line("concessions", { showUnknown: false }),
      ],
      basedOn: null,
    });
    const sheet = (await owner.query(api.netSheets.get, { propertyId: house }))!;
    expect(sheet.lines.map((entry) => entry.showUnknown)).toEqual([true, undefined, undefined, undefined]);
    expect(sameNetSheet({ salePriceCents: 1, lines: [line("a", { showUnknown: true })] }, { salePriceCents: 1, lines: [line("a")] })).toBe(false);
    expect(sameNetSheet({ salePriceCents: 1, lines: [line("a", { showUnknown: false })] }, { salePriceCents: 1, lines: [line("a")] })).toBe(true);
  });
});

