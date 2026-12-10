/**
 * Showings on a property and the seller update made from them. Every word is what the agent logged: nothing is
 * interpreted, scored or tallied for the seller beyond the number of showings, and nothing is sent. One set of rules
 * for the server, the screen, the PDF and the tests.
 */
import { formatOfferDate, isRealDate } from "./offers";

export const SHOWINGS_MAX = 300;
/** The Showings screen (all properties): the most it lists, and the most it reads of each half (ticked to get back to, or not). */
export const ALL_SHOWINGS_SHOWN = 100;
export const ALL_SHOWINGS_READ = 300;
export const SHOWING_LIMITS = { showingAgent: 60, brokerage: 60, feedback: 1000 } as const;

export type Interest = "interested" | "notInterested";

export type ShowingTerms = {
  /** "2026-12-02", as the agent picked it: never converted to another time zone. */
  date: string;
  /** "10:30", 24-hour, as picked. */
  time: string;
  /** For the agent's own eyes: never on the seller's copy. */
  showingAgent?: string;
  brokerage?: string;
  /** Absent: the showing agent did not say. */
  interest?: Interest;
  priceCameUp: boolean;
  conditionCameUp: boolean;
  /** As the showing agent said it, printed as written. */
  feedback?: string;
  /** For the agent only: never on the seller's copy. */
  followUp: boolean;
};

export const INTEREST_LABELS: Record<Interest | "notSaid", string> = {
  notSaid: "Not said",
  interested: "Interested",
  notInterested: "Not interested",
};

/** On the screen and every printed page of the seller update. */
export const SELLER_UPDATE_NOT_ADVICE =
  "This lists what showing agents told your agent, as written. It is not advice and does not value the house.";
export const FUTURE_DATE = "Pick today or an earlier date: this is for showings that have happened.";

