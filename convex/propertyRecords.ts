import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

/**
 * Store a property record from LEEPA lookup.
 */
export const storeRecord = mutation({
  args: {
    parcelId: v.string(),
    ownerName: v.optional(v.string()),
    mailingAddress: v.optional(v.string()),
    propertyAddress: v.string(),
    subdivision: v.optional(v.string()),
    assessedValue: v.optional(v.number()),
    marketValue: v.optional(v.number()),
    yearBuilt: v.optional(v.number()),
    landUse: v.optional(v.string()),
    acreage: v.optional(v.number()),
    rawData: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    // Check for existing record by parcelId
    const existing = await ctx.db
      .query("propertyRecords")
      .withIndex("by_parcelId", (q) => q.eq("parcelId", args.parcelId))
      .first();

    if (existing && existing.organizationId === org._id) {
      await ctx.db.patch(existing._id, {
        ...args,
        lastFetchedAt: Date.now(),
      });
      return existing._id;
    }

    return await ctx.db.insert("propertyRecords", {
      organizationId: org._id,
      ...args,
      lastFetchedAt: Date.now(),
    });
  },
});

/**
 * Store multiple property records (bulk lookup).
 */
export const storeBulkRecords = mutation({
  args: {
    records: v.array(
      v.object({
        parcelId: v.string(),
        ownerName: v.optional(v.string()),
        mailingAddress: v.optional(v.string()),
        propertyAddress: v.string(),
        subdivision: v.optional(v.string()),
        assessedValue: v.optional(v.number()),
        marketValue: v.optional(v.number()),
        yearBuilt: v.optional(v.number()),
        landUse: v.optional(v.string()),
        acreage: v.optional(v.number()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const ids = [];

    for (const record of args.records) {
      const existing = await ctx.db
        .query("propertyRecords")
        .withIndex("by_parcelId", (q) => q.eq("parcelId", record.parcelId))
        .first();

      if (existing && existing.organizationId === org._id) {
        await ctx.db.patch(existing._id, {
          ...record,
          lastFetchedAt: Date.now(),
        });
        ids.push(existing._id);
      } else {
        const id = await ctx.db.insert("propertyRecords", {
          organizationId: org._id,
          ...record,
          lastFetchedAt: Date.now(),
        });
        ids.push(id);
      }
    }

    return ids;
  },
});

/**
 * List property records for the current org.
 */
export const list = query({
  args: {
    subdivision: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let records;
    if (args.subdivision) {
      records = await ctx.db
        .query("propertyRecords")
        .withIndex("by_subdivision", (q) =>
          q.eq("subdivision", args.subdivision)
        )
        .collect();
      records = records.filter((r) => r.organizationId === org._id);
    } else {
      records = await ctx.db
        .query("propertyRecords")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", org._id)
        )
        .collect();
    }

    return records.sort((a, b) => b.lastFetchedAt - a.lastFetchedAt);
  },
});

/**
 * Get a single property record.
 */
export const get = query({
  args: { id: v.id("propertyRecords") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const record = await ctx.db.get(args.id);
    if (!record || record.organizationId !== org._id) {
      return null;
    }
    return record;
  },
});

/**
 * Delete a property record.
 */
export const remove = mutation({
  args: { id: v.id("propertyRecords") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const record = await ctx.db.get(args.id);
    if (!record || record.organizationId !== org._id) {
      throw new Error("Record not found");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * Internal: refresh stale community records (monthly cron).
 */
export const getStaleSubdivisions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

    const records = await ctx.db
      .query("propertyRecords")
      .collect();

    // Get unique subdivisions with stale records
    const staleSubdivisions = new Set<string>();
    for (const record of records) {
      if (
        record.subdivision &&
        record.lastFetchedAt < thirtyDaysAgo
      ) {
        staleSubdivisions.add(record.subdivision);
      }
    }

    return Array.from(staleSubdivisions);
  },
});
