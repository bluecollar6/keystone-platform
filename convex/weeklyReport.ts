import { internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { isDealGone } from "./lib/dealRecords";
import { isOpenDeal } from "./lib/deals";
import { wentThrough } from "./lib/lastContacted";
import { utcDay } from "./lib/openHouseVisits";
import {
  REPORT_COUNT_CAP,
  REPORT_PAGE_BYTES,
  countPage,
  countedPage,
  countedPageArgs,
  pageRows,
  topScoredContacts,
} from "./lib/reportCounts";

const MIN_CONTACTS_FOR_REPORT = 10;
/** Workspaces looked at per page when finding who gets a report (each reads up to 10 contacts). */
const ORGS_PER_PAGE = 50;
/** Closings in the next two weeks read at most (the report lists 5). */
const DEADLINES_READ = 200;

/**
 * One page of the workspaces that get a weekly report: active or trialing, with
 * at least 10 contacts. The action reads page after page, so many workspaces
 * never push one query past its read limit.
 */
export const eligibleOrgsPage = internalQuery({
  args: { cursor: v.union(v.null(), v.string()) },
  returns: v.object({
    orgs: v.array(v.object({ _id: v.id("organizations"), name: v.string(), subdomain: v.string() })),
    continueCursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query("organizations").paginate({ cursor: args.cursor, numItems: ORGS_PER_PAGE });
    const orgs = [];
    for (const org of page.page) {
      if (org.status !== "active" && org.status !== "trialing") continue;
      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
        .take(MIN_CONTACTS_FOR_REPORT);
      if (contacts.length >= MIN_CONTACTS_FOR_REPORT) orgs.push({ _id: org._id, name: org.name, subdomain: org.subdomain });
    }
    return { orgs, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/** One page of the contacts added since `since` (not deleted), counted as "newContacts". */
export const newContactsPage = internalQuery({
  args: countedPageArgs,
  returns: countedPage,
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_createdAt_and_nameKey", (q) =>
        q.eq("organizationId", args.organizationId).eq("deletedAt", undefined).gte("createdAt", args.since),
      )
      .paginate({ cursor: args.cursor, numItems: pageRows(args.numItems), maximumBytesRead: REPORT_PAGE_BYTES });
    return countPage(page, args.countAtMost, () => ["newContacts"]);
  },
});

/**
 * One page of the messages logged since `since`. Counted:
 * - emailsSent / smsSent: emails and texts to a contact that went out (sent,
 *   delivered, opened or clicked), each newsletter copy included; not queued,
 *   failed, bounced or refused ones
 * - received: everything logged as inbound (replies, inbound texts, website inquiries)
 */
export const messagesPage = internalQuery({
  args: countedPageArgs,
  returns: countedPage,
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("communications")
      .withIndex("by_organizationId_and_createdAt", (q) => q.eq("organizationId", args.organizationId).gte("createdAt", args.since))
      .paginate({ cursor: args.cursor, numItems: pageRows(args.numItems), maximumBytesRead: REPORT_PAGE_BYTES });
    return countPage(page, args.countAtMost, (message) => {
      if (message.direction === "inbound") return ["received"];
      if (!wentThrough(message.status)) return [];
      if (message.channel === "email") return ["emailsSent"];
      if (message.channel === "sms") return ["smsSent"];
      return [];
    });
  },
});

/** The top 5 contacts scoring above 70 (not deleted), highest first. */
export const hotLeads = internalQuery({
  args: { organizationId: v.id("organizations") },
  returns: v.array(v.object({ name: v.string(), score: v.number() })),
  handler: async (ctx, args) => {
    return (await topScoredContacts(ctx, args.organizationId, 70, 5)).map((c) => ({
      name: c.primaryName,
      score: c.behavioralScore ?? 0,
    }));
  },
});

/** QR scans since `since`, through an index of that one kind (at most 4,000 read). */
export const qrScans = internalQuery({
  args: { organizationId: v.id("organizations"), since: v.number() },
  returns: v.object({ count: v.number(), more: v.boolean() }),
  handler: async (ctx, args) => {
    const scans = await ctx.db
      .query("contactActivity")
      .withIndex("by_organizationId_and_activityType_and_timestamp", (q) =>
        q.eq("organizationId", args.organizationId).eq("activityType", "qr_scan").gte("timestamp", args.since),
      )
      .take(REPORT_COUNT_CAP + 1);
    return { count: Math.min(scans.length, REPORT_COUNT_CAP), more: scans.length > REPORT_COUNT_CAP };
  },
});

/**
 * Active or pending deals closing today or in the next 14 days, soonest first, at most 5. A closing date is kept as
 * midnight UTC of its day, so the search starts at the beginning of today: a deal closing this same Monday is listed.
 */
export const upcomingDeadlines = internalQuery({
  args: { organizationId: v.id("organizations"), now: v.number() },
  returns: v.array(v.object({ propertyAddress: v.string(), closingDate: v.number() })),
  handler: async (ctx, args) => {
    const twoWeeksOut = args.now + 14 * 24 * 60 * 60 * 1000;
    const startOfToday = Date.parse(utcDay(args.now));
    const closing = await ctx.db
      .query("transactions")
      .withIndex("by_organizationId_and_closingDate", (q) =>
        q.eq("organizationId", args.organizationId).gte("closingDate", startOfToday).lte("closingDate", twoWeeksOut),
      )
      .take(DEADLINES_READ);
    return closing
      .filter((t) => isOpenDeal(t.status) && !isDealGone(t))
      .slice(0, 5)
      .map((t) => ({ propertyAddress: t.propertyAddress, closingDate: t.closingDate ?? args.now }));
  },
});

/**
 * Get the owner's email for a given org.
 */
export const getOwnerEmail = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const owner = users.find((u) => u.role === "owner");
    return owner?.email ?? null;
  },
});
