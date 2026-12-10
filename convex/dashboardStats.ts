import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { getAuthenticatedOrg } from "./auth";
import { isDealGone } from "./lib/dealRecords";
import { REPORT_COUNT_CAP, countNewContacts, topScoredContacts } from "./lib/reportCounts";

/** Future showings looked through for the next 5 (canceled and completed ones are skipped). */
const UPCOMING_SHOWINGS_READ = 500;

/**
 * Aggregate dashboard statistics for the authenticated org.
 *
 * The client passes todayStart/todayEnd timestamps so that "today" is
 * calculated in the user's local timezone, not the server's UTC clock.
 *
 * Returns:
 * - todayShowingsCount: showings scheduled for today (pending/confirmed)
 * - activeTransactionCount: transactions with status "active"
 * - pendingTransactionValue: sum of price on pending transactions
 * - pendingTransactionCount: number of pending transactions
 * - newLeadsCount: contacts created in the last 7 days, at most 4,000 (newLeadsMore says there were more)
 * - upcomingShowings: next 5 showings with contact/listing enrichment
 * - hotLeads: top 8 contacts by behavioral score (score > 0)
 * - recentActivity: last 10 org-wide contact activity events with contact names
 */
export const get = query({
  args: {
    todayStart: v.number(),
    todayEnd: v.number(),
  },
  handler: async (ctx, { todayStart, todayEnd }) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const now = Date.now();

    // ─── Today's Showings Count (through the date index, at most 4,000 read) ──
    const todays = await ctx.db
      .query("showingRequests")
      .withIndex("by_organizationId_and_preferredDateTime", (q) =>
        q.eq("organizationId", org._id).gte("preferredDateTime", todayStart).lte("preferredDateTime", todayEnd)
      )
      .take(REPORT_COUNT_CAP);
    const todayShowings = todays.filter((s) => s.status === "pending" || s.status === "confirmed");

    // ─── Upcoming Showings (next 5 future ones, at most 500 read) ─────────
    const futureShowings: Doc<"showingRequests">[] = [];
    let looked = 0;
    for await (const s of ctx.db
      .query("showingRequests")
      .withIndex("by_organizationId_and_preferredDateTime", (q) =>
        q.eq("organizationId", org._id).gte("preferredDateTime", now)
      )) {
      if (s.status === "pending" || s.status === "confirmed") futureShowings.push(s);
      if (futureShowings.length >= 5 || ++looked >= UPCOMING_SHOWINGS_READ) break;
    }

    const upcomingShowings = await Promise.all(
      futureShowings.map(async (s) => {
        const [contact, listing] = await Promise.all([
          ctx.db.get(s.contactId),
          ctx.db.get(s.listingId),
        ]);
        return {
          _id: s._id,
          preferredDateTime: s.preferredDateTime,
          status: s.status,
          contactName: contact?.organizationId === org._id ? contact.primaryName : "Unknown",
          listingAddress: listing?.organizationId === org._id ? listing.address : "Unknown property",
        };
      })
    );

    // ─── Active Transactions Count ───────────────────────────────────────
    const activeTransactions = (await ctx.db
      .query("transactions")
      .withIndex("by_organizationId_status", (q) =>
        q.eq("organizationId", org._id).eq("status", "active")
      )
      .collect()).filter((deal) => !isDealGone(deal));

    // ─── Pending Transactions Value ───────────────────────────────────────
    const pendingTransactions = (await ctx.db
      .query("transactions")
      .withIndex("by_organizationId_status", (q) =>
        q.eq("organizationId", org._id).eq("status", "pending")
      )
      .collect()).filter((deal) => !isDealGone(deal));

    const pendingTransactionValue = pendingTransactions.reduce(
      (sum, t) => sum + (t.price ?? 0),
      0
    );

    // ─── New Leads (last 7 days) ──────────────────────────────────────────
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    const fresh = await countNewContacts(ctx, org._id, sevenDaysAgo);
    const newLeadsCount = fresh.count;

    // ─── Hot Leads (top 8 by behavioral score, through the score index) ───
    const hotLeads = (await topScoredContacts(ctx, org._id, 0, 8)).map((c) => ({
      _id: c._id,
      name: c.primaryName,
      score: c.behavioralScore ?? 0,
      source: c.source,
      lastContactedAt: c.lastContactedAt,
    }));

    // ─── Recent Activity (last 10 events, enriched) ──────────────────────
    const rawActivity = await ctx.db
      .query("contactActivity")
      .withIndex("by_organizationId_timestamp", (q) =>
        q.eq("organizationId", org._id)
      )
      .order("desc")
      .take(10);

    const recentActivity = await Promise.all(
      rawActivity.map(async (a) => {
        const contact = await ctx.db.get(a.contactId);
        return {
          _id: a._id,
          activityType: a.activityType,
          timestamp: a.timestamp,
          contactName: contact?.organizationId === org._id ? contact.primaryName : "Unknown",
          contactId: a.contactId,
          metadata: a.metadata,
        };
      })
    );

    return {
      todayShowingsCount: todayShowings.length,
      activeTransactionCount: activeTransactions.length,
      pendingTransactionValue,
      pendingTransactionCount: pendingTransactions.length,
      newLeadsCount,
      newLeadsMore: fresh.more, // more than 4,000: shown "4,000+"
      upcomingShowings,
      hotLeads,
      recentActivity,
    };
  },
});
