import { query, mutation, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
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

/** The newest posts read for the public list, drafts included, so a long blog never makes one visit read everything. */
const PUBLIC_POSTS_READ = 50;
/** Posts sharing one address read to find the published one. */
const SAME_SLUG_READ = 10;
/** The start of a post that its first line on the list is taken from, and how much of that line is shown. */
const EXCERPT_FROM = 5_000;
const EXCERPT_MAX = 200;

/** Whether a workspace's posts may be read by the public: it exists and is not canceled. */
async function blogOpen(ctx: QueryCtx, organizationId: Id<"organizations">): Promise<boolean> {
  const org = await ctx.db.get(organizationId);
  return org !== null && org.status !== "canceled";
}

/** The first words of a post without its formatting. A tag cut off at the end of what is read is dropped too. */
function excerptOf(content: string): string {
  return content.slice(0, EXCERPT_FROM).replace(/<[^<>]*(>|$)/g, "").slice(0, EXCERPT_MAX).trim();
}

/** The public blog list, newest first: what the list prints and nothing else. Anyone can call this. */
export const listPublished = query({
  args: { organizationId: v.id("organizations") },
  returns: v.array(
    v.object({
      _id: v.id("blogPosts"),
      title: v.string(),
      slug: v.string(),
      excerpt: v.string(),
      featuredImageUrl: v.optional(v.string()),
      publishedAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await blogOpen(ctx, args.organizationId))) return [];
    const posts = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", args.organizationId))
      .order("desc")
      .take(PUBLIC_POSTS_READ);
    return posts
      .filter((post) => post.isPublished)
      .map(({ _id, title, slug, content, featuredImageUrl, publishedAt }) => ({
        _id, title, slug, excerpt: excerptOf(content), featuredImageUrl, publishedAt,
      }));
  },
});

/** One published post by its address: what the post's page prints and nothing else. Anyone can call this. */
export const getBySlug = query({
  args: { organizationId: v.id("organizations"), slug: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      title: v.string(),
      content: v.string(),
      featuredImageUrl: v.optional(v.string()),
      publishedAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await blogOpen(ctx, args.organizationId))) return null;
    const posts = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId_slug", (q) => q.eq("organizationId", args.organizationId).eq("slug", args.slug))
      .take(SAME_SLUG_READ);
    const post = posts.find((one) => one.isPublished);
    if (!post) return null;
    return { title: post.title, content: post.content, featuredImageUrl: post.featuredImageUrl, publishedAt: post.publishedAt };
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
    // The blog is part of the website, which "Can edit" cannot change (lib/team.ts ACCESS_CHOICES).
    const { org } = await getWritableOrg(ctx, "admin");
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
