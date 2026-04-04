import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

const filtersValidator = v.object({
  tags: v.optional(v.array(v.string())),
  minScore: v.optional(v.number()),
  maxScore: v.optional(v.number()),
  sources: v.optional(v.array(v.string())),
  lastActivityDays: v.optional(v.number()),
  hasEmail: v.optional(v.boolean()),
  hasPhone: v.optional(v.boolean()),
});

/**
 * Create an audience segment.
 */
export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    filters: filtersValidator,
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    // Calculate match count
    const matchCount = await countMatches(ctx, org._id, args.filters);

    return await ctx.db.insert("audienceSegments", {
      organizationId: org._id,
      name: args.name,
      description: args.description,
      filters: args.filters,
      matchCount,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update an audience segment.
 */
export const update = mutation({
  args: {
    id: v.id("audienceSegments"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    filters: v.optional(filtersValidator),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const segment = await ctx.db.get(args.id);
    if (!segment || segment.organizationId !== org._id) {
      throw new Error("Segment not found");
    }

    const patch: Record<string, unknown> = {};
    if (args.name !== undefined) patch.name = args.name;
    if (args.description !== undefined) patch.description = args.description;
    if (args.filters !== undefined) {
      patch.filters = args.filters;
      patch.matchCount = await countMatches(ctx, org._id, args.filters);
    }

    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Delete an audience segment.
 */
export const remove = mutation({
  args: { id: v.id("audienceSegments") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const segment = await ctx.db.get(args.id);
    if (!segment || segment.organizationId !== org._id) {
      throw new Error("Segment not found");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * List audience segments for the current org.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const segments = await ctx.db
      .query("audienceSegments")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    return segments.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Preview matching contacts for a filter set.
 */
export const previewMatches = query({
  args: {
    filters: filtersValidator,
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const contacts = await getMatchingContacts(ctx, org._id, args.filters);

    return {
      count: contacts.length,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      sample: contacts.slice(0, 10).map((c: any) => ({
        _id: c._id,
        primaryName: c.primaryName,
        primaryEmail: c.primaryEmail,
        primaryPhone: c.primaryPhone,
        behavioralScore: c.behavioralScore,
        tags: c.tags,
      })),
    };
  },
});

/**
 * Get contacts matching a segment for export.
 */
export const getExportContacts = query({
  args: {
    segmentId: v.id("audienceSegments"),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const segment = await ctx.db.get(args.segmentId);
    if (!segment || segment.organizationId !== org._id) {
      throw new Error("Segment not found");
    }

    const contacts = await getMatchingContacts(ctx, org._id, segment.filters);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return contacts.map((c: any) => ({
      email: c.primaryEmail ?? "",
      phone: c.primaryPhone ?? "",
      firstName: c.primaryName.split(" ")[0] ?? "",
      lastName: c.primaryName.split(" ").slice(1).join(" ") ?? "",
      city: c.mailingAddress?.city ?? "",
      state: c.mailingAddress?.state ?? "",
      zip: c.mailingAddress?.zip ?? "",
      country: "US",
    }));
  },
});

/**
 * Mark segment as exported and update timestamp.
 */
export const markExported = mutation({
  args: { id: v.id("audienceSegments") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const segment = await ctx.db.get(args.id);
    if (!segment || segment.organizationId !== org._id) {
      throw new Error("Segment not found");
    }
    await ctx.db.patch(args.id, { lastExportedAt: Date.now() });
  },
});

// ─── Helpers ──────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getMatchingContacts(ctx: any, orgId: any, filters: any) {
  let contacts = await ctx.db
    .query("contacts")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .withIndex("by_organizationId", (q: any) => q.eq("organizationId", orgId))
    .collect();

  // Exclude soft-deleted
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  contacts = contacts.filter((c: any) => !c.deletedAt);

  // Apply filters
  if (filters.tags && filters.tags.length > 0) {
    const tags = filters.tags;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contacts = contacts.filter((c: any) =>
      tags.some((tag: string) => c.tags?.includes(tag))
    );
  }

  if (filters.minScore !== undefined) {
    const minScore = filters.minScore;
    contacts = contacts.filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (c: any) => (c.behavioralScore ?? 0) >= minScore
    );
  }

  if (filters.maxScore !== undefined) {
    const maxScore = filters.maxScore;
    contacts = contacts.filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (c: any) => (c.behavioralScore ?? 0) <= maxScore
    );
  }

  if (filters.sources && filters.sources.length > 0) {
    const sources = filters.sources;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contacts = contacts.filter((c: any) =>
      sources.includes(c.source ?? "")
    );
  }

  if (filters.lastActivityDays !== undefined) {
    const cutoff = Date.now() - filters.lastActivityDays * 24 * 60 * 60 * 1000;
    contacts = contacts.filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (c: any) => (c.lastContactedAt ?? c.createdAt) >= cutoff
    );
  }

  if (filters.hasEmail) {
    contacts = contacts.filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (c: any) => c.primaryEmail && c.primaryEmail.length > 0
    );
  }

  if (filters.hasPhone) {
    contacts = contacts.filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (c: any) => c.primaryPhone && c.primaryPhone.length > 0
    );
  }

  return contacts;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function countMatches(ctx: any, orgId: any, filters: any) {
  const contacts = await getMatchingContacts(ctx, orgId, filters);
  return contacts.length;
}
