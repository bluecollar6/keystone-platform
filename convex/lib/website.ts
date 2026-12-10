import type { PropertyStage } from "./propertyStages";

// The agent's one-page website: what it may hold and how much of it. Pure, so the browser uses the same words.

/** Homes on the page at once. */
export const HOMES_MAX = 12;
/** Photos shown for each home, the first ones in the agent's own order. */
export const HOME_PHOTOS_MAX = 12;
export const BIO_MAX = 1200;
export const QUOTES_MAX = 10;
export const QUOTE_NAME_MAX = 80;
export const QUOTE_TEXT_MAX = 600;

/** The stages a home can be on the page in, and what visitors read there. */
export const WEBSITE_STAGES = { live: "For sale", under_contract: "Under contract" } as const;
export type WebsiteStage = keyof typeof WEBSITE_STAGES;

/** Whether a home can be on the page now. Every other stage, and an archived home, is off it by itself. */
export function canBeOnWebsite<H extends { stage: PropertyStage; archivedAt?: number }>(home: H): home is H & { stage: WebsiteStage } {
  return !home.archivedAt && home.stage in WEBSITE_STAGES;
}

/**
 * What a home loses when it stops being one that can be on the page: its place there, and the tick for its photos. So
 * one that comes back (a sale that fell through) is on the page only once somebody chooses it again. Goes into the
 * patch that moves the home; `next` is the home as it will be.
 */
export const leavesWebsite = (next: { stage: PropertyStage; archivedAt?: number }) =>
  canBeOnWebsite(next) ? {} : { onWebsiteAt: undefined, websitePhotosOk: undefined };

export type Quote = { name: string; text: string };

/** The page as a visitor gets it. Every field is named here: nothing else about the workspace is ever on it. */
export type WebsitePage = {
  agent: {
    name: string | null;
    title: string | null;
    phone: string | null;
    email: string | null;
    license: string | null;
    /** As typed in Personalize; null when it was not, or when it is only the workspace's name. */
    brokerage: string | null;
    photoUrl: string | null;
    logoUrl: string | null;
    accentColor: string;
  };
  bio: string | null;
  quotes: Quote[];
  homes: WebsiteHome[];
};

export type WebsiteHome = {
  address: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  standing: string;
  /** Null when there is none, or when the agent keeps prices off what they make (Personalize). */
  price: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  headline: string | null;
  description: string | null;
  photoUrls: string[];
};

/** What is wrong with the words about the agent, or null. */
export function bioProblem(bio: string): string | null {
  const length = bio.trim().length;
  return length > BIO_MAX ? `Keep the words about you to ${BIO_MAX.toLocaleString("en-US")} characters. You have ${length.toLocaleString("en-US")}.` : null;
}

/** The quotes as they are kept: trimmed, with the empty ones gone. */
export const cleanQuotes = (quotes: Quote[]): Quote[] =>
  quotes.map(({ name, text }) => ({ name: name.trim(), text: text.trim() })).filter((quote) => quote.name || quote.text);

/** What is wrong with the quotes as they are kept (cleanQuotes), or null. */
export const quotesProblem = (quotes: Quote[]): string | null =>
  quotes.length > QUOTES_MAX ? `Keep it to ${QUOTES_MAX} quotes.` : (quotes.map(quoteProblem).find(Boolean) ?? null);

/** At most `max` of a text, never with half a character at its end. */
const clipped = (text: string, max: number) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

/** The words as the page shows them. Every save refuses more than fits; whatever is stored, the page never holds more. */
export const wordsThatFit = (bio: string | undefined, quotes: Quote[] | undefined) => ({
  bio: clipped((bio ?? "").trim(), BIO_MAX) || null,
  quotes: cleanQuotes(quotes ?? [])
    .slice(0, QUOTES_MAX)
    .map(({ name, text }) => ({ name: clipped(name, QUOTE_NAME_MAX), text: clipped(text, QUOTE_TEXT_MAX) })),
});

/** What is wrong with one quote, or null. An empty one is not wrong: it is not kept. */
export function quoteProblem(quote: Quote): string | null {
  const [name, text] = [quote.name.trim(), quote.text.trim()];
  if (!name && !text) return null;
  if (!text) return "Add what they said, or remove this quote.";
  if (!name) return "Add who said it.";
  if (name.length > QUOTE_NAME_MAX) return `Keep the name to ${QUOTE_NAME_MAX} characters.`;
  return text.length > QUOTE_TEXT_MAX ? `Keep the quote to ${QUOTE_TEXT_MAX} characters. It has ${text.length}.` : null;
}
