import { describe, expect, it } from "vitest";
import { OFFER_NETS, offerNets, offerNetsWords, type OfferNetsSheet } from "../lib/offerNets";
import type { NetSheetLine, OfferNow } from "../lib/netSheet";

// Every standing offer's net, side by side, from the saved sheet's costs: read-only, nothing ranked.

const line = (key: string, label: string, extra: Partial<NetSheetLine> = {}): NetSheetLine => ({ key, label, credit: false, ...extra });
const offer = (id: string, priceCents: number, extra: Partial<OfferNow> = {}): OfferNow => ({
  _id: id,
  label: `Offer ${id}`,
  priceCents,
  updatedAt: 1_000,
  ...extra,
});
const sheet = (lines: NetSheetLine[], extra: Partial<OfferNetsSheet> = {}): OfferNetsSheet => ({ salePriceCents: 40_000_000, lines, ...extra });

describe("offer nets", () => {
  it("works out percent lines again at each offer's price; amounts and credits as saved; in the board's order", () => {
    const lines = [line("a", "Commission", { percentHundredths: 600 }), line("b", "Title", { amountCents: 200_000 }), line("c", "HOA credit", { credit: true, amountCents: 50_000 })];
    const nets = offerNets(sheet(lines), [offer("2", 45_000_000), offer("1", 40_000_000)]);
    expect(nets.columns.map((column) => column.offerId)).toEqual(["2", "1"]);
    expect(nets.columns[0]).toMatchObject({ priceCents: 45_000_000, concessionsCents: 0, costsCents: 2_700_000 + 200_000, creditsCents: 50_000 });
    expect(nets.columns[0].netCents).toBe(45_000_000 - 2_900_000 + 50_000);
    expect(nets.columns[1]).toMatchObject({ costsCents: 2_400_000 + 200_000, netCents: 40_000_000 - 2_600_000 + 50_000 });
    expect(nets).not.toHaveProperty("sheetConcessionsCents");
  });

  it("puts each offer's own concessions in the sheet's line (a percent line becomes the amount), or adds the row; $0 for none", () => {
    const lines = [line("c", "Seller concessions", { percentHundredths: 100 }), line("t", "Title", { amountCents: 100_000 })];
    const nets = offerNets(sheet(lines, { concessionsFrom: null }), [offer("1", 40_000_000, { concessionsCents: 600_000 }), offer("2", 41_000_000)]);
    expect(nets.columns[0]).toMatchObject({ concessionsCents: 600_000, costsCents: 100_000, netCents: 40_000_000 - 700_000 });
    expect(nets.columns[1]).toMatchObject({ concessionsCents: 0, costsCents: 100_000, netCents: 41_000_000 - 100_000 });
    // No concessions line on the sheet: the row is still counted.
    const bare = offerNets(sheet([line("t", "Title", { amountCents: 100_000 })]), [offer("1", 40_000_000, { concessionsCents: 600_000 })]);
    expect(bare.columns[0]).toMatchObject({ concessionsCents: 600_000, costsCents: 100_000, netCents: 40_000_000 - 700_000 });
    // A concessions line someone marked as a credit is still the offer's cost here.
    const credited = offerNets(sheet([line("c", "Seller concessions", { credit: true, amountCents: 1 })], { concessionsFrom: null }), [offer("1", 1_000_000, { concessionsCents: 10_000 })]);
    expect(credited.columns[0].netCents).toBe(990_000);
  });

  it("blank lines are counted as blank, never as $0 costs", () => {
    const nets = offerNets(sheet([line("a", "Repairs"), line("b", "Title", { amountCents: 100 })]), [offer("1", 1_000)]);
    expect(nets.columns[0]).toMatchObject({ blank: 1, costsCents: 100, netCents: 900 });
  });

  it("leaves withdrawn offers out and counts them; keeps escalations at the offer price", () => {
    const nets = offerNets(sheet([]), [offer("1", 40_000_000, { escalationUpToCents: 43_000_000 }), offer("2", 42_000_000, { withdrawnAt: 5 }), offer("3", 1, { withdrawnAt: 6 })]);
    expect(nets.columns).toHaveLength(1);
    expect(nets.columns[0]).toMatchObject({ priceCents: 40_000_000, netCents: 40_000_000, escalationUpToCents: 43_000_000 });
    expect(nets.leftOut).toBe(2);
    expect(OFFER_NETS.leftOut(2)).toBe("2 withdrawn offers are left out.");
    expect(OFFER_NETS.leftOut(1)).toBe("1 withdrawn offer is left out.");
    expect(OFFER_NETS.escalation(43_000_000)).toBe("This offer can escalate up to $430,000.00; this net is at its offer price.");
  });

  describe("the sheet's own concessions figure: said once when no column uses it", () => {
    const concessions = (cents: number) => [line("c", "Seller concessions", { amountCents: cents })];
    const source = { offerId: "1", label: "Offer 1", cents: 600_000, termsAt: 1_000 };

    it("typed: said, and the figure is the sheet's", () => {
      const nets = offerNets(sheet(concessions(450_000), { concessionsFrom: null }), [offer("1", 40_000_000, { concessionsCents: 600_000 })]);
      expect(nets.sheetConcessionsCents).toBe(450_000);
      expect(OFFER_NETS.sheetConcessionsNotUsed(450_000)).toBe(
        "Seller concessions here are each offer's own; the $4,500.00 on this sheet's Seller concessions line is not used.",
      );
    });

    it("a percent line is said at the sheet's own price", () => {
      const nets = offerNets(sheet([line("c", "Seller concessions", { percentHundredths: 150 })], { concessionsFrom: null }), [offer("1", 1)]);
      expect(nets.sheetConcessionsCents).toBe(600_000);
    });

    it("an offer's figure, that offer shown: nothing said; that offer withdrawn or removed: said", () => {
      expect(offerNets(sheet(concessions(600_000), { concessionsFrom: source }), [offer("1", 40_000_000, { concessionsCents: 600_000 })])).not.toHaveProperty(
        "sheetConcessionsCents",
      );
      expect(offerNets(sheet(concessions(600_000), { concessionsFrom: source }), [offer("1", 40_000_000, { withdrawnAt: 2 })]).sheetConcessionsCents).toBe(600_000);
      expect(offerNets(sheet(concessions(600_000), { concessionsFrom: source }), [offer("2", 40_000_000)]).sheetConcessionsCents).toBe(600_000);
    });

    it("S18: that offer has changed its concessions since: the sheet's figure is in no column, so it is said", () => {
      const nets = (cents?: number) =>
        offerNets(sheet(concessions(600_000), { concessionsFrom: source }), [offer("1", 40_000_000, { ...(cents !== undefined ? { concessionsCents: cents } : {}) })]);
      expect(nets(400_000).sheetConcessionsCents).toBe(600_000);
      expect(nets().sheetConcessionsCents).toBe(600_000);
      expect(nets(600_000)).not.toHaveProperty("sheetConcessionsCents");
    });

    it("a typed $0: nothing goes unused, so nothing is said", () => {
      expect(offerNets(sheet(concessions(0), { concessionsFrom: null }), [offer("1", 1, { concessionsCents: 5 })])).not.toHaveProperty("sheetConcessionsCents");
    });

    it("an old sheet with no record: credited to its price's offer only while the line holds that figure", () => {
      const priceFrom = { offerId: "1", label: "Offer 1", priceCents: 40_000_000, concessionsCents: 600_000, termsAt: 1_000 };
      const shown = [offer("1", 40_000_000, { concessionsCents: 600_000 })];
      expect(offerNets(sheet(concessions(600_000), { priceFrom }), shown)).not.toHaveProperty("sheetConcessionsCents");
      expect(offerNets(sheet(concessions(450_000), { priceFrom }), shown).sheetConcessionsCents).toBe(450_000);
    });

    it("an empty line, or none: nothing said", () => {
      expect(offerNets(sheet([line("c", "Seller concessions")], { concessionsFrom: null }), [offer("1", 1)])).not.toHaveProperty("sheetConcessionsCents");
      expect(offerNets(sheet([], { concessionsFrom: null }), [offer("1", 1)])).not.toHaveProperty("sheetConcessionsCents");
    });
  });

  it("S18: says under its column when an offer the sheet took a figure from has changed since the sheet was saved; no other offer", () => {
    const priceFrom = { offerId: "1", label: "Offer 1", priceCents: 40_000_000, termsAt: 900 };
    const concessionsFrom = { offerId: "2", label: "Offer 2", cents: 5, termsAt: 900 };
    const offers = [offer("1", 42_000_000, { escalationUpToCents: 43_000_000 }), offer("2", 41_000_000), offer("3", 41_000_000)];
    const notes = (savedAt?: number) =>
      offerNetsWords(offerNets(sheet([], { priceFrom, concessionsFrom, ...(savedAt !== undefined ? { updatedAt: savedAt } : {}) }), offers), String).columns.map((column) => column.note);
    const changed = "This offer has changed since the net sheet was saved; this column uses its terms now.";
    const escalates = "This offer can escalate up to $430,000.00; this net is at its offer price.";
    expect(notes(999)).toEqual([`${changed} ${escalates}`, changed, null]);
    expect(notes(1_000)).toEqual([escalates, null, null]);
    expect(notes()).toEqual([escalates, null, null]);
  });

  it("says plainly that every column uses the same costs, and never ranks or recommends", () => {
    expect(OFFER_NETS.sameCosts).toBe(
      "Every column uses the same costs from the saved net sheet, so different closing dates or terms that would change the costs are not reflected here.",
    );
    const words = Object.values(OFFER_NETS)
      .map((entry) => (typeof entry === "function" ? (entry as (value: number) => string)(1) : entry))
      .join(" ");
    expect(words).not.toMatch(/best|highest|recommend|winner|strongest|top/i);
  });
});