export const isRealTime = (text: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

/** "YYYY-MM-DD" one day after the given one (calendar arithmetic, no time zone). */
export function dayAfter(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

/** "10:30 AM" from "10:30". */
export function formatShowingTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  const suffix = hours < 12 ? "AM" : "PM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

/** "December 2, 2026, 10:30 AM". */
export const formatShowingWhen = (terms: Pick<ShowingTerms, "date" | "time">) =>
  `${formatOfferDate(terms.date)}, ${formatShowingTime(terms.time)}`;

/** The terms as kept: text trimmed, empty text dropped, interest only when said. */
export function cleanShowing(terms: ShowingTerms): ShowingTerms {
  const clean: ShowingTerms = {
    date: terms.date,
    time: terms.time,
    priceCameUp: terms.priceCameUp === true,
    conditionCameUp: terms.conditionCameUp === true,
    followUp: terms.followUp === true,
  };
  if (terms.interest === "interested" || terms.interest === "notInterested") clean.interest = terms.interest;
  for (const field of ["showingAgent", "brokerage", "feedback"] as const) {
    const value = terms[field]?.trim();
    if (value) clean[field] = value;
  }
  return clean;
}

/**
 * What is wrong with a showing sent to be saved, or null. `latestDate` is the last date allowed: the screen passes the
 * agent's today; the server allows one day more, since it cannot know the agent's time zone.
 */
export function showingProblem(terms: ShowingTerms, latestDate: string): string | null {
  if (!isRealDate(terms.date)) return "Pick a real date.";
  if (terms.date > latestDate) return FUTURE_DATE;
  if (!isRealTime(terms.time)) return "Pick a real time.";
  if (terms.interest !== undefined && terms.interest !== "interested" && terms.interest !== "notInterested") {
    return "Choose Not said, Interested or Not interested.";
  }
  for (const field of ["priceCameUp", "conditionCameUp", "followUp"] as const) {
    if (typeof terms[field] !== "boolean") return "Tick it or leave it.";
  }
  for (const field of ["showingAgent", "brokerage", "feedback"] as const) {
    const value = terms[field];
    if (value !== undefined && value.length > SHOWING_LIMITS[field]) return `Keep that to at most ${SHOWING_LIMITS[field]} characters.`;
  }
  return null;
}

/** Two showings hold the same details, field by field (never as text: the backend may return fields in another order). */
export function sameShowing(a: ShowingTerms, b: ShowingTerms): boolean {
  const flat = (terms: ShowingTerms) => [
    terms.date,
    terms.time,
    terms.showingAgent ?? null,
    terms.brokerage ?? null,
    terms.interest ?? null,
    terms.priceCameUp === true,
    terms.conditionCameUp === true,
    terms.feedback ?? null,
    terms.followUp === true,
  ];
  const [left, right] = [flat(a), flat(b)];
  return left.every((value, index) => value === right[index]);
}

/** "Not interested · Price came up": the agent's own choices in words, as the agent's list shows them. */
export function showingWords(terms: ShowingTerms): string {
  return [
    terms.interest ? INTEREST_LABELS[terms.interest] : "Interest not said",
    terms.priceCameUp ? "Price came up" : "",
    terms.conditionCameUp ? "Condition came up" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The same choices for the seller: an interest only when one was said ("Not said" alone puzzles a reader), then the
 * ticks. Empty when there is nothing to say, and then no line is printed.
 */
export function sellerWords(terms: ShowingTerms): string {
  return [
    terms.interest ? INTEREST_LABELS[terms.interest] : "",
    terms.priceCameUp ? "Price came up" : "",
    terms.conditionCameUp ? "Condition came up" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Newest first, by the date and time picked (ties keep the order they were logged in). */
export const newestFirst = <T extends ShowingTerms & { _creationTime?: number }>(a: T, b: T) =>
  `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`) || (b._creationTime ?? 0) - (a._creationTime ?? 0);

export type SellerUpdate = {
  title: string;
  count: string;
  showings: { when: string; words: string; feedback: string }[];
  notAdvice: string;
};

/** "4 showings. 3 are listed below.": always every showing logged in the dates, and how many of them are listed. */
export function countLine(range: string, logged: number, listed: number): string {
  if (logged === 0) return `No showings were logged from ${range}.`;
  const count = `${logged} ${logged === 1 ? "showing" : "showings"}.`;
  if (listed >= logged) return count;
  if (listed === 0) return `${count} None are listed below.`;
  return `${count} ${listed} ${listed === 1 ? "is" : "are"} listed below.`;
}

/**
 * The seller update: the number of showings logged in the dates (never fewer because some are left off) and, oldest
 * first, each listed showing's date, the agent's own words for it and the feedback as written. Nothing else: no
 * showing agent, brokerage, follow-up tick, tally or verdict. `logged` is how many saved showings fall in the dates.
 */
export function sellerUpdate(address: string, from: string, to: string, showings: ShowingTerms[], logged = showings.length): SellerUpdate {
  const range = `${formatOfferDate(from)} to ${formatOfferDate(to)}`;
  const listed = [...showings].sort((a, b) => -newestFirst(a, b));
  return {
    title: `Showings at ${address}, ${range}`,
    count: countLine(range, Math.max(logged, listed.length), listed.length),
    showings: listed.map((terms) => ({
      when: formatShowingWhen(terms),
      words: sellerWords(terms),
      feedback: terms.feedback ?? "No feedback written.",
    })),
    notAdvice: SELLER_UPDATE_NOT_ADVICE,
  };
}

/** The seller update as plain text, for copying into the agent's own email or message. */
export function sellerUpdateText(update: SellerUpdate, preparedOn: string, agentLines: string[]): string {
  const blocks = [
    [update.title, preparedOn].filter(Boolean).join("\n"),
    update.count,
    ...update.showings.map((showing) => [showing.when, showing.words, showing.feedback].filter(Boolean).join("\n")),
    update.notAdvice,
    ...(agentLines.length ? [agentLines.join("\n")] : []),
  ];
  return blocks.join("\n\n");
}
