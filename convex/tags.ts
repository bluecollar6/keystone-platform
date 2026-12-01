import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

/**
 * Pre-defined tags seeded for new organizations.
 */
export const PREDEFINED_TAGS = [
  "SOI",
  "Lead",
  "Open House",
  "Buyer",
  "Seller",
  "Investor",
  "Past Client",
] as const;

/**
 * List all unique tags in the organization with contact counts.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    // Build tag → count map
    const tagCounts = new Map<string, number>();
    for (const contact of contacts) {
      for (const tag of contact.tags ?? []) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }

    // Ensure predefined tags are always present
    for (const tag of PREDEFINED_TAGS) {
      if (!tagCounts.has(tag)) {
        tagCounts.set(tag, 0);
      }
    }

    return Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/**
 * Rename a tag across all contacts in the organization.
 */
export const rename = mutation({
  args: {
    oldName: v.string(),
    newName: v.string(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    if (args.oldName === args.newName) return { updated: 0 };

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    let updated = 0;
    for (const contact of contacts) {
      const tags = contact.tags ?? [];
      if (tags.includes(args.oldName)) {
        const newTags = tags.map((t) =>
          t === args.oldName ? args.newName : t
        );
        // Deduplicate in case newName already exists
        await ctx.db.patch(contact._id, {
          tags: [...new Set(newTags)],
        });
        updated++;
      }
    }

    return { updated };
  },
});

/**
 * Delete a tag from all contacts, optionally reassigning to another tag.
 */
export const remove = mutation({
  args: {
    tagName: v.string(),
    reassignTo: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    let updated = 0;
    for (const contact of contacts) {
      const tags = contact.tags ?? [];
      if (tags.includes(args.tagName)) {
        const newTags = tags.filter((t) => t !== args.tagName);
        if (args.reassignTo && !newTags.includes(args.reassignTo)) {
          newTags.push(args.reassignTo);
        }
        await ctx.db.patch(contact._id, { tags: newTags });
        updated++;
      }
    }

    return { updated };
  },
});
