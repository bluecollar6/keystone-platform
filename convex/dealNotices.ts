import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { findDeal, isDealGone } from "./lib/dealRecords";
import { CHECKLIST_MAX, closingLine, isOpenDeal, movedDay } from "./lib/deals";
import { utcDay } from "./lib/openHouseVisits";

/**
 * A notice in the app the day before a date on an open deal: its closing date, or that of a checklist item not ticked
 * yet. Never an email or a text. No date is worked out here: the agent entered each one.
 *
 * NOT RUN BY ANYTHING YET. Notifications is a screen in use and Deals is not, so a notice would be of a screen nobody
 * can open. When Deals is switched on, add to crons.ts:
 *
 *   crons.daily("deal-date-notices", { hourUTC: 11, minuteUTC: 0 }, internal.dealNotices.startDaily, {});
 *
 * 11:00 UTC is 6 or 7 in the morning Eastern. No time zone is kept for a workspace, and at that hour the calendar day
 * is the same from Florida to Hawaii and the same as in UTC, so "the day before" is right for all of them. Run at any
 * other hour it goes by Hawaii's day, the last to begin: a date that is still today for anyone is never said to be past.
 *
 * Nothing is told twice: an item or a deal keeps the date it was last told of, and the day that was (`told`), written
 * together with the notice. One whose date is moved since is owed a new one.
 *
 * A SECOND NOTICE, when a date told of before goes late, needs only one more case in `isOwed`, handed `day` too:
 *   told.date === date && told.on <= utcDay(date) && utcDay(date) < day
 * It is already known for every row whether the notice came before the date had passed, so nothing is filled in. Raising
 * it writes a later `on`, so it is not repeated either.
 */

const WORKSPACES_PER_RUN = 50;
const ROWS_PER_RUN = 100;
/** Dates gone by longer than this are only in the list of dates, so a first run does not raise a pile of old ones. */
const LATE_DAYS = 7;
/** The most notices one workspace gets in a run, once a day; then one line stands for the rest. */
export const NOTICES_A_DAY = 20;
/** Titles named in one notice. */
const NAMED = 3;
const TITLE_SHOWN = 80;
const ADDRESS_SHOWN = 100;

/** How far behind UTC the day begins last (Hawaii), in milliseconds. */
const LAST_DAY_BEGINS = 10 * 3_600_000;

/** What is read, one after another: in each round the closing dates of open deals, then the checklist items. */
const STEPS = [
  ["ahead", "active"], ["ahead", "pending"], ["ahead", "items"],
  ["late", "active"], ["late", "pending"], ["late", "items"],
] as const;

const cut = (text: string, most: number) => {
  // By whole characters, so none is cut in half; nor does it end on what joins two pictures into one.
  const signs = [...text];
  return signs.length > most ? `${signs.slice(0, most - 1).join("").replace(/[\u200d\s]+$/, "")}…` : text;
};

/** "Dec 12", with the year when it is not this one. */
const dateWords = (date: number, day: string) =>
  new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(utcDay(date).slice(0, 4) === day.slice(0, 4) ? {} : { year: "numeric" }),
  });

// A notice may be read days later, so each gives the date and never says "tomorrow".

export function itemNotice(titles: string[], date: number, address: string, day: string): string {
  const named = titles.slice(0, NAMED).map((title) => `“${cut(title, TITLE_SHOWN)}”`);
  const rest = titles.length - named.length;
  const list = rest > 0 ? `${named.join(", ")} and ${rest} more` : named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : named[0];
  return `${utcDay(date) < day ? "Was due" : "Due"} ${dateWords(date, day)} on ${cut(address, ADDRESS_SHOWN)}: ${list}.`;
}

export function closingNotice(date: number, address: string, day: string): string {
  const place = cut(address, ADDRESS_SHOWN);
  return utcDay(date) < day
    ? `The closing date of ${place} was ${dateWords(date, day)}, and the deal is still open.`
    : `Closing date ${dateWords(date, day)}: ${place}.`;
}

export const MORE_NOTICE = "More deal dates are due or late. Open Deals, then Dates, to see them.";

/** Whether a date is still to be told of: never yet, or it was another date then. */
const isOwed = (told: { date: number; on: string } | undefined, date: number | undefined): date is number =>
  date !== undefined && told?.date !== date;

const hasPlan = (org: Doc<"organizations">) => org.status === "active" || org.status === "trialing";

/** Once a day: look at each workspace with a plan or in its trial, a page of workspaces at a time. */
export const startDaily = internalMutation({
  // `day` is handed on, so one run is of one day however long it takes.
  args: { cursor: v.optional(v.string()), day: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const day = args.day ?? utcDay(Date.now() - LAST_DAY_BEGINS);
    const { page, isDone, continueCursor } = await ctx.db.query("organizations").paginate({ cursor: args.cursor ?? null, numItems: WORKSPACES_PER_RUN });
    for (const org of page) {
      if (hasPlan(org)) await ctx.scheduler.runAfter(0, internal.dealNotices.forWorkspace, { organizationId: org._id, day, step: 0, raised: 0 });
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.dealNotices.startDaily, { cursor: continueCursor, day });
    return null;
  },
});