describe("what the block and its PDF say (offerNetsWords)", () => {
  const day = (time: number) => `day ${time}`;

  it("says the same costs once, then each column's five figures and its note, in the agent's order", () => {
    const lines = [
      line("a", "Commission", { percentHundredths: 600 }),
      line("b", "Title", { amountCents: 290_000 }),
      line("h", "HOA credit", { credit: true, amountCents: 50_000 }),
      line("x", "Survey"),
      line("c", "Seller concessions", { amountCents: 450_000 }),
    ];
    const nets = offerNets(sheet(lines, { concessionsFrom: null }), [
      offer("A", 40_000_000, { concessionsCents: 600_000 }),
      offer("B", 41_500_000, { escalationUpToCents: 43_000_000, updatedAt: 2_000 }),
      offer("W", 50_000_000, { withdrawnAt: 5 }),
    ]);
    const words = offerNetsWords(nets, day);
    expect(words.notes).toEqual([
      OFFER_NETS.sameCosts,
      "Seller concessions here are each offer's own; the $4,500.00 on this sheet's Seller concessions line is not used.",
      "1 line on the saved sheet has no amount yet and is not counted.",
      "1 withdrawn offer is left out.",
    ]);
    expect(words.columns).toEqual([
      {
        offerId: "A",
        label: "Offer A",
        asOf: "as it stood on day 1000",
        cells: ["$400,000.00", "-$6,000.00", "-$26,900.00", "+$500.00", "$367,600.00"],
        note: null,
      },
      {
        offerId: "B",
        label: "Offer B",
        asOf: "as it stood on day 2000",
        cells: ["$415,000.00", "None listed", "-$27,800.00", "+$500.00", "$387,700.00"],
        note: "This offer can escalate up to $430,000.00; this net is at its offer price.",
      },
    ]);
    expect(OFFER_NETS.rows).toEqual(["Offer price", "Seller concessions", "Other costs on the sheet", "Credits on the sheet", "Estimated net to the seller"]);
  });

  it("says nothing extra when there is nothing to say", () => {
    const words = offerNetsWords(offerNets(sheet([line("b", "Title", { amountCents: 100_000 })]), [offer("1", 40_000_000)]), day);
    expect(words.notes).toEqual([OFFER_NETS.sameCosts]);
    expect(OFFER_NETS.blankNotCounted(2)).toBe("2 lines on the saved sheet have no amount yet and are not counted.");
  });
});
