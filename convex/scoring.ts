import { internalMutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { getAuthenticatedOrg } from "./auth";
import {
  COUNTED_FOR_MS,
  COUNTED_KINDS,
  WEEK_MS,
  countsOf,
  phrasesOf,
  pointsOf,
  readCounted,
  weekNotice,
  worthTelling,
  type CountedKind,
} from "./lib/recentActivity";
import { topScoredContacts } from "./lib/reportCounts";

/** The most scoring.getHotLeads lists at once. */
const HOT_LEADS_MAX = 50;

/** How far back processRecentActivity looks. Its timer is shorter (crons.ts), so a late start misses nothing. */
const LOOKS_BACK_MS = 15 * 60 * 1000;
/** Rows, and so people, one run of it takes: each person costs at most 606 rows. The rest go on in the next run. */
const ACTIVITY_PER_RUN = 25;
const PEOPLE_PER_RUN = 25;
const WORKSPACES_PER_RUN = 100;
/** The times recentFor takes as "now": anything else is a broken clock or not a time at all. */
const EARLIEST_NOW = Date.UTC(2020, 0, 1);
const LATEST_NOW = Date.UTC(2100, 0, 1);

/**
 * Counts one person's last 30 days again (lib/recentActivity.ts), and saves it when it changed. It puts contacts in
 * order of activity; the Monday email (weeklyReport.hotLeads) still shows the number itself.
 */
async function recount(ctx: MutationCtx, contact: Doc<"contacts">, now: number) {
  const rows = await readCounted(ctx, contact, now - COUNTED_FOR_MS);
  const points = pointsOf(countsOf(rows, now - COUNTED_FOR_MS));
  if (points !== (contact.behavioralScore ?? 0)) await ctx.db.patch(contact._id, { behavioralScore: points });
  return { points, week: countsOf(rows, now - WEEK_MS) };
}

/** One person's count, again, by hand. Null, and nothing written, for a person who was deleted. */
export const recalculateScore = internalMutation({
  args: { contactId: v.id("contacts") },
  returns: v.union(v.null(), v.number()),
  handler: async (ctx, args): Promise<number | null> => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.deletedAt !== undefined) return null;
    return (await recount(ctx, contact, Date.now())).points;
  },
});

/**
 * Run by a timer: everyone who did something counted since the last run is counted again, and the agent is told, at
 * most once a week per person, when it was a good deal. Across all workspaces, one counted kind after another
 * (`kindAt`, its place in COUNTED_KINDS), a page at a time, each page its own run. What is not counted is never read,
 * so when nothing counted was done it is six small reads and no further run.
 */
export const processRecentActivity = internalMutation({
  args: { since: v.optional(v.number()), kindAt: v.optional(v.number()), cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const now = Date.now();
    const since = args.since ?? now - LOOKS_BACK_MS;
    const newOf = (kind: CountedKind) =>
      ctx.db.query("contactActivity").withIndex("by_activityType", (q) => q.eq("activityType", kind).gte("_creationTime", since));
    let kindAt = args.kindAt ?? 0;
    while (kindAt < COUNTED_KINDS.length && !(await newOf(COUNTED_KINDS[kindAt]).first())) kindAt++;
    if (kindAt >= COUNTED_KINDS.length) return null;
    // A cursor belongs to its own kind.
    const cursor = args.kindAt === kindAt ? (args.cursor ?? null) : null;
    const { page, isDone, continueCursor } = await newOf(COUNTED_KINDS[kindAt]).paginate({ cursor, numItems: ACTIVITY_PER_RUN });

    // Done just now, and not only written down just now.
    for (const contactId of new Set(page.filter((row) => row.timestamp >= since).map((row) => row.contactId))) {
      const contact = await ctx.db.get(contactId);
      if (!contact || contact.deletedAt !== undefined) continue;
      const { week } = await recount(ctx, contact, now);
      if (!worthTelling(week) || (contact.activityToldAt ?? 0) > now - WEEK_MS) continue;
      await ctx.db.patch(contactId, { activityToldAt: now });
      await ctx.db.insert("alerts", {
        organizationId: contact.organizationId,
        contactId,
        type: "behavioral",
        message: weekNotice(contact.primaryName, week),
        isRead: false,
        createdAt: now,
      });
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.scoring.processRecentActivity, { since, kindAt, cursor: continueCursor });
    else if (kindAt + 1 < COUNTED_KINDS.length) await ctx.scheduler.runAfter(0, internal.scoring.processRecentActivity, { since, kindAt: kindAt + 1 });
    return null;
  },
});

