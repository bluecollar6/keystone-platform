/**
 * Offers on a property, laid side by side for the seller. Every term is what the agent typed: nothing is ranked,
 * sorted by price, worked out from another term, or turned into a date or deadline. Money is whole cents; a percent
 * is hundredths of a percent. One set of rules for the server, the screen, the PDF and the tests.
 */
import { NET_SHEET_MAX_CENTS, NET_SHEET_MAX_PERCENT, formatCents, formatPercent, offerNamed, sentenceStart } from "./netSheet";

export const OFFERS_MAX = 12;
export const OFFER_LIMITS = {
  label: 60,
  financingOther: 40,
  otherContingencies: 200,
  contingencyNotes: 500,
  escalationNotes: 200,
  notes: 1000,
} as const;

export const FINANCING = ["cash", "conventional", "fha", "va", "usda", "other"] as const;
export type Financing = (typeof FINANCING)[number];
export const FINANCING_LABELS: Record<Financing, string> = {
  cash: "Cash",
  conventional: "Conventional",
  fha: "FHA",
  va: "VA",
  usda: "USDA",
  other: "Other",
};

export const CONTINGENCIES = ["inspection", "financing", "appraisal", "saleOfBuyersHome"] as const;
export type Contingency = (typeof CONTINGENCIES)[number];
export const CONTINGENCY_LABELS: Record<Contingency, string> = {
  inspection: "Inspection",
  financing: "Financing",
  appraisal: "Appraisal",
  saleOfBuyersHome: "Sale of the buyer's home",
};

export type OfferTerms = {
  label: string;
  priceCents: number;
  financing?: Financing;
  financingOther?: string;
  /** A down payment is an amount or a percent of the price, as the offer states it: never both. */
  downPaymentCents?: number;
  downPaymentPercentHundredths?: number;
  earnestMoneyCents?: number;
  /** "2027-03-05", as the agent picked it. Shown as a date; never calculated from anything. */
  closingDate?: string;
  contingencies: Record<Contingency, boolean>;
  /** The offer states it has no contingencies: a fact, printed "None". Never together with a contingency. */
  noContingencies?: boolean;
  otherContingencies?: string;
  /** Periods and conditions as the agent typed them ("Inspection 10 days"): never turned into dates. */
  contingencyNotes?: string;
  /** The seller concessions the buyer asks for (the net sheet's name for them). */
  concessionsCents?: number;
  escalationUpToCents?: number;
  escalationByCents?: number;
  escalationNotes?: string;
  notes?: string;
};

export const NO_CONTINGENCIES: Record<Contingency, boolean> = {
  inspection: false,
  financing: false,
  appraisal: false,
  saleOfBuyersHome: false,
};

/** Printed on the screen, word for word. */
export const OFFERS_NOT_ADVICE =
  "The terms you entered, side by side. This sheet does not rank the offers or recommend one; each offer has its full terms.";
/** For a member who may only view: they did not enter the terms. */
export const OFFERS_NOT_ADVICE_VIEWER =
  "The terms entered, side by side. This sheet does not rank the offers or recommend one; each offer has its full terms.";
/** On every printed page: the seller reads it, and "you" would be them. */
export const OFFERS_NOT_ADVICE_PRINT =
  "The terms your agent entered, side by side. This sheet does not rank the offers or recommend one; each offer has its full terms.";

/** Offers and the seller net sheet: the way from one to the other, and what removing an offer leaves there. */
export const OFFERS_AND_NET_SHEET = {
  /** Under the offers; "Seller net sheet" is the link. */
  before: "To see what the seller nets from an offer, open the ",
  link: "Seller net sheet",
  after: " and choose the offer there.",
  /** In the Remove dialog, when the net sheet's price or concessions came from this offer. */
  usedBySheet: "The seller net sheet uses this offer's figures; they stay on the sheet until you change them.",
} as const;

/** Whether an offer was withdrawn, and whether it is still to go on the seller's page. Not terms. */
export type OfferStanding = { withdrawnAt?: number; onSellerPage?: boolean; backIn?: { withdrawnAt: number; backAt: number; onSellerPage?: boolean } };

