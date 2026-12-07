import { internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { wentThrough } from "./lib/lastContacted";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_CONTACTS_FOR_REPORT = 10;

/**
 * Get all orgs eligible for weekly reports.
 * Must be active or trialing and have at least 10 contacts.
 */
export const getEligibleOrgs = internalQuery({
  args: {},
  handler: async (ctx) => {
    const allOrgs = await ctx.db.query("organizations").collect();

    const eligible = [];
    for (const org of allOrgs) {
      if (org.status !== "active" && org.status !== "trialing") continue;

      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", org._id)
        )
        .take(MIN_CONTACTS_FOR_REPORT);

      if (contacts.length >= MIN_CONTACTS_FOR_REPORT) {
        eligible.push(org);
      }
    }

    return eligible;
  },
});

/**
 * Aggregate stats for the past 7 days for a given org.
 */
export const getWeeklyStats = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const now = Date.now();
    const weekAgo = now - SEVEN_DAYS_MS;

    // New contacts this week
    const allContacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();
    const newContacts = allContacts.filter(
      (c) => c.createdAt >= weekAgo && !c.deletedAt
    ).length;

    // Hot leads (score > 70)
    const hotLeads = allContacts
      .filter(
        (c) =>
          !c.deletedAt &&
          c.behavioralScore !== undefined &&
          c.behavioralScore > 70
      )
      .sort((a, b) => (b.behavioralScore ?? 0) - (a.behavioralScore ?? 0))
      .slice(0, 5)
      .map((c) => ({ name: c.primaryName, score: c.behavioralScore ?? 0 }));

    // QR scans this week
    const recentActivity = await ctx.db
      .query("contactActivity")
      .withIndex("by_organizationId_timestamp", (q) =>
        q.eq("organizationId", args.organizationId).gte("timestamp", weekAgo)
      )
      .collect();
    const qrScans = recentActivity.filter(
      (a) => a.activityType === "qr_scan"
    ).length;

    // Upcoming transaction closing deadlines (next 14 days)
    const twoWeeksOut = now + 14 * 24 * 60 * 60 * 1000;
    const transactions = await ctx.db
      .query("transactions")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();
    const upcomingDeadlines = transactions
      .filter(
        (t): t is typeof t & { closingDate: number } =>
          (t.status === "active" || t.status === "pending") &&
          t.closingDate !== undefined &&
          t.closingDate >= now &&
          t.closingDate <= twoWeeksOut
      )
      .sort((a, b) => (a.closingDate ?? 0) - (b.closingDate ?? 0))
      .slice(0, 5)
      .map((t) => ({
        propertyAddress: t.propertyAddress,
        closingDate: t.closingDate,
      }));

    // Emails sent this week (only ones that went out, not failed or queued)
    const communications = await ctx.db
      .query("communications")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();
    const emailsSent = communications.filter(
      (c) =>
        c.channel === "email" &&
        c.direction === "outbound" &&
        wentThrough(c.status) &&
        c.createdAt >= weekAgo
    ).length;
    const smsSent = communications.filter(
      (c) =>
        c.channel === "sms" &&
        c.direction === "outbound" &&
        wentThrough(c.status) &&
        c.createdAt >= weekAgo
    ).length;

    return {
      newContacts,
      hotLeads,
      qrScans,
      upcomingDeadlines,
      emailsSent,
      smsSent,
    };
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