/**
 * Run once a day: a count only changes by itself when the person does something, so what is now more than 30 days old
 * is taken off here. Workspaces a page at a time; each with anyone to count goes on in its own runs.
 */
export const recountEveryone = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { page, isDone, continueCursor } = await ctx.db
      .query("organizations")
      .paginate({ cursor: args.cursor ?? null, numItems: WORKSPACES_PER_RUN });
    for (const org of page) {
      if ((await topScoredContacts(ctx, org._id, 0, 1)).length === 0) continue;
      await ctx.scheduler.runAfter(0, internal.scoring.recountWorkspace, { organizationId: org._id });
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.scoring.recountEveryone, { cursor: continueCursor });
    return null;
  },
});

/** One page of a workspace's people with a count above none, the lowest first (see recountEveryone). Tells nobody. */
export const recountWorkspace = internalMutation({
  args: { organizationId: v.id("organizations"), cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const now = Date.now();
    const { page, isDone, continueCursor } = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_behavioralScore_and_nameDesc", (q) =>
        q.eq("organizationId", args.organizationId).eq("deletedAt", undefined).gt("behavioralScore", 0),
      )
      .paginate({ cursor: args.cursor ?? null, numItems: PEOPLE_PER_RUN });
    // A lower count moves them behind this page, so nobody is passed over.
    for (const contact of page) await recount(ctx, contact, now);
    if (!isDone) {
      await ctx.scheduler.runAfter(0, internal.scoring.recountWorkspace, { organizationId: args.organizationId, cursor: continueCursor });
    }
    return null;
  },
});

// ─── Dashboard queries ───────────────────────────────────────────────────────

/**
 * What one person did in the 30 days before `now`, in words ("saved 2 homes"), the weightiest first: the contact's
 * page shows this in place of a number. Empty when they did nothing, or are not a contact of this workspace.
 */
export const recentFor = query({
  args: { contactId: v.id("contacts"), now: v.number() },
  returns: v.array(v.string()),
  handler: async (ctx, { contactId, now }) => {
    const { org } = await getAuthenticatedOrg(ctx);
    // Written so that NaN is refused too.
    if (!(now >= EARLIEST_NOW && now <= LATEST_NOW)) throw new Error("That is not a time this can count back from.");
    const contact = await ctx.db.get(contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) return [];
    const since = now - COUNTED_FOR_MS;
    return phrasesOf(countsOf(await readCounted(ctx, contact, since), since));
  },
});

/** The contacts with the highest counts. No screen asks for it. */
export const getHotLeads = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    // Through the score index: only the top ones are read (at most 50).
    const hotLeads = await topScoredContacts(ctx, org._id, 0, Math.max(0, Math.min(args.limit ?? 10, HOT_LEADS_MAX)));

    // Enrich with recent activity summary
    const enriched = await Promise.all(
      hotLeads.map(async (contact) => {
        const recentActivity = await ctx.db
          .query("contactActivity")
          .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
          .order("desc")
          .take(5);

        return {
          ...contact,
          recentActivity: recentActivity.map((a) => ({
            type: a.activityType,
            timestamp: a.timestamp,
            metadata: a.metadata,
          })),
        };
      })
    );

    return enriched;
  },
});
