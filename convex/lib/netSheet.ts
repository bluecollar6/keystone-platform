/**
 * The seller net sheet's figures: the sale price less the costs the agent typed, plus any credits. Nothing is
 * looked up or worked out from tax rates or county customs: every figure is the agent's own. Money is whole cents;
 * a percent is hundredths of a percent (6% is 600, 0.70% is 70). One set of rules for the screen, the server, the
 * PDF and the tests, so the three can never disagree by a cent.
 */

export type NetSheetLine = {
  /** Tells lines apart while editing; never shown. */
  key: string;
  label: string;
  /** Adds to what the seller receives (a credit) rather than costing them. */
  credit: boolean;
  /** A line is an amount, or a percent of the sale price, or still blank: never both. */
  amountCents?: number;
  percentHundredths?: number;
  /** Still blank, and printed on the PDF as "not yet known, not included" rather than left off. Only on a blank line. */
  showUnknown?: boolean;
};

export const NET_SHEET_MAX_LINES = 30;
export const NET_SHEET_LABEL_MAX = 60;
/** $100,000,000: past this a figure is a typing slip, not a house. */
export const NET_SHEET_MAX_CENTS = 10_000_000_000;
/** 100.00% */
export const NET_SHEET_MAX_PERCENT = 10_000;

/** Shown on the screen, word for word. */
export const NET_SHEET_NOT_ADVICE = "An estimate from the figures you entered; not a closing statement.";
/** On every printed copy: the seller reads it, and "you" would be them. */
export const NET_SHEET_NOT_ADVICE_PRINT = "An estimate from the figures your agent entered; not a closing statement.";

/** The lines "Start with the usual lines" adds: labels only, never a number. */
export const NET_SHEET_STARTER_LABELS = [
  "Commission",
  "Title insurance",
  "Documentary stamp tax on the deed",
  "Mortgage payoff",
  "Repairs",
  "Seller concessions",
  "Property tax proration",
] as const;

/**
 * Dollars as typed ("412,345.67", "$412,345.67", "412345") to whole cents, or the reason it cannot be read. Commas
 * are taken only as thousands groups: "1,23" or "412,34" is a slip, never $123 or $41,234.
 */
export function parseDollars(text: string): { cents: number } | { error: string } {
  const typed = text.trim().replace(/^\$/, "").trim();
  const error = { error: "Enter an amount in dollars, like 412,345.67." };
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(typed)) return error;
  const plain = typed.replace(/,/g, "");
  const [whole, part = ""] = plain.split(".");
  const cents = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > NET_SHEET_MAX_CENTS) return { error: "Enter an amount of at most $100,000,000." };
  return { cents };
}

/** A percent as typed ("6", "0.70", "6%") to hundredths of a percent, or the reason it cannot be read. */
export function parsePercent(text: string): { hundredths: number } | { error: string } {
  const plain = text.trim().replace(/%$/, "").trim();
  const error = { error: "Enter a percent from 0 to 100, like 6 or 0.70." };
  // Never rounded: 2.875% is refused, not taken as 2.88%.
  if (/^\d+\.\d{3,}$/.test(plain)) return { error: "Enter a percent from 0 to 100 with at most two decimals, like 6 or 0.70." };
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return error;
  const [whole, part = ""] = plain.split(".");
  const hundredths = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return hundredths > NET_SHEET_MAX_PERCENT ? error : { hundredths };
}

/** "$412,345.67", and "-$1,200.00" below zero. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** Cents for a box, the way a person writes them: "412,345.67", "2,450" (cents only when there are some). */
export function centsForBox(cents: number): string {
  const dollars = Math.floor(cents / 100).toLocaleString("en-US");
  return cents % 100 ? `${dollars}.${String(cents % 100).padStart(2, "0")}` : dollars;
}

/** "6", "0.7", "2.25": a percent as the agent would type it. */
export function formatPercent(hundredths: number): string {
  return String(hundredths / 100);
}

/** A line's figure as shown: "-$1,250.50" for a cost, "+$250.50" for a credit, and "$0.00" for nothing either way. */
export function lineAmount(cents: number, credit: boolean): string {
  return cents === 0 ? formatCents(0) : `${credit ? "+" : "-"}${formatCents(cents)}`;
}

/** Said when the net is below zero: true with credits as well as without. */
export function shortfallText(netCents: number, creditsCents: number): string {
  return creditsCents > 0
    ? `The costs entered are ${formatCents(-netCents)} more than the sale price and credits together.`
    : `The costs entered are ${formatCents(-netCents)} more than the sale price.`;
}