/**
 * One page of one workspace's dates, and then the next: those of `day` and the day after first, then those gone by in
 * the last week, the newest first in each. So where there are more than NOTICES_A_DAY, what is still ahead is named
 * before what is late. The run then ends with one line for the rest, which stay owed: they are named another day.
 */
export const forWorkspace = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    day: v.string(),
    /** Its place in STEPS. */
    step: v.number(),
    /** Notices raised for it so far in this run. */
    raised: v.number(),
    cursor: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { organizationId, day, step, raised, cursor }): Promise<null> => {
    const org = await ctx.db.get(organizationId);
    if (!org || !hasPlan(org)) return null;
    const [when, what] = STEPS[step];
    const today = Date.parse(day);
    const [from, before] = when === "ahead" ? [today, movedDay(today, 2)] : [movedDay(today, -LATE_DAYS), today];
    const pageOf = { cursor: cursor ?? null, numItems: ROWS_PER_RUN };

    let count = raised;
    /** Whether it was raised: past the most for a day, the line for the rest is, and the run is over. */
    async function raise(message: string): Promise<boolean> {
      const within = count < NOTICES_A_DAY;
      await ctx.db.insert("alerts", { organizationId, type: "system", message: within ? message : MORE_NOTICE, isRead: false, createdAt: Date.now() });
      count++;
      return within;
    }

    let read: { isDone: boolean; continueCursor: string };
    if (what === "items") {
      const items = await ctx.db
        .query("transactionChecklistItems")
        .withIndex("by_organizationId_and_completed_and_dueDate", (q) =>
          q.eq("organizationId", organizationId).eq("completed", false).gte("dueDate", from).lt("dueDate", before),
        )
        .order("desc")
        .paginate(pageOf);
      if (!(await tellItems(ctx, organizationId, items.page, day, raise))) return null;
      read = items;
    } else {
      const deals = await ctx.db
        .query("transactions")
        .withIndex("by_organizationId_and_status_and_closingDate", (q) =>
          q.eq("organizationId", organizationId).eq("status", what).gte("closingDate", from).lt("closingDate", before),
        )
        .order("desc")
        .paginate(pageOf);
      for (const deal of deals.page) {
        if (isDealGone(deal) || !isOwed(deal.told, deal.closingDate)) continue;
        if (!(await raise(closingNotice(deal.closingDate, deal.propertyAddress, day)))) return null;
        await ctx.db.patch(deal._id, { told: { date: deal.closingDate, on: day } });
      }
      read = deals;
    }

    const next = read.isDone ? { step: step + 1 } : { step, cursor: read.continueCursor };
    if (next.step < STEPS.length) await ctx.scheduler.runAfter(0, internal.dealNotices.forWorkspace, { organizationId, day, raised: count, ...next });
    return null;
  },
});

/**
 * One notice for the items of one deal due on one day, taken from the deal's own list, since a page may end between two
 * of them. Those of a deal not open are passed over and stay owed. False once no more may be raised.
 */
async function tellItems(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  items: Doc<"transactionChecklistItems">[],
  day: string,
  raise: (message: string) => Promise<boolean>,
): Promise<boolean> {
  const seen = new Set<string>();
  for (const { told, dueDate, transactionId } of items) {
    if (!isOwed(told, dueDate)) continue;
    const key = `${transactionId} ${utcDay(dueDate)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const deal = await findDeal(ctx, organizationId, transactionId);
    if (!deal || !isOpenDeal(deal.status)) continue;
    const list = await ctx.db.query("transactionChecklistItems").withIndex("by_transactionId", (q) => q.eq("transactionId", transactionId)).take(CHECKLIST_MAX);
    // One past the most a list is read to (only a list longer than it may be has any) is told of all the same.
    const past = items.filter((item) => item.transactionId === transactionId && !list.some((one) => one._id === item._id));
    // Where the deal has a closing date, the closing line's own date (an older deal's) is not shown on the deal, so it is
    // told of nowhere: the closing date has notices of its own. With none, it is the only date there is, and is told of.
    const closing = deal.closingDate === undefined ? undefined : closingLine(list);
    const together = [...list, ...past]
      .filter((item) => item._id !== closing?._id)
      .filter((item) => item.organizationId === organizationId && !item.completed && isOwed(item.told, item.dueDate) && utcDay(item.dueDate) === utcDay(dueDate))
      .sort((a, b) => a.order - b.order);
    if (together.length === 0) continue;
    if (!(await raise(itemNotice(together.map((item) => item.title), dueDate, deal.propertyAddress, day)))) return false;
    for (const item of together) if (item.dueDate !== undefined) await ctx.db.patch(item._id, { told: { date: item.dueDate, on: day } });
  }
  return true;
}
