import {
  CONCESSIONS_LABEL,
  concessionsLineAt,
  formatCents,
  lineAmount,
  netSheetTotals,
  savedConcessionsFrom,
  sourceHolds,
  concessionsLine,
  type ConcessionsFrom,
  type NetSheetLine,
  type OfferNow,
  type PriceFrom,
} from "./netSheet";

/**
 * What the seller nets from each standing offer, side by side: the saved net sheet's costs, with each offer's price
 * and seller concessions put in (percent lines worked out again at its price). Read-only: nothing is ranked,
 * recommended or saved. Withdrawn offers are left out and counted.
 */

/** The saved sheet the nets are built from. */
export type OfferNetsSheet = {
  salePriceCents: number | null;
  lines: NetSheetLine[];
  priceFrom?: PriceFrom | null;
  concessionsFrom?: ConcessionsFrom | null;
  /** When it was saved: an offer it took a figure from may have changed since. */
  updatedAt?: number;
};

export type OfferNet = {
  offerId: string;
  label: string;
  /** When the offer last changed: "as it stood on" that day. */
  termsAt: number;
  priceCents: number;
  /** The offer's own seller concessions; 0 when it has none. */
  concessionsCents: number;
  /** The sheet's other lines at this price: costs and credits apart, and how many are still blank (not counted). */
  costsCents: number;
  creditsCents: number;
  blank: number;
  netCents: number;
  /** Counted at the offer price; said under the column. */
  escalationUpToCents?: number;
  /** The saved sheet took a figure from this offer, and the offer has changed since the save; said under the column. */
  changedSinceSaved?: true;
};

export type OfferNets = {
  columns: OfferNet[];
  /** Withdrawn offers, left out. */
  leftOut: number;
  /**
   * The saved sheet's Seller concessions figure when no column uses it (typed, not known to be an offer's, or from
   * an offer since withdrawn or removed): said once. Undefined when the line is empty or absent, or holds the figure
   * of an offer shown here.
   */
  sheetConcessionsCents?: number;
};

/** The sheet's lines with the Seller concessions line holding this figure (added at the end when the sheet has none). */
function withConcessions(lines: NetSheetLine[], cents: number): NetSheetLine[] {
  const at = concessionsLineAt(lines.map((line) => line.label));
  const line: NetSheetLine = { key: "offer-concessions", label: CONCESSIONS_LABEL, credit: false, amountCents: cents };
  if (at < 0) return [...lines, line];
  return lines.map((entry, index) => (index === at ? { ...line, key: entry.key, label: entry.label } : entry));
}

export function offerNets(sheet: OfferNetsSheet, offers: OfferNow[]): OfferNets {
  const standing = offers.filter((offer) => offer.withdrawnAt === undefined);
  const at = concessionsLineAt(sheet.lines.map((line) => line.label));
  const usedBySheet = [sheet.priceFrom?.offerId, sheet.concessionsFrom?.offerId];
  const columns = standing.map((offer): OfferNet => {
    const concessionsCents = offer.concessionsCents ?? 0;
    const totals = netSheetTotals(offer.priceCents, withConcessions(sheet.lines, concessionsCents));
    // Every line but the concessions one (which is where the sheet has it, else added last).
    const concessionsAt = at >= 0 ? at : sheet.lines.length;
    const others = totals.lines.filter((_, index) => index !== concessionsAt);
    return {
      offerId: offer._id,
      label: offer.label,
      termsAt: offer.updatedAt,
      priceCents: offer.priceCents,
      concessionsCents,
      costsCents: others.reduce((sum, { line, cents }) => (cents !== null && !line.credit ? sum + cents : sum), 0),
      creditsCents: others.reduce((sum, { line, cents }) => (cents !== null && line.credit ? sum + cents : sum), 0),
      blank: totals.blank,
      netCents: totals.netCents ?? 0,
      ...(offer.escalationUpToCents !== undefined ? { escalationUpToCents: offer.escalationUpToCents } : {}),
      ...(sheet.updatedAt !== undefined && offer.updatedAt > sheet.updatedAt && usedBySheet.includes(offer._id) ? { changedSinceSaved: true as const } : {}),
    };
  });
  // The sheet's own figure, at its own price, when no column here is the offer it came from.
  let sheetConcessionsCents: number | undefined;
  if (at >= 0) {
    const held = netSheetTotals(sheet.salePriceCents, [sheet.lines[at]]).lines[0].cents;
    const source = savedConcessionsFrom(sheet);
    // A figure the agent kept after its offer changed is theirs, not the offer's column figure: still shown apart.
    // Nor is the figure in its offer's column once the offer has changed its concessions (S18). $0 is nothing unused.
    const shown =
      sourceHolds(source, concessionsLine(sheet.lines)) &&
      !source.kept &&
      columns.some((column) => column.offerId === source.offerId && column.concessionsCents === held);
    if (held && !shown) sheetConcessionsCents = held;
  }
  return {
    columns,
    leftOut: offers.length - standing.length,
    ...(sheetConcessionsCents !== undefined ? { sheetConcessionsCents } : {}),
  };
}