/** Two sheets hold the same figures, whatever order each line's fields arrive in. */
export function sameNetSheet(
  a: { salePriceCents: number | null; lines: NetSheetLine[] },
  b: { salePriceCents: number | null; lines: NetSheetLine[] },
): boolean {
  const flat = (line: NetSheetLine) => [
    line.key,
    line.label,
    line.credit,
    line.amountCents ?? null,
    line.percentHundredths ?? null,
    line.showUnknown === true,
  ];
  return (
    a.salePriceCents === b.salePriceCents &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, index) => flat(line).every((value, field) => value === flat(b.lines[index])[field]))
  );
}

/** A percent of the price in whole cents, rounded half up, in whole-number arithmetic only. */
export function percentOf(priceCents: number, hundredths: number): number {
  return Math.floor((priceCents * hundredths + 5_000) / 10_000);
}

export type NetSheetTotals = {
  /** Each line's cents, or null when it is blank (or a percent with no price to take it of). */
  lines: { line: NetSheetLine; cents: number | null }[];
  costsCents: number;
  creditsCents: number;
  /** Null until there is a sale price. */
  netCents: number | null;
  /** Lines left blank, which are not counted. */
  blank: number;
};

export function netSheetTotals(salePriceCents: number | null | undefined, lines: NetSheetLine[]): NetSheetTotals {
  const price = salePriceCents ?? null;
  let costsCents = 0;
  let creditsCents = 0;
  let blank = 0;
  const shown = lines.map((line) => {
    const cents =
      line.amountCents !== undefined
        ? line.amountCents
        : line.percentHundredths !== undefined && price !== null
          ? percentOf(price, line.percentHundredths)
          : null;
    if (cents === null) blank++;
    else if (line.credit) creditsCents += cents;
    else costsCents += cents;
    return { line, cents };
  });
  return { lines: shown, costsCents, creditsCents, netCents: price === null ? null : price - costsCents + creditsCents, blank };
}

/** What is wrong with a sheet sent to be saved, or null. The server refuses anything this refuses. */
export function netSheetProblem(salePriceCents: number | null, lines: NetSheetLine[]): string | null {
  const money = (cents: number) => Number.isSafeInteger(cents) && cents >= 0 && cents <= NET_SHEET_MAX_CENTS;
  if (salePriceCents !== null && (!money(salePriceCents) || salePriceCents === 0)) return "Enter a sale price above $0 and at most $100,000,000.";
  if (lines.length > NET_SHEET_MAX_LINES) return `A net sheet holds up to ${NET_SHEET_MAX_LINES} lines.`;
  const keys = new Set<string>();
  for (const line of lines) {
    if (!line.key || line.key.length > 40 || keys.has(line.key)) return "A line could not be told apart from another. Reload and try again.";
    keys.add(line.key);
    const label = line.label.trim();
    if (!label || label.length > NET_SHEET_LABEL_MAX) return `Give every line a description of at most ${NET_SHEET_LABEL_MAX} characters.`;
    if (line.amountCents !== undefined && line.percentHundredths !== undefined) return "A line is an amount or a percent, not both.";
    if (line.amountCents !== undefined && !money(line.amountCents)) return "Enter amounts of at most $100,000,000.";
    if (
      line.percentHundredths !== undefined &&
      !(Number.isSafeInteger(line.percentHundredths) && line.percentHundredths >= 0 && line.percentHundredths <= NET_SHEET_MAX_PERCENT)
    ) {
      return "Enter percents from 0 to 100.";
    }
  }
  return null;
}

/** The line an offer's seller-paid concessions go into (the starter line of that name). */
export const CONCESSIONS_LABEL = "Seller concessions";

/** Where an offer's concessions go: the first line called "Seller concessions" (capitals and spaces aside), or -1. */
export function concessionsLineAt(labels: string[]): number {
  return labels.findIndex((label) => label.trim().replace(/\s+/g, " ").toLowerCase() === CONCESSIONS_LABEL.toLowerCase());
}

/** The offer a net sheet's price came from, as it said then (sellerNetSheets.priceFrom). */
export type PriceFrom = {
  offerId: string;
  label: string;
  priceCents: number;
  concessionsCents?: number;
  /** The offer's updatedAt when its figures were taken. */
  termsAt: number;
  /**
   * The offer's price and concessions the agent saw when choosing to keep this sheet's figures after the offer
   * changed. While the offer still says exactly these, the sheet is "kept"; a change to its other terms does not
   * matter, and any new change to these two asks again.
   */
  kept?: OfferFigures & { at: number };
};

/** An offer's two figures a net sheet uses. */
export type OfferFigures = { priceCents: number; concessionsCents?: number };
/** What the screen took from an offer, sent with Save: recorded as taken, never re-read from the offer at Save. */
export type TakenFigures = OfferFigures & { termsAt: number };