/** "Mark withdrawn" or "Mark not withdrawn" taken back within this time was a slip: the offer is as it was before it. */
export const WITHDRAWN_BY_MISTAKE_MS = 10 * 60 * 1000;

/** The words for a withdrawn offer, in one place (the screen and the tests read them from here). */
export const OFFER_WITHDRAWN = {
  mark: "Mark withdrawn",
  unmark: "Mark not withdrawn",
  markFor: (label: string) => `Mark ${label} withdrawn`,
  unmarkFor: (label: string) => `Mark ${label} not withdrawn`,
  on: (date: string) => `Withdrawn on ${date}. No longer a live offer.`,
  marked: (label: string) => `${sentenceStart(offerNamed(label))} is marked withdrawn.`,
  unmarked: (label: string) => `${sentenceStart(offerNamed(label))} is no longer withdrawn.`,
  tick: "Show on the seller's page",
  tickFor: (label: string) => `Show ${label} on the seller's page`,
  editing: "This offer is marked withdrawn.",
  removeInstead: "To keep it on file, mark it withdrawn instead.",
  leftOut: (count: number) =>
    count === 1
      ? "The PDF leaves out 1 withdrawn offer. To include it, tick Show on the seller's page under it."
      : `The PDF leaves out ${count} withdrawn offers. To include one, tick Show on the seller's page under it.`,
  allOut: "Every offer is withdrawn. Tick Show on the seller's page under one to print it.",
  /** For a member who may only view: they cannot tick one on. */
  leftOutViewer: (count: number) => `The PDF leaves out ${count === 1 ? "1 withdrawn offer" : `${count} withdrawn offers`}.`,
  allOutViewer: "Every offer is withdrawn, so there is nothing to print.",
  /** Its name on the seller's page: the date in words, so its price is never read as still on offer. */
  printed: (label: string, date: string) => `${label} (withdrawn ${date})`,
  /** On the agent's screen only, once an offer is put back in; never on the seller's page. */
  backIn: (withdrawnOn: string, backOn: string) =>
    `${withdrawnOn === backOn ? `Was withdrawn and put back in on ${backOn}.` : `Was withdrawn on ${withdrawnOn}; back in on ${backOn}.`} Only you and your team see this.`,
  /** Under the tick, once ticked: exactly what the seller will read. */
  headed: (printed: string) => `The PDF heads it "${printed}".`,
  headedViewer: (printed: string) => `On the seller's page, headed "${printed}".`,
  /** At the cap, removing is the way to make room: a withdrawn offer still counts. */
  stillCounts: (max: number) => `A withdrawn offer still counts toward the ${max}.`,
} as const;

/**
 * The offers on the seller's page, in the agent's order: every one not withdrawn, and a withdrawn one only when
 * ticked back on, headed "(withdrawn December 8, 2026)" so the seller is never shown it as still standing. `dayOf`
 * writes a date in words on the reader's own calendar. Nothing else changes.
 */
export function offersForSellerPage<T extends OfferTerms & OfferStanding>(
  offers: T[],
  dayOf: (time: number) => string,
): { offers: T[]; leftOut: number } {
  const shown = offers
    .filter((offer) => !offer.withdrawnAt || offer.onSellerPage)
    .map((offer) => (offer.withdrawnAt ? { ...offer, label: OFFER_WITHDRAWN.printed(offer.label, dayOf(offer.withdrawnAt)) } : offer));
  return { offers: shown, leftOut: offers.length - shown.length };
}

