import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { findDeal, isDealGone } from "./lib/dealRecords";
import { isOpenDeal, movedDay } from "./lib/deals";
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
 * is the same from Florida to Hawaii and the same as in UTC, so "the day before" is right for all of them.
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
/** The most notices one workspace gets in a day; then one line stands for the rest. */
export const NOTICES_A_DAY = 20;
/** Titles named in one notice. */
const NAMED = 3;
const TITLE_SHOWN = 80;
const ADDRESS_SHOWN = 100;

/** What is read, one after another: the closing dates of open deals, then the checklist items. */
const STEPS = ["active", "pending", "items"] as const;

const cut = (text: string, most: number) => {
  // By whole characters, so none is cut in half.
  const signs = [...text];
  return signs.length > most ? `${signs.slice(0, most - 1).join("").trimEnd()}…` : text;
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
    const day = args.day ?? utcDay(Date.now());
    const { page, isDone, continueCursor } = await ctx.db.query("organizations").paginate({ cursor: args.cursor ?? null, numItems: WORKSPACES_PER_RUN });
    for (const org of page) {
      if (hasPlan(org)) await ctx.scheduler.runAfter(0, internal.dealNotices.forWorkspace, { organizationId: org._id, day, step: 0, raised: 0 });
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.dealNotices.startDaily, { cursor: continueCursor, day });
    return null;
  },
});

/** One page of one workspace's dates, from a week ago up to the day after `day`, and then the next. */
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
    const what = STEPS[step];
    const start = movedDay(Date.parse(day), -LATE_DAYS);
    // Up to the end of the next day.
    const end = movedDay(Date.parse(day), 2);
    const pageOf = { cursor: cursor ?? null, numItems: ROWS_PER_RUN };

    let count = raised;
    async function raise(message: string) {
      if (count <= NOTICES_A_DAY) {
        const words = count === NOTICES_A_DAY ? MORE_NOTICE : message;
        await ctx.db.insert("alerts", { organizationId, type: "system", message: words, isRead: false, createdAt: Date.now() });
      }
      count++;
    }

    let read: { isDone: boolean; continueCursor: string };
    if (what === "items") {
      const items = await ctx.db
        .query("transactionChecklistItems")
        .withIndex("by_organizationId_and_completed_and_dueDate", (q) =>
          q.eq("organizationId", organizationId).eq("completed", false).gte("dueDate", start).lt("dueDate", end),
        )
        .paginate(pageOf);
      await tellItems(ctx, organizationId, items.page, day, raise);
      read = items;
    } else {
      const deals = await ctx.db
        .query("transactions")
        .withIndex("by_organizationId_and_status_and_closingDate", (q) =>
          q.eq("organizationId", organizationId).eq("status", what).gte("closingDate", start).lt("closingDate", end),
        )
        .paginate(pageOf);
      for (const deal of deals.page) {
        if (isDealGone(deal) || !isOwed(deal.told, deal.closingDate)) continue;
        await raise(closingNotice(deal.closingDate, deal.propertyAddress, day));
        await ctx.db.patch(deal._id, { told: { date: deal.closingDate, on: day } });
      }
      read = deals;
    }

    const next = read.isDone ? { step: step + 1 } : { step, cursor: read.continueCursor };
    if (next.step < STEPS.length) await ctx.scheduler.runAfter(0, internal.dealNotices.forWorkspace, { organizationId, day, raised: count, ...next });
    return null;
  },
});

/** One notice for the items of one deal due on one day. Those of a deal not open are passed over and stay owed. */
async function tellItems(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  items: Doc<"transactionChecklistItems">[],
  day: string,
  raise: (message: string) => Promise<void>,
) {
  const together = new Map<string, { date: number; items: Doc<"transactionChecklistItems">[] }>();
  for (const item of items) {
    if (!isOwed(item.told, item.dueDate)) continue;
    const key = `${item.transactionId} ${utcDay(item.dueDate)}`;
    const group = together.get(key);
    if (group) group.items.push(item);
    else together.set(key, { date: item.dueDate, items: [item] });
  }
  for (const group of together.values()) {
    const deal = await findDeal(ctx, organizationId, group.items[0].transactionId);
    if (!deal || !isOpenDeal(deal.status)) continue;
    const inOrder = [...group.items].sort((a, b) => a.order - b.order);
    await raise(itemNotice(inOrder.map((item) => item.title), group.date, deal.propertyAddress, day));
    for (const item of group.items) if (item.dueDate !== undefined) await ctx.db.patch(item._id, { told: { date: item.dueDate, on: day } });
  }
}
