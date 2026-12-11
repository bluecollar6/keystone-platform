import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * What a person did lately, counted: on the website, in the emails they were sent and at online open house sign-ins.
 * Only what they did themselves. Left out on purpose: an email "opened" (a mail program opens them by itself), a scan
 * of a QR code linked to them (anyone can scan it), a page opened, a visit typed in from a paper sheet, and an online
 * sign-in by someone who was already a contact (openHouseSignIn.ts writes no activity for it: anyone can type their
 * email). It never says whether they will buy or sell.
 */
export const COUNTED_KINDS = ["showing_request", "open_house_visit", "favorite", "email_click", "listing_view", "search"] as const;
export type CountedKind = (typeof COUNTED_KINDS)[number];

/** Said wherever the count orders or describes people, so it is never taken for a prediction. */
export const ACTIVITY_MEANING =
  "This counts what they did on your website and in your emails, and an online open house sign-in that added them to your contacts. Other open house visits are not counted. It does not say whether they will buy or sell.";

/** How much each counts when contacts are put in order of activity. The one list to change when tuning it. */
export const WEIGHTS: Record<CountedKind, number> = {
  showing_request: 10,
  open_house_visit: 5,
  favorite: 3,
  email_click: 2,
  listing_view: 1,
  search: 1,
};

/**
 * The agent is told about a person who did this much in a week (any one of them is enough). Searches are left out of
 * the points here: one sitting can hold twenty, so they never bring a notice, or tip one over.
 */
export const WORTH_TELLING = { listing_view: 5, favorite: 3, points: 15 };

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;
export const COUNTED_FOR_MS = 30 * DAY_MS;
/** The newest of each kind read for one person. Past it, the count is "at least" that many. */
export const READ_PER_KIND = 100;

type Row = Pick<Doc<"contactActivity">, "_id" | "activityType" | "timestamp" | "metadata">;
export type Counts = Record<CountedKind, { count: number; more: boolean }>;

/** One person's counted activity since `since`, newest first within each kind. At most 6 x 101 rows are read. */
export async function readCounted(ctx: QueryCtx, contact: Doc<"contacts">, since: number): Promise<Row[]> {
  const kinds = await Promise.all(
    COUNTED_KINDS.map((kind) =>
      ctx.db
        .query("contactActivity")
        .withIndex("by_contactId_and_activityType_and_timestamp", (q) =>
          q.eq("contactId", contact._id).eq("activityType", kind).gte("timestamp", since),
        )
        .order("desc")
        .take(READ_PER_KIND + 1),
    ),
  );
  return kinds.flat().filter((row) => row.organizationId === contact.organizationId);
}

const textOf = (row: Row, key: string): string | null => {
  const value = row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" && value ? value : null;
};

/**
 * Counts them since `since`: homes, not presses, so one home looked at ten times is one home. A home counts as saved
 * only while the last thing done was to save it: saving and un-saving adds nothing.
 */
export function countsOf(rows: Row[], since: number): Counts {
  const counts = {} as Counts;
  for (const kind of COUNTED_KINDS) {
    const all = rows.filter((row) => row.activityType === kind).sort((a, b) => b.timestamp - a.timestamp);
    const found = all.filter((row) => row.timestamp >= since);
    const seen = new Set<string>();
    let count = 0;
    for (const row of found.slice(0, READ_PER_KIND)) {
      const home = kind === "search" || kind === "email_click" || kind === "open_house_visit" ? null : textOf(row, "listingId");
      const address = kind === "open_house_visit" ? textOf(row, "propertyAddress") : null;
      // The same open house on the same day is one visit. With nothing to tell two apart by, each counts.
      const key = home ?? (address ? `${address} ${Math.floor(row.timestamp / DAY_MS)}` : row._id);
      if (seen.has(key)) continue;
      seen.add(key);
      if (kind === "favorite" && textOf(row, "action") === "remove") continue;
      count++;
    }
    counts[kind] = { count, more: found.length > READ_PER_KIND };
  }
  return counts;
}

export const pointsOf = (counts: Counts): number =>
  COUNTED_KINDS.reduce((sum, kind) => sum + counts[kind].count * WEIGHTS[kind], 0);

export const worthTelling = (week: Counts): boolean =>
  week.listing_view.count >= WORTH_TELLING.listing_view ||
  week.favorite.count >= WORTH_TELLING.favorite ||
  pointsOf(week) - week.search.count * WEIGHTS.search >= WORTH_TELLING.points;

/** "a home", "2 homes", "at least 100 homes". */
const some = ({ count, more }: Counts[CountedKind], one: string, many: string) =>
  count === 1 && !more ? one : `${more ? "at least " : ""}${count.toLocaleString("en-US")} ${count === 1 ? many.replace(/s$/, "") : many}`;

const PHRASES: Record<CountedKind, (counted: Counts[CountedKind]) => string> = {
  showing_request: (n) => `asked to see ${some(n, "a home", "homes")}`,
  open_house_visit: (n) => `signed in at ${some(n, "an open house", "open houses")}`,
  favorite: (n) => `saved ${some(n, "a home", "homes")}`,
  // Clicks, not emails: a click's row does not say which email it was in, and three can be in one.
  email_click: (n) => (n.count === 1 && !n.more ? "clicked a link in an email" : `clicked links in emails ${some(n, "once", "times")}`),
  listing_view: (n) => `viewed ${some(n, "a home", "homes")}`,
  search: (n) => (n.count === 1 && !n.more ? "searched homes once" : `searched homes ${some(n, "once", "times")}`),
};

/** What was done, one phrase each, the weightiest first. Empty when nothing was. */
export const phrasesOf = (counts: Counts): string[] =>
  COUNTED_KINDS.filter((kind) => counts[kind].count > 0).map((kind) => PHRASES[kind](counts[kind]));

/** "Ana Ruiz asked to see a home and saved 2 homes in the last 7 days." */
export function weekNotice(name: string, week: Counts): string {
  const phrases = phrasesOf(week);
  const said = phrases.length > 1 ? `${phrases.slice(0, -1).join(", ")} and ${phrases[phrases.length - 1]}` : phrases[0];
  return `${name} ${said} in the last 7 days.`;
}
