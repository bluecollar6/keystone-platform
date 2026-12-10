import {
  CONCESSIONS_LABEL,
  concessionsLineAt,
  formatCents,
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
    };
  });
  // The sheet's own figure, at its own price, when no column here is the offer it came from.
  let sheetConcessionsCents: number | undefined;
  if (at >= 0) {
    const held = netSheetTotals(sheet.salePriceCents, [sheet.lines[at]]).lines[0].cents;
    const source = savedConcessionsFrom(sheet);
    // A figure the agent kept after its offer changed is theirs, not the offer's column figure: still shown apart.
    const shown =
      sourceHolds(source, concessionsLine(sheet.lines)) && !source.kept && columns.some((column) => column.offerId === source.offerId);
    if (held !== null && !shown) sheetConcessionsCents = held;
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
  leftOut: (count: number) => (count === 1 ? "1 withdrawn offer is left out." : `${count} withdrawn offers are left out.`),
  saveFirst: "Save first: these nets use the saved sheet.",
  asOf: (day: string) => `as it stood on ${day}`,
} as const;
