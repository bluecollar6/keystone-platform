import { v, type Infer } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * The weekly report, the Friday digest and the Today numbers read at most this
 * many rows of one kind, so a big workspace never runs them past Convex's read
 * limits. Past it they say "4,000+".
 */
export const REPORT_COUNT_CAP = 4000;

/** A count as the reports show it: "1,234", or "4,000+" when there were more than were read. */
export function reportCount(count: number, more: boolean): string {
  return `${count.toLocaleString("en-US")}${more ? "+" : ""}`;
}

/** Contacts added since `since`, not deleted, read through the index (deleted ones are left out by it). */
export async function countNewContacts(ctx: QueryCtx, organizationId: Id<"organizations">, since: number) {
  const rows = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_and_deletedAt_and_createdAt_and_nameKey", (q) =>
      q.eq("organizationId", organizationId).eq("deletedAt", undefined).gte("createdAt", since),
    )
    .take(REPORT_COUNT_CAP + 1);
  return { count: Math.min(rows.length, REPORT_COUNT_CAP), more: rows.length > REPORT_COUNT_CAP };
}

/** The highest-scoring contacts above `above`, not deleted, highest first and A to Z on a tie. */
export async function topScoredContacts(ctx: QueryCtx, organizationId: Id<"organizations">, above: number, limit: number) {
  return await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_and_deletedAt_and_behavioralScore_and_nameDesc", (q) =>
      q.eq("organizationId", organizationId).eq("deletedAt", undefined).gt("behavioralScore", above),
    )
    .order("desc")
    .take(limit);
}

/**
 * Counting past what one query may read: the weekly report and the Friday
 * digest count new contacts and messages a page at a time from their action,
 * each page its own query with its own read budget, until 4,000 rows or the
 * end. So the cap is the real limit, not the bytes one query may read.
 */
export const REPORT_PAGE_ROWS = 500;
export const REPORT_PAGE_BYTES = 4 * 1024 * 1024;
/** A safety stop for pages cut short by large rows: past it the count says "+". */
const REPORT_MAX_PAGES = 200;

/** The arguments of one counted page. */
export const countedPageArgs = {
  organizationId: v.id("organizations"),
  since: v.number(),
  cursor: v.union(v.null(), v.string()),
  numItems: v.number(), // rows to read in this page
  countAtMost: v.number(), // rows of it to count (the rest only tell there were more)
};

/** What one counted page answers. */
export const countedPage = v.object({
  counts: v.record(v.string(), v.number()),
  read: v.number(),
  continueCursor: v.string(),
  isDone: v.boolean(),
});
export type CountedPage = Infer<typeof countedPage>;

/** Rows to read in one page: at least 1, at most 500. */
export function pageRows(numItems: number): number {
  return Math.max(1, Math.min(Math.floor(numItems), REPORT_PAGE_ROWS));
}

/** Count one page: each row adds 1 to each kind `kinds` gives it, for the first `countAtMost` rows only. */
export function countPage<Row>(
  page: { page: Row[]; continueCursor: string; isDone: boolean },
  countAtMost: number,
  kinds: (row: Row) => string[],
): CountedPage {
  const counts: Record<string, number> = {};
  for (const row of page.page.slice(0, Math.max(0, countAtMost))) {
    for (const kind of kinds(row)) counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return { counts, read: page.page.length, continueCursor: page.continueCursor, isDone: page.isDone };
}

/**
 * From an action: read pages until 4,000 rows are counted or there are no more.
 * `more` is true only when a row past the 4,000th was found.
 */
export async function countInPages(
  readPage: (page: { cursor: string | null; numItems: number; countAtMost: number }) => Promise<CountedPage>,
): Promise<{ counts: Record<string, number>; more: boolean }> {
  const counts: Record<string, number> = {};
  let read = 0;
  let cursor: string | null = null;
  for (let pages = 0; pages < REPORT_MAX_PAGES; pages++) {
    const page = await readPage({
      cursor,
      numItems: Math.min(REPORT_PAGE_ROWS, REPORT_COUNT_CAP + 1 - read),
      countAtMost: Math.max(0, REPORT_COUNT_CAP - read),
    });
    for (const [kind, count] of Object.entries(page.counts)) counts[kind] = (counts[kind] ?? 0) + count;
    read += page.read;
    if (read > REPORT_COUNT_CAP) return { counts, more: true };
    if (page.isDone) return { counts, more: false };
    cursor = page.continueCursor;
  }
  return { counts, more: true };
}