/** A real calendar date written "YYYY-MM-DD", between 2000 and 2100. */
export function isRealDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 2000 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** "March 5, 2027": the date as picked, read in no time zone (so it never slips a day). */
export function formatOfferDate(text: string): string {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

const OPTIONAL_TEXT = ["financingOther", "otherContingencies", "contingencyNotes", "escalationNotes", "notes"] as const;
const OPTIONAL_MONEY = ["earnestMoneyCents", "concessionsCents", "escalationUpToCents", "escalationByCents"] as const;

/**
 * The terms as they are kept: text trimmed, empty text and an "Other" description without "Other" dropped. The
 * server keeps exactly this; the screen compares with it.
 */
export function cleanOffer(terms: OfferTerms): OfferTerms {
  const clean: OfferTerms = {
    label: terms.label.trim(),
    priceCents: terms.priceCents,
    contingencies: { ...NO_CONTINGENCIES, ...terms.contingencies },
  };
  if (terms.financing) clean.financing = terms.financing;
  if (terms.noContingencies === true) clean.noContingencies = true;
  for (const field of OPTIONAL_TEXT) {
    const value = terms[field]?.trim();
    if (value && (field !== "financingOther" || terms.financing === "other")) clean[field] = value;
  }
  for (const field of [...OPTIONAL_MONEY, "downPaymentCents", "downPaymentPercentHundredths"] as const) {
    if (terms[field] !== undefined) clean[field] = terms[field];
  }
  if (terms.closingDate) clean.closingDate = terms.closingDate;
  return clean;
}

/** What is wrong with an offer sent to be saved, or null. The server refuses anything this refuses. */
export function offerProblem(terms: OfferTerms): string | null {
  const money = (cents: number) => Number.isSafeInteger(cents) && cents >= 0 && cents <= NET_SHEET_MAX_CENTS;
  if (!terms.label || terms.label.length > OFFER_LIMITS.label) return `Give the offer a name of at most ${OFFER_LIMITS.label} characters.`;
  if (!money(terms.priceCents) || terms.priceCents === 0) return "Enter the offer price, above $0 and at most $100,000,000.";
  if (terms.financing !== undefined && !FINANCING.includes(terms.financing)) return "Choose how the buyer is paying.";
  for (const field of OPTIONAL_TEXT) {
    const value = terms[field];
    if (value !== undefined && value.length > OFFER_LIMITS[field]) return `Keep that to at most ${OFFER_LIMITS[field]} characters.`;
  }
  for (const field of [...OPTIONAL_MONEY, "downPaymentCents"] as const) {
    const value = terms[field];
    if (value !== undefined && !money(value)) return "Enter amounts of at most $100,000,000.";
  }
  if (terms.downPaymentCents !== undefined && terms.downPaymentPercentHundredths !== undefined) {
    return "A down payment is an amount or a percent, not both.";
  }
  const percent = terms.downPaymentPercentHundredths;
  if (percent !== undefined && !(Number.isSafeInteger(percent) && percent >= 0 && percent <= NET_SHEET_MAX_PERCENT)) {
    return "Enter percents from 0 to 100.";
  }
  if (terms.closingDate !== undefined && !isRealDate(terms.closingDate)) return "Pick a real closing date.";
  if (CONTINGENCIES.some((name) => typeof terms.contingencies?.[name] !== "boolean")) return "Tick each contingency or leave it.";
  if (terms.noContingencies === true && (CONTINGENCIES.some((name) => terms.contingencies[name]) || terms.otherContingencies?.trim())) {
    return "An offer with no contingencies cannot also have one: untick one or the other.";
  }
  return null;
}

/** Two offers hold the same terms, field by field (never as text: the backend may return fields in another order). */
export function sameOffer(a: OfferTerms, b: OfferTerms): boolean {
  const flat = (terms: OfferTerms) => [
    terms.label,
    terms.priceCents,
    terms.financing ?? null,
    terms.financingOther ?? null,
    terms.downPaymentCents ?? null,
    terms.downPaymentPercentHundredths ?? null,
    terms.earnestMoneyCents ?? null,
    terms.closingDate ?? null,
    ...CONTINGENCIES.map((name) => terms.contingencies?.[name] === true),
    terms.noContingencies === true,
    terms.otherContingencies ?? null,
    terms.contingencyNotes ?? null,
    terms.concessionsCents ?? null,
    terms.escalationUpToCents ?? null,
    terms.escalationByCents ?? null,
    terms.escalationNotes ?? null,
    terms.notes ?? null,
  ];
  const [left, right] = [flat(a), flat(b)];
  return left.every((value, index) => value === right[index]);
}

export const NOT_ENTERED = "not entered";

/**
 * The rows of the side-by-side sheet: every term in the same order for every offer, as entered. Used by the screen
 * and the PDF alike, so the two always say the same.
 */
export const OFFER_ROW_HEADINGS = [
  "Price",
  "Financing",
  "Down payment",
  "Earnest money deposit",
  "Closing date",
  "Contingencies",
  "Contingency periods and notes",
  "Seller concessions",
  "Escalation",
  "Notes",
] as const;

export type OfferRow = {
  heading: (typeof OFFER_ROW_HEADINGS)[number];
  /** As the screen shows it: "not entered" where nothing was entered. */
  value: string;
  /** Whether the agent entered anything for this term. */
  entered: boolean;
};

export function offerRows(terms: OfferTerms): OfferRow[] {
  const money = (cents: number | undefined) => (cents === undefined ? NOT_ENTERED : formatCents(cents));
  const financing = !terms.financing
    ? NOT_ENTERED
    : terms.financing === "other" && terms.financingOther
      ? `Other: ${terms.financingOther}`
      : FINANCING_LABELS[terms.financing];
  const down =
    terms.downPaymentCents !== undefined
      ? formatCents(terms.downPaymentCents)
      : terms.downPaymentPercentHundredths !== undefined
        ? `${formatPercent(terms.downPaymentPercentHundredths)}% of the price`
        : terms.financing === "cash"
          ? // The agent's own entry says cash: a fact, nothing worked out.
            "Cash offer"
          : NOT_ENTERED;
  const ticked = CONTINGENCIES.filter((name) => terms.contingencies?.[name]).map((name) => CONTINGENCY_LABELS[name]);
  if (terms.otherContingencies) ticked.push(terms.otherContingencies);
  const escalation = [
    terms.escalationUpToCents !== undefined ? `Up to ${formatCents(terms.escalationUpToCents)}` : "",
    terms.escalationByCents !== undefined ? `in steps of ${formatCents(terms.escalationByCents)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const joined = [escalation, terms.escalationNotes ?? ""].filter(Boolean).join(". ");
  // "In steps of $1,000.00" when there is no upper amount: a sentence starts with a capital.
  const escalationText = joined && joined[0].toUpperCase() + joined.slice(1);
  // Whether anything was entered, from the terms themselves (never from the words shown: a note may read "not entered").
  const entered: Record<(typeof OFFER_ROW_HEADINGS)[number], boolean> = {
    Price: true,
    Financing: Boolean(terms.financing),
    "Down payment":
      terms.downPaymentCents !== undefined || terms.downPaymentPercentHundredths !== undefined || terms.financing === "cash",
    "Earnest money deposit": terms.earnestMoneyCents !== undefined,
    "Closing date": Boolean(terms.closingDate),
    Contingencies: terms.noContingencies === true || ticked.length > 0,
    "Contingency periods and notes": Boolean(terms.contingencyNotes),
    "Seller concessions": terms.concessionsCents !== undefined,
    Escalation: Boolean(escalationText),
    Notes: Boolean(terms.notes),
  };
  const values: Record<(typeof OFFER_ROW_HEADINGS)[number], string> = {
    Price: money(terms.priceCents),
    Financing: financing,
    "Down payment": down,
    "Earnest money deposit": money(terms.earnestMoneyCents),
    "Closing date": terms.closingDate ? formatOfferDate(terms.closingDate) : NOT_ENTERED,
    Contingencies: terms.noContingencies ? "None" : ticked.length ? ticked.join(", ") : NOT_ENTERED,
    "Contingency periods and notes": terms.contingencyNotes ?? NOT_ENTERED,
    "Seller concessions": money(terms.concessionsCents),
    Escalation: escalationText || NOT_ENTERED,
    Notes: terms.notes ?? NOT_ENTERED,
  };
  return OFFER_ROW_HEADINGS.map((heading) => ({ heading, value: values[heading], entered: entered[heading] }));
}

/** The terms no offer has an entry for: left off the seller's PDF (the screen keeps them). */
export function rowsLeftOff(offers: OfferTerms[]): (typeof OFFER_ROW_HEADINGS)[number][] {
  const columns = offers.map((offer) => offerRows(offer));
  return OFFER_ROW_HEADINGS.filter((_, row) => columns.every((column) => !column[row].entered));
}