const sameFigures = (a: OfferFigures, b: OfferFigures) =>
  a.priceCents === b.priceCents && (a.concessionsCents ?? null) === (b.concessionsCents ?? null);

/** An offer as listed, with what the net sheet needs to know about it. */
export type OfferNow = {
  _id: string;
  label: string;
  priceCents: number;
  concessionsCents?: number;
  escalationUpToCents?: number;
  updatedAt: number;
  withdrawnAt?: number;
};

export type PriceFromStatus =
  | { kind: "removed" }
  | { kind: "withdrawn"; offer: OfferNow }
  | { kind: "changed"; offer: OfferNow }
  | { kind: "kept"; offer: OfferNow }
  | { kind: "same"; offer: OfferNow };

/**
 * Where the sheet's offer stands now. Changed: its price or concessions differ from what the sheet took (a change
 * to its other terms does not count), until the agent keeps this sheet's figures. Withdrawn comes before changed:
 * a withdrawn offer locks nothing.
 */
export function priceFromStatus(from: PriceFrom, offers: OfferNow[]): PriceFromStatus {
  const offer = offers.find((each) => each._id === from.offerId);
  if (!offer) return { kind: "removed" };
  if (offer.withdrawnAt !== undefined) return { kind: "withdrawn", offer };
  if (sameFigures(offer, from)) return { kind: "same", offer };
  return from.kept && sameFigures(offer, from.kept) ? { kind: "kept", offer } : { kind: "changed", offer };
}

/** What the sheet's Seller concessions line holds now: none, empty, an amount, or something else (a percent). */
export type ConcessionsLine = { kind: "none" } | { kind: "blank" } | { kind: "amount"; cents: number } | { kind: "other" };

export function concessionsLine(lines: NetSheetLine[]): ConcessionsLine {
  const at = concessionsLineAt(lines.map((line) => line.label));
  if (at < 0) return { kind: "none" };
  const line = lines[at];
  if (line.amountCents !== undefined) return { kind: "amount", cents: line.amountCents };
  return line.percentHundredths !== undefined ? { kind: "other" } : { kind: "blank" };
}

/** Where the Seller concessions line's figure came from: an offer's concessions, as taken (sellerNetSheets.concessionsFrom). */
/** A figure the agent kept from an offer after the offer changed it: theirs, said as "kept by you from {label}". */
export type KeptFrom = { offerId: string; label: string; cents: number };

/** kept: the agent kept this figure after the offer changed its concessions; theirs from then on ("kept by you from"). */
export type ConcessionsFrom = { offerId: string; label: string; cents: number; termsAt: number; kept?: true };
type Was = Pick<ConcessionsFrom, "label" | "cents">;

/**
 * The Seller concessions line's own state, decided again every time from what it holds now:
 * - from: it holds exactly the figure of the offer it was last filled from (that offer, named);
 * - typed: known to be the agent's (changed here, or saved as typed);
 * - unknown: a figure whose source the sheet does not know (a sheet saved before this was kept);
 * - empty, or none (no such line).
 * Every sentence about the line is chosen from this, never from where the price came from.
 */
export type LineState =
  | { kind: "from"; source: ConcessionsFrom }
  | { kind: "typed"; cents: number | null; keptFrom?: KeptFrom }
  | { kind: "unknown"; cents: number | null }
  | { kind: "empty" }
  | { kind: "none" };

/**
 * What the screen remembers about the line: the offer it was last filled from (replaced only by taking another
 * offer, cleared only when the line is emptied for the list price or an offer with none), and the line as it was
 * when its state was last known, so any change made here since makes it the agent's.
 */
export type ConcessionsMemory = {
  source: ConcessionsFrom | null;
  baseline: string;
  known: boolean;
  /** The agent kept this figure after its offer changed it ("kept by you from X"); said while the line still holds it. */
  keptFrom?: KeptFrom;
};

/** The line as a short text that changes whenever anything the agent can change on it changes. */
export function lineSignature(lines: NetSheetLine[]): string {
  const at = concessionsLineAt(lines.map((line) => line.label));
  if (at < 0) return "none";
  const line = lines[at];
  const credit = line.credit ? "c" : "";
  if (line.amountCents !== undefined) return `a${credit}:${line.amountCents}`;
  return line.percentHundredths !== undefined ? `p${credit}:${line.percentHundredths}` : `blank${credit}`;
}