/** Every sentence of the block and its PDF. */
export const OFFER_NETS = {
  title: "What the seller nets from each offer",
  /** Said once, above the columns and on the PDF. */
  sameCosts:
    "Every column uses the same costs from the saved net sheet, so different closing dates or terms that would change the costs are not reflected here.",
  /** Never says "typed": the figure may be an old sheet's, of unknown source. */
  sheetConcessionsNotUsed: (cents: number) =>
    `Seller concessions here are each offer's own; the ${formatCents(cents)} on this sheet's Seller concessions line is not used.`,
  escalation: (upToCents: number) => `This offer can escalate up to ${formatCents(upToCents)}; this net is at its offer price.`,
  changedSinceSaved: "This offer has changed since the net sheet was saved; this column uses its terms now.",
  leftOut: (count: number) => (count === 1 ? "1 withdrawn offer is left out." : `${count} withdrawn offers are left out.`),
  saveFirst: "Save first: these nets use the saved sheet.",
  asOf: (day: string) => `as it stood on ${day}`,
  /** The rows, in order, the same on the screen and the PDF. */
  rows: ["Offer price", "Seller concessions", "Other costs on the sheet", "Credits on the sheet", "Estimated net to the seller"],
  noConcessions: "None listed",
  blankNotCounted: (count: number) =>
    count === 1
      ? "1 line on the saved sheet has no amount yet and is not counted."
      : `${count} lines on the saved sheet have no amount yet and are not counted.`,
  pdfTitle: "Seller nets by offer",
  pdfFileKind: "offer-nets",
} as const;

/** One column as it is said: the offer, the day its terms are from, the five figures, and a note under it. */
export type OfferNetWords = { offerId: string; label: string; asOf: string; cells: string[]; note: string | null };

/**
 * Everything the block says, in order, for the screen and its PDF alike: the notes said once (the same costs, the
 * sheet's own concessions figure when no column uses it, lines not counted, withdrawn offers left out), then a column
 * per standing offer in the agent's order. `dayOf` writes a day as the screen does.
 */
export function offerNetsWords(nets: OfferNets, dayOf: (time: number) => string): { notes: string[]; columns: OfferNetWords[] } {
  const blank = nets.columns[0]?.blank ?? 0;
  const notes = [
    OFFER_NETS.sameCosts,
    ...(nets.sheetConcessionsCents !== undefined ? [OFFER_NETS.sheetConcessionsNotUsed(nets.sheetConcessionsCents)] : []),
    ...(blank > 0 ? [OFFER_NETS.blankNotCounted(blank)] : []),
    ...(nets.leftOut > 0 ? [OFFER_NETS.leftOut(nets.leftOut)] : []),
  ];
  const columns = nets.columns.map((column) => ({
    offerId: column.offerId,
    label: column.label,
    asOf: OFFER_NETS.asOf(dayOf(column.termsAt)),
    cells: [
      formatCents(column.priceCents),
      column.concessionsCents === 0 ? OFFER_NETS.noConcessions : lineAmount(column.concessionsCents, false),
      lineAmount(column.costsCents, false),
      lineAmount(column.creditsCents, true),
      formatCents(column.netCents),
    ],
    note:
      [
        column.changedSinceSaved ? OFFER_NETS.changedSinceSaved : "",
        column.escalationUpToCents !== undefined ? OFFER_NETS.escalation(column.escalationUpToCents) : "",
      ]
        .filter(Boolean)
        .join(" ") || null,
  }));
  return { notes, columns };
}
