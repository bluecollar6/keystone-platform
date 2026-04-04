import { internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Feature Flags CRUD — separate from the evaluation utility in featureFlags.ts.
 * Used by the platform admin UI to manage flags.
 * All functions are internal — only callable from server-side code.
 */

const scopeValidator = v.union(
  v.literal("global"),
  v.literal("tier"),
  v.literal("org"),
  v.literal("percentage")
);

const tierValidator = v.union(
  v.literal("solo"),
  v.literal("team"),
  v.literal("brokerage")
);

// ─── List all flags ─────────────────────────────────────────────────────────

export const list = internalQuery({
  args: {},
  handler: async (ctx) => {
    const flags = await ctx.db.query("featureFlags").collect();
    flags.sort((a, b) => a.name.localeCompare(b.name));
    return flags;
  },
});

// ─── Get a single flag by ID ────────────────────────────────────────────────

export const get = internalQuery({
  args: { id: v.id("featureFlags") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// ─── Create a flag ──────────────────────────────────────────────────────────

export const create = internalMutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    isEnabled: v.boolean(),
    scope: scopeValidator,
    tiers: v.optional(v.array(tierValidator)),
    orgIds: v.optional(v.array(v.id("organizations"))),
    percentage: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Check for duplicate name
    const existing = await ctx.db
      .query("featureFlags")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .unique();

    if (existing) {
      throw new Error(`Feature flag "${args.name}" already exists`);
    }

    return await ctx.db.insert("featureFlags", {
      name: args.name,
      description: args.description,
      isEnabled: args.isEnabled,
      scope: args.scope,
      tiers: args.tiers,
      orgIds: args.orgIds,
      percentage: args.percentage,
    });
  },
});

// ─── Update a flag ──────────────────────────────────────────────────────────

export const update = internalMutation({
  args: {
    id: v.id("featureFlags"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    isEnabled: v.optional(v.boolean()),
    scope: v.optional(scopeValidator),
    tiers: v.optional(v.array(tierValidator)),
    orgIds: v.optional(v.array(v.id("organizations"))),
    percentage: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const flag = await ctx.db.get(args.id);
    if (!flag) throw new Error("Feature flag not found");

    // If name is changing, check for duplicates
    if (args.name && args.name !== flag.name) {
      const name = args.name;
      const existing = await ctx.db
        .query("featureFlags")
        .withIndex("by_name", (q) => q.eq("name", name))
        .unique();
      if (existing) {
        throw new Error(`Feature flag "${args.name}" already exists`);
      }
    }

    const { id: _id, ...updates } = args;
    // Remove undefined fields
    const cleanUpdates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) {
        cleanUpdates[key] = value;
      }
    }

    await ctx.db.patch(args.id, cleanUpdates);
  },
});

// ─── Toggle enabled/disabled ────────────────────────────────────────────────

export const toggle = internalMutation({
  args: { id: v.id("featureFlags") },
  handler: async (ctx, args) => {
    const flag = await ctx.db.get(args.id);
    if (!flag) throw new Error("Feature flag not found");
    await ctx.db.patch(args.id, { isEnabled: !flag.isEnabled });
  },
});

// ─── Delete a flag ──────────────────────────────────────────────────────────

export const remove = internalMutation({
  args: { id: v.id("featureFlags") },
  handler: async (ctx, args) => {
    const flag = await ctx.db.get(args.id);
    if (!flag) throw new Error("Feature flag not found");
    await ctx.db.delete(args.id);
  },
});