/**
 * Where a saved sheet's concessions figure came from: its record (null, typed or none, which stays typed; or an
 * offer, only while the line still holds exactly that figure: a record beside another figure says nothing of it, S16).
 * A sheet with no such record credits the offer its price came from, while its line holds exactly that offer's figure
 * (what the sheet already said of it); otherwise nothing is known (undefined). The screen, the PDF and the nets all
 * ask this, never the stored record.
 */
export function savedConcessionsFrom(sheet: {
  priceFrom?: PriceFrom | null;
  concessionsFrom?: ConcessionsFrom | null;
  lines: NetSheetLine[];
}): ConcessionsFrom | null | undefined {
  if (sheet.concessionsFrom === null) return null;
  const line = concessionsLine(sheet.lines);
  if (sourceHolds(sheet.concessionsFrom, line)) return sheet.concessionsFrom;
  const from = sheet.priceFrom;
  if (from && from.concessionsCents !== undefined) {
    const inferred = { offerId: from.offerId, label: from.label, cents: from.concessionsCents, termsAt: from.termsAt };
    if (sourceHolds(inferred, line)) return inferred;
  }
  return undefined;
}

/**
 * The record after a save that says nothing of it (a screen from before it was kept, or a direct call): it stays while
 * the saved line still holds its figure, and is cleared (not known, never "typed") when it does not.
 */
export function concessionsFromLeftOut(
  existing: { concessionsFrom?: ConcessionsFrom | null } | null,
  lines: NetSheetLine[],
): ConcessionsFrom | null | undefined {
  const record = existing?.concessionsFrom;
  return record && !sourceHolds(record, concessionsLine(lines)) ? undefined : record;
}

/** What a saved sheet tells the screen about its line. */
export function concessionsMemoryOf(sheet: { priceFrom?: PriceFrom | null; concessionsFrom?: ConcessionsFrom | null; lines: NetSheetLine[] } | null): ConcessionsMemory {
  if (!sheet) return { source: null, baseline: "none", known: true };
  const source = savedConcessionsFrom(sheet);
  // Kept by the agent: theirs (typed), said as kept from that offer while the line holds it, whatever is taken since.
  if (source?.kept) {
    return { source: null, baseline: lineSignature(sheet.lines), known: true, keptFrom: { offerId: source.offerId, label: source.label, cents: source.cents } };
  }
  return { source: source ?? null, baseline: lineSignature(sheet.lines), known: source !== undefined };
}

/** The line's state now. `salePriceCents` works out a percent line's figure. */
export function lineState(memory: ConcessionsMemory, lines: NetSheetLine[], salePriceCents: number | null): LineState {
  const line = concessionsLine(lines);
  if (line.kind === "none") return { kind: "none" };
  if (sourceHolds(memory.source, line)) return { kind: "from", source: memory.source };
  if (line.kind === "blank") return { kind: "empty" };
  const cents = line.kind === "amount" ? line.cents : netSheetTotals(salePriceCents, [lines[concessionsLineAt(lines.map((each) => each.label))]]).lines[0].cents;
  if (lineSignature(lines) === memory.baseline && !memory.known) return { kind: "unknown", cents };
  return memory.keptFrom && cents === memory.keptFrom.cents ? { kind: "typed", cents, keptFrom: memory.keptFrom } : { kind: "typed", cents };
}

/** Whether the line still holds exactly the figure taken from that offer: then, and only then, it is that offer's. */
export function sourceHolds(source: ConcessionsFrom | null | undefined, line: ConcessionsLine): source is ConcessionsFrom {
  return source !== null && source !== undefined && line.kind === "amount" && line.cents === source.cents;
}

/** Where an offer the line's figure came from stands now: changed only when its concessions differ. */
export type ConcessionsStatus = { kind: "removed" } | { kind: "withdrawn"; offer: OfferNow } | { kind: "changed"; offer: OfferNow } | { kind: "same"; offer: OfferNow };

export function concessionsStatus(source: ConcessionsFrom, offers: OfferNow[]): ConcessionsStatus {
  const offer = offers.find((each) => each._id === source.offerId);
  if (!offer) return { kind: "removed" };
  if (offer.withdrawnAt !== undefined) return { kind: "withdrawn", offer };
  return offer.concessionsCents === source.cents ? { kind: "same", offer } : { kind: "changed", offer };
}

/** A line that held an offer's figure, emptied (by the list price, or by an offer with no concessions). */
function emptiedLine(was: Was, capital: boolean): string {
  return `${capital ? "The" : "the"} Seller concessions line, which held ${formatCents(was.cents)} from ${was.label}, is now empty.`;
}

const typedWords = (viewer: boolean) => (viewer ? "was typed on this sheet" : "is as you typed it");
const holdsWords = (cents: number | null) => (cents === null ? "has a figure in it" : `holds ${formatCents(cents)}`);
const checkWords = (viewer: boolean) => (viewer ? "." : ": check it.");

