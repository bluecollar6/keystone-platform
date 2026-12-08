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
