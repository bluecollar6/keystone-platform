import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

/**
 * List blog posts for the current org (dashboard).
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .collect();
  },
});

/**
 * List published blog posts for an org (public portal).
 */
export const listPublished = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const posts = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .order("desc")
      .collect();
    return posts.filter((p) => p.isPublished);
  },
});

/**
 * Get a single published blog post by slug (public portal).
 */
export const getBySlug = query({
  args: { organizationId: v.id("organizations"), slug: v.string() },
  handler: async (ctx, args) => {
    const posts = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();
    return posts.find((p) => p.slug === args.slug && p.isPublished) ?? null;
  },
});

/**
 * Create a blog post (dashboard).
 */
export const create = mutation({
  args: {
    title: v.string(),
    slug: v.string(),
    content: v.string(),
    featuredImageUrl: v.optional(v.string()),
    isPublished: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const now = Date.now();
    return await ctx.db.insert("blogPosts", {
      organizationId: org._id,
      title: args.title,
      slug: args.slug,
      content: args.content,
      featuredImageUrl: args.featuredImageUrl,
      isPublished: args.isPublished,
      publishedAt: args.isPublished ? now : undefined,
      createdAt: now,
    });
  },
});