/**
 * Where the sale price came from, with what the Seller concessions line holds, said from the line's own state:
 * the concessions are called this offer's only when the line's source is this offer and it holds that figure.
 * `full`: the sheet has no room for another line. `emptied`: taking this offer emptied another offer's figure.
 * `viewer`: facts only, no instructions.
 */
export function tookLine(
  price: { offerId: string; label: string },
  from: OfferFigures,
  day: string,
  line: LineState,
  full: boolean,
  { emptied = null, viewer = false }: { emptied?: Was | null; viewer?: boolean } = {},
): string {
  const start = `From ${price.label}: sale price ${formatCents(from.priceCents)}`;
  const said = `${start}, as the offer said on ${day}`;
  if (from.concessionsCents !== undefined) {
    const lists = `${said}. The offer lists seller concessions of ${formatCents(from.concessionsCents)}`;
    switch (line.kind) {
      case "from":
        return line.source.offerId === price.offerId && line.source.cents === from.concessionsCents
          ? `${start} and seller concessions ${formatCents(from.concessionsCents)}, as the offer said on ${day}.`
          : `${lists}; the Seller concessions line holds ${formatCents(line.source.cents)} from ${line.source.label}.`;
      case "typed":
        return line.keptFrom
          ? `${said}; the Seller concessions line holds ${formatCents(line.keptFrom.cents)}, kept by you from ${line.keptFrom.label}.`
          : `${said}; the Seller concessions line ${typedWords(viewer)}.`;
      case "unknown":
        return `${lists}; this sheet's Seller concessions line ${holdsWords(line.cents)}${checkWords(viewer)}`;
      case "empty":
        return `${lists}; the Seller concessions line is empty.`;
      case "none":
        return full ? `${lists}: the sheet is full, so that line was not added.` : `${lists}; this sheet has no Seller concessions line.`;
    }
  }
  const none = `${said}. The offer lists no seller concessions`;
  if (emptied) return `${none}: ${emptiedLine(emptied, false)}`;
  switch (line.kind) {
    case "from":
      return `${none}; the Seller concessions line holds ${formatCents(line.source.cents)} from ${line.source.label}.`;
    case "typed":
      return line.keptFrom
        ? `${none}; the Seller concessions line holds ${formatCents(line.keptFrom.cents)}, kept by you from ${line.keptFrom.label}.`
        : `${none}: that line ${typedWords(viewer)}.`;
    case "unknown":
      return `${none}; this sheet's Seller concessions line ${holdsWords(line.cents)}${checkWords(viewer)}`;
    case "empty":
      return `${none}: that line is empty.`;
    case "none":
      return `${none}.`;
  }
}

/**
 * The concessions the line still holds from the offer the sheet used: its figure, when the offer had one and the
 * Seller concessions line holds exactly that amount; otherwise undefined (typed by hand, emptied, or none).
 */
export function concessionsStillFrom(from: OfferFigures, line: ConcessionsLine): number | undefined {
  return from.concessionsCents !== undefined && line.kind === "amount" && line.cents === from.concessionsCents ? from.concessionsCents : undefined;
}

const concessionsWords = (cents: number | undefined) => (cents !== undefined ? `seller concessions ${formatCents(cents)}` : "no seller concessions");

/** Kept after a change: names the price, the concessions or both, whichever the offer changed. */
function keptLine(label: string, from: PriceFrom, day: string, now: OfferFigures): string {
  const priceMoved = now.priceCents !== from.priceCents;
  const concessionsMoved = (now.concessionsCents ?? null) !== (from.concessionsCents ?? null);
  const ours = [priceMoved ? `sale price ${formatCents(from.priceCents)}` : "", concessionsMoved ? concessionsWords(from.concessionsCents) : ""];
  const theirs = [priceMoved ? formatCents(now.priceCents) : "", concessionsMoved ? concessionsWords(now.concessionsCents) : ""];
  const join = (parts: string[]) => parts.filter(Boolean).join(" and ");
  return `This sheet keeps the figures from ${label} as of ${day}: ${join(ours)}. The offer now says ${join(theirs)}.`;
}

/**
 * An offer's name inside a sentence. A label may be "Offer 2" or the buyers ("The Garcias"), and "The Garcias is
 * withdrawn" reads wrong: a name that is not already "Offer ..." is said as "the offer from The Garcias".
 */
export const offerNamed = (label: string) => (/^offer\b/i.test(label.trim()) ? label : `the offer from ${label}`);
/** The same at the start of a sentence. */
export const sentenceStart = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/**
 * What became of the offer after its figures were taken, on the PDF. "Changed" quotes no new figures: the offer can
 * change again after the PDF is made, and "has changed since then" stays true.
 */
