import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { getAuthenticatedOrg } from "./auth";
import {
  MAX_PROPERTIES_SUMMED,
  MAX_SPEND_MONTHS,
  MAX_STYLE_ROWS,
  SPEND_MONTH,
  SPEND_RECORDED_FROM,
  roundUsd,
  spendMonth,
} from "./lib/assistantSpend";
import { LISTING_IMPORT_ESTIMATE_USD } from "./lib/propertyStages";

/**
 * Add one listing import's cost to this month's total for the caller's
 * workspace. The workspace comes from the sign-in, never from the arguments.
 * The money is already spent by now, and the import checked the caller's role
 * before spending it, so any member's import is counted.
 */
export const recordListingImport = internalMutation({
  args: { costUsd: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    if (!Number.isFinite(args.costUsd) || args.costUsd < 0) return null;
    const now = Date.now();
    const month = spendMonth(now);
    const row = await ctx.db
      .query("assistantSpend")
      .withIndex("by_organizationId_and_kind_and_month", (q) =>
        q.eq("organizationId", org._id).eq("kind", "listing_import").eq("month", month),
      )
      .unique();
    if (row) {
      await ctx.db.patch(row._id, { usd: roundUsd(row.usd + args.costUsd), count: row.count + 1, updatedAt: now });
    } else {
      await ctx.db.insert("assistantSpend", {
        organizationId: org._id,
        kind: "listing_import",
        month,
        usd: roundUsd(args.costUsd),
        count: 1,
        updatedAt: now,
      });
    }
    return null;
  },
});

/**
 * Everything the assistant has cost this workspace that is recorded: listing
 * imports this month and all time, copying a flyer or matching a look (kept
 * per person, all time), and the photo reading, descriptions and social posts
 * on its properties (each property's running total, with no dates). Archived
 * and closed properties are included; a deleted property's spend is gone,
 * because Delete for good removes the row. Only the newest
 * MAX_PROPERTIES_SUMMED properties are added up, and `capped` says when there
 * are more. The browser sends its current month, because a query may not read
 * the clock. Any member may read it.
 */
export const summary = query({
  args: { month: v.string() },
  returns: v.object({
    imports: v.object({ monthUsd: v.number(), monthCount: v.number(), allUsd: v.number(), allCount: v.number() }),
    designUsd: v.number(),
    properties: v.object({ usd: v.number(), withSpend: v.number(), capped: v.boolean() }),
    altogetherUsd: v.number(),
    importEstimateUsd: v.number(),
    recordedFrom: v.union(v.number(), v.null()),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    if (!SPEND_MONTH.test(args.month)) throw new Error("Invalid month");

    const thisMonth = await ctx.db
      .query("assistantSpend")
      .withIndex("by_organizationId_and_kind_and_month", (q) =>
        q.eq("organizationId", org._id).eq("kind", "listing_import").eq("month", args.month),
      )
      .unique();
    const months = await ctx.db
      .query("assistantSpend")
      .withIndex("by_organizationId_and_kind_and_month", (q) => q.eq("organizationId", org._id).eq("kind", "listing_import"))
      .take(MAX_SPEND_MONTHS);
    let allUsd = 0;
    let allCount = 0;
    for (const month of months) {
      allUsd += month.usd;
      allCount += month.count;
    }

    const styles = await ctx.db
      .query("agentStyles")
      .withIndex("by_organizationId_and_clerkUserId", (q) => q.eq("organizationId", org._id))
      .take(MAX_STYLE_ROWS);
    let designUsd = 0;
    for (const style of styles) designUsd += style.lookSpendUsd ?? 0;

    // The newest properties, archived and closed ones too; one more than the bound, to know when there are more.
    const rows = await ctx.db
      .query("properties")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(MAX_PROPERTIES_SUMMED + 1);
    let propertiesUsd = 0;
    let withSpend = 0;
    for (const property of rows.slice(0, MAX_PROPERTIES_SUMMED)) {
      const spent = property.aiSpendUsd ?? 0;
      propertiesUsd += spent;
      if (spent > 0) withSpend += 1;
    }

    return {
      imports: {
        monthUsd: roundUsd(thisMonth?.usd ?? 0),
        monthCount: thisMonth?.count ?? 0,
        allUsd: roundUsd(allUsd),
        allCount,
      },
      designUsd: roundUsd(designUsd),
      properties: { usd: roundUsd(propertiesUsd), withSpend, capped: rows.length > MAX_PROPERTIES_SUMMED },
      altogetherUsd: roundUsd(allUsd + designUsd + propertiesUsd),
      importEstimateUsd: LISTING_IMPORT_ESTIMATE_USD,
      recordedFrom: org.createdAt < SPEND_RECORDED_FROM ? SPEND_RECORDED_FROM : null,
    };
  },
});
