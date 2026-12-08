import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * The weekly report, the Friday digest and the Today numbers read at most this
 * many rows of one kind, so a big workspace never runs them past Convex's read
 * limits. Past it they say "4,000+".
 */
export const REPORT_COUNT_CAP = 4000;
/** Messages carry their bodies, so the week's messages are also cut at this many bytes read. */
const REPORT_MESSAGE_BYTES = 6 * 1024 * 1024;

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
 * The messages logged since `since`, oldest first, at most 4,000 of them (and
 * at most 6 MiB). `more` says some were left unread, so counts from them are
 * "at least". This is the function's one paginated read.
 */
export async function messagesSince(ctx: QueryCtx, organizationId: Id<"organizations">, since: number) {
  const page = await ctx.db
    .query("communications")
    .withIndex("by_organizationId_and_createdAt", (q) => q.eq("organizationId", organizationId).gte("createdAt", since))
    .paginate({ cursor: null, numItems: REPORT_COUNT_CAP + 1, maximumBytesRead: REPORT_MESSAGE_BYTES });
  return {
    messages: page.page.slice(0, REPORT_COUNT_CAP),
    more: page.page.length > REPORT_COUNT_CAP || !page.isDone,
  };
}