export type OfferSince = "withdrawn" | "removed" | "changed";
const sinceWords = (since?: OfferSince) =>
  since === "changed" ? " The offer has changed since then." : since ? ` The offer has since been ${since}.` : "";

/** The words for a net sheet taken from an offer, in one place (the screen and the tests read them from here). */
export const NET_SHEET_FROM_OFFER = {
  choose: "Use an offer's figures",
  option: (label: string, priceCents: number) => `${label}, ${formatCents(priceCents)}`,
  use: "Use this offer's figures",
  help: "Fills in the sale price, and the Seller concessions line when the offer has concessions. Nothing is saved until you save the net sheet.",
  withdrawnLeftOut: "Withdrawn offers are not listed.",
  took: tookLine,
  // An offer's label may be "Offer 2" or a buyer's name ("The Garcias"): it is named only after "From" or in
  // brackets, and every other sentence says "the offer", so each reads right for either.
  /** Always shown right under the From line, so "the offer" is the one just named. */
  escalation: (upToCents: number) =>
    `The offer can escalate up to ${formatCents(upToCents)}. This sheet uses its offer price: type the price it reaches if it escalates.`,
  changed: (label: string, priceCents: number, concessionsCents: number | undefined) =>
    `From ${label}, changed after this sheet took its figures: the offer now says ${formatCents(priceCents)} and ${concessionsWords(concessionsCents)}.`,
  takeNew: (label: string) => `Use the new figures from ${label}`,
  keep: "Keep this sheet's figures",
  lock: (label: string) => `Choose first: the figures from ${label} changed since this sheet used them.`,
  lockViewer: (label: string) => `The figures from ${label} changed since this sheet used them. An agent or owner needs to choose which figures it uses.`,
  kept: keptLine,
  // Gone offers: the concessions are named whenever the line still holds that offer's figure
  // (concessionsStillFrom), so a seller is never handed a sheet still charging a gone buyer's concessions unsaid.
  withdrawn: (label: string, priceCents: number, concessionsCents?: number, viewer = false) => {
    const uses = `From ${label}, now withdrawn: this sheet still uses its price, ${formatCents(priceCents)}`;
    if (viewer) return concessionsCents !== undefined ? `${uses}, and its seller concessions, ${formatCents(concessionsCents)}.` : `${uses}.`;
    return concessionsCents !== undefined
      ? `${uses}, and its seller concessions, ${formatCents(concessionsCents)}. Use the list price, or type another, and check the Seller concessions line.`
      : `${uses}. Use the list price, or type another.`;
  },
  removed: (label: string, concessionsCents?: number, viewer = false) => {
    if (viewer) {
      return concessionsCents !== undefined
        ? `The offer this sheet used (${label}) was removed. The sale price and the seller concessions of ${formatCents(concessionsCents)} stay as saved.`
        : `The offer this sheet used (${label}) was removed. The sale price stays as saved.`;
    }
    return concessionsCents !== undefined
      ? `The offer you used (${label}) was removed. The sale price and the seller concessions of ${formatCents(concessionsCents)} stay as saved: check both.`
      : `The offer you used (${label}) was removed. The sale price stays as saved.`;
  },
  /** Figures taken and not saved yet, from an offer deleted since. */
  removedBeforeSave: (label: string, concessionsCents?: number) =>
    concessionsCents !== undefined
      ? `The offer you used (${label}) was removed. Choose another offer, or type the price, and check the Seller concessions line: it still holds that offer's ${formatCents(concessionsCents)}.`
      : `The offer you used (${label}) was removed. Choose another offer, or type the price.`,
  /** The offer changed between using its figures and Save (or is not on this property). */
  takeRefused: "That offer changed while you were choosing. Use its figures again.",
  /** Under the Seller concessions row, while it holds an offer's figure. */
  concessionsFrom: (label: string, cents: number) => `From ${label}: ${formatCents(cents)}`,
  /** "Use the list price" emptied a line that held an offer's figure. */
  listPriceEmptied: (was: Was) => emptiedLine(was, true),
  /** The list price used while the line holds a figure whose source is not known: left as it is, and said. */
  listPriceCheck: (cents: number | null, viewer = false) => `This sheet's Seller concessions line ${holdsWords(cents)}${checkWords(viewer)}`,
  // The line still holds a gone offer's figure while the price is not that offer's (list price or typed): said of
  // the concessions only, never of the price.
  concessionsWithdrawn: (label: string, cents: number, viewer = false) =>
    `The Seller concessions line holds ${formatCents(cents)} from ${label}, now withdrawn${checkWords(viewer)}`,
  concessionsRemoved: (label: string, cents: number, viewer = false) =>
    `The Seller concessions line holds ${formatCents(cents)} from ${label}, an offer since removed${checkWords(viewer)}`,
  // The offer the line's figure came from changed its concessions (and the price's own "changed" does not cover it).
  concessionsChanged: (label: string, nowCents: number | undefined, sheetCents: number) =>
    `The seller concessions from ${label} changed after this sheet took them: the offer now lists ${nowCents !== undefined ? formatCents(nowCents) : "none"}; this sheet has ${formatCents(sheetCents)}.`,
  takeNewConcessions: (label: string) => `Use the seller concessions from ${label} as they are now`,
  keepConcessions: (cents: number) => `Keep ${formatCents(cents)} on this sheet`,
  concessionsLock: (label: string) => `Choose first: the seller concessions from ${label} changed since this sheet used them.`,
  concessionsLockViewer: (label: string) =>
    `The seller concessions from ${label} changed since this sheet used them. An agent or owner needs to choose which figure it uses.`,
  /** Under Download while the offers the saved sheet names have not been read yet. */
  checkingOffers: "Checking the offers this sheet's figures came from\u2026",
  /** Under a second line called Seller concessions. */
  secondConcessionsLine: "Only the first Seller concessions line is filled in from an offer; this one is left as you typed it.",
  secondConcessionsLineViewer: "Only the first Seller concessions line is filled in from an offer; this one was typed on this sheet.",
  /** Under the Seller concessions row, after the agent kept a figure its offer has since changed. */
  keptFromRow: (label: string, cents: number) => `Kept by you from ${label}: ${formatCents(cents)}`,
  /** Beside "check it": the agent confirms a figure whose source is not known, without retyping it. */
  figureIsRight: "This figure is right",
  /** Keeping figures after the offer changed again meanwhile. */
  keepRefused: "That offer changed again while you were choosing. Choose again which figures this sheet uses.",
  offerGone: "That offer is no longer on this property. Choose an offer again, or type the price.",
  /** Under a greyed Save, while figures used here and not saved changed on their offer since. */
  chooseBeforeSave: (label: string) => `Choose above first: ${offerNamed(label)} changed after you used its figures here.`,
  /** The same, when the offer was also withdrawn meanwhile: nothing above to choose, so the way out is said. */
  withdrawnBeforeSave: (label: string) => `${sentenceStart(offerNamed(label))} changed and was withdrawn after you used its figures here. Use the list price, or type another.`,
  concessionsWithdrawnBeforeSave: (label: string) =>
    `${sentenceStart(offerNamed(label))} changed and was withdrawn after you used its seller concessions here. Type the Seller concessions figure yourself, or empty that line.`,
  // The PDF says which offer, in its details: true in every state. Never the escalation.
  pdfPrice: (label: string, day: string, withConcessions: boolean, since?: OfferSince) =>
    `Sale price${withConcessions ? " and seller concessions" : ""} from ${label}, as the offer stood on ${day}.${sinceWords(since)}`,
  pdfConcessions: (label: string, day: string, since?: OfferSince) =>
    `Seller concessions from ${label}, as the offer stood on ${day}.${sinceWords(since)}`,
  // Right under the PDF's title: what this copy is for. The seller reads it, so a typed price is never "you typed".
  pdfForOffer: (label: string) => `For ${offerNamed(label)}`,
  /** A second line under it, when the concessions are from an offer the price is not from. */
  pdfAlsoConcessions: (label: string) => `With seller concessions from ${label}`,
  pdfForAsking: "At the asking price",
  pdfForPrice: (cents: number) => `At a sale price of ${formatCents(cents)}`,
  /** On the screen and the PDF, while the price is the list price and no offer's. */
  askingPrice: (cents: number) => `Sale price is the asking price, ${formatCents(cents)}.`,
  /** The picker shows an offer the sheet is not using. */
  notUsedYet: "Not used yet: press Use this offer's figures.",
  /** The picker shows the sheet's own offer, whose figures changed after the agent kept the sheet's. */
  keepsEarlier: "This sheet keeps earlier figures from this offer.",
  chooseOne: "Choose an offer",
  chooseOneFirst: "Choose an offer first.",
  /** The line is empty because the offer lists none: not a figure the agent forgot. */
  noneListed: "The offer lists no seller concessions.",
  noneListedShort: "none listed",
  noneListedPdf: "The Seller concessions line is left off the PDF: the offer lists none.",
  // Under Save: what is not saved yet, when no figure changed.
  unsavedFigures: "These figures are not saved yet.",
  unsavedKeep: "Your choice to keep these figures is not saved yet.",
  unsavedCheck: "Your check of the Seller concessions figure is not saved yet.",
  unsavedSource: "Where these figures came from is not saved yet.",
  /** Under a greyed Save while a gone offer's line shows. */
  nothingToSave: "Nothing to save yet: change a figure, then save.",
} as const;

