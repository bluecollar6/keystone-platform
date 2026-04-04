import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getAuthenticatedPortalClient } from "./auth";

const criteriaValidator = v.object({
  minPrice: v.optional(v.number()),
  maxPrice: v.optional(v.number()),
  minBeds: v.optional(v.number()),
  maxBeds: v.optional(v.number()),
  minBaths: v.optional(v.number()),
  maxBaths: v.optional(v.number()),
  minSqft: v.optional(v.number()),
  maxSqft: v.optional(v.number()),
  propertyTypes: v.optional(v.array(v.string())),
  communities: v.optional(v.array(v.string())),
  zips: v.optional(v.array(v.string())),
  keywords: v.optional(v.string()),
});

const frequencyValidator = v.union(
  v.literal("instant"),
  v.literal("daily"),
  v.literal("weekly")
);

// ─── Portal client mutations ─────────────────────────────────────────────────

/**
 * Create a saved search for the authenticated portal client.
 */
export const create = mutation({
  args: {
    name: v.string(),
    criteria: criteriaValidator,
    alertFrequency: frequencyValidator,
  },
  handler: async (ctx, args) => {
    const { contact, org } = await getAuthenticatedPortalClient(ctx);

    return await ctx.db.insert("savedSearches", {
      organizationId: org._id,
      contactId: contact._id,
      name: args.name,
      criteria: args.criteria,
      alertFrequency: args.alertFrequency,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update a saved search.
 */
export const update = mutation({
  args: {
    id: v.id("savedSearches"),
    name: v.optional(v.string()),
    criteria: v.optional(criteriaValidator),
    alertFrequency: v.optional(frequencyValidator),
  },
  handler: async (ctx, args) => {
    const { contact } = await getAuthenticatedPortalClient(ctx);
    const search = await ctx.db.get(args.id);
    if (!search || search.contactId !== contact._id) {
      throw new Error("Saved search not found");
    }

    const { id: _id, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Delete a saved search.
 */
export const remove = mutation({
  args: { id: v.id("savedSearches") },
  handler: async (ctx, args) => {
    const { contact } = await getAuthenticatedPortalClient(ctx);
    const search = await ctx.db.get(args.id);
    if (!search || search.contactId !== contact._id) {
      throw new Error("Saved search not found");
    }

    await ctx.db.delete(args.id);
  },
});

/**
 * List saved searches for the authenticated portal client.
 */
export const listByClient = query({
  args: {},
  handler: async (ctx) => {
    const { contact } = await getAuthenticatedPortalClient(ctx);

    const searches = await ctx.db
      .query("savedSearches")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .collect();

    return searches.sort((a, b) => b.createdAt - a.createdAt);
  },
});

// ─── Dashboard queries (agent-side) ──────────────────────────────────────────

/**
 * List all saved searches in the org (for agent dashboard).
 */
export const listByOrg = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    return await ctx.db
      .query("savedSearches")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();
  },
});

/**
 * List saved searches for a specific contact (agent view).
 */
export const listByContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const searches = await ctx.db
      .query("savedSearches")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();

    return searches.filter((s) => s.organizationId === org._id);
  },
});