/** An offer as the server reads it when saving a sheet (null: not on this property). */
export type OfferRecord = { _id: string; label: string; priceCents: number; concessionsCents?: number; updatedAt: number } | null;

/**
 * What a save records about where the price came from (the server's rule, in one place).
 * - take: the offer's own figures, only when it has not changed since the screen took them (else refused, so the
 *   screen asks again), and only while the sale price is the offer's. The offer must be on this property.
 * - keep: the existing record, with the offer's figures as kept, only when the offer has not changed since the
 *   agent chose (else refused).
 * - neither: the existing record again while the price is still the one taken, its name as the offer's now while it
 *   exists; a deleted offer never blocks the save.
 * Any other price was typed by hand, and nothing is recorded.
 */
export function recordPriceFrom(
  chosen: { offerId: string; take?: { termsAt: number }; keep?: { termsAt: number } },
  salePriceCents: number | null,
  existing: { priceFrom?: PriceFrom | null } | null,
  offer: OfferRecord,
  now: number,
): PriceFrom | undefined {
  const before = existing?.priceFrom?.offerId === chosen.offerId ? existing.priceFrom : undefined;
  if (chosen.take && chosen.keep) throw new Error(NET_SHEET_FROM_OFFER.takeRefused);
  if (!chosen.take && !chosen.keep) return before && salePriceCents === before.priceCents ? { ...before, label: offer?.label ?? before.label } : undefined;
  if (!offer) throw new Error(NET_SHEET_FROM_OFFER.offerGone);
  const figures = { priceCents: offer.priceCents, ...(offer.concessionsCents !== undefined ? { concessionsCents: offer.concessionsCents } : {}) };
  if (chosen.take) {
    if (chosen.take.termsAt !== offer.updatedAt) throw new Error(NET_SHEET_FROM_OFFER.takeRefused);
    return salePriceCents === offer.priceCents ? { offerId: offer._id, label: offer.label, ...figures, termsAt: offer.updatedAt } : undefined;
  }
  if (chosen.keep?.termsAt !== offer.updatedAt) throw new Error(NET_SHEET_FROM_OFFER.keepRefused);
  if (!before || salePriceCents !== before.priceCents) return undefined;
  return { ...before, label: offer.label, kept: { ...figures, at: now } };
}

/**
 * What a save records about where the Seller concessions figure came from (the server's rule, in one place): only
 * while the saved line holds exactly that amount, else null; "unknown" unsets it. A take records the offer's own
 * figure, and only when the offer has not changed since the screen took it; a take of an offer no longer on this
 * property records null, so a removed offer never blocks a save. Keeping the saved source names it as it is now;
 * `keep` marks it kept by the agent after its offer changed (a kept one stays kept until something is taken).
 */
export function recordConcessionsFrom(
  chosen: { offerId: string; take?: { termsAt: number }; keep?: true } | null | "unknown",
  lines: NetSheetLine[],
  existing: { priceFrom?: PriceFrom | null; concessionsFrom?: ConcessionsFrom | null; lines: NetSheetLine[] } | null,
  offer: OfferRecord,
): ConcessionsFrom | null | undefined {
  if (chosen === "unknown") return undefined;
  if (!chosen) return null;
  const line = concessionsLine(lines);
  if (chosen.take && chosen.keep) throw new Error(NET_SHEET_FROM_OFFER.takeRefused);
  if (!chosen.take) {
    // The saved source again, or kept by the agent after its offer changed (S13): only while the saved record names
    // that offer and the line holds exactly its figure; otherwise the figure is the agent's (null).
    const saved = existing ? savedConcessionsFrom(existing) : undefined;
    if (!saved || saved.offerId !== chosen.offerId || !sourceHolds(saved, line)) return null;
    const { kept, ...record } = saved;
    return { ...record, label: offer?.label ?? saved.label, ...(chosen.keep || kept ? { kept: true as const } : {}) };
  }
  if (!offer) return null;
  if (chosen.take.termsAt !== offer.updatedAt) throw new Error(NET_SHEET_FROM_OFFER.takeRefused);
  if (offer.concessionsCents === undefined) return null;
  const taken = { offerId: offer._id, label: offer.label, cents: offer.concessionsCents, termsAt: offer.updatedAt };
  return sourceHolds(taken, line) ? taken : null;
}
