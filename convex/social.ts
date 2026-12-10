import {
  query,
  mutation,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

const platformValidator = v.union(
  v.literal("facebook"),
  v.literal("instagram"),
  v.literal("linkedin")
);

const statusValidator = v.union(
  v.literal("draft"),
  v.literal("scheduled"),
  v.literal("publishing"),
  v.literal("published"),
  v.literal("failed")
);

// ─── Social Posts ────────────────────────────────────────────────────

/**
 * Create a new social post.
 */
export const createPost = mutation({
  args: {
    content: v.string(),
    platforms: v.array(platformValidator),
    imageUrls: v.optional(v.array(v.string())),
    scheduledAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    const status = args.scheduledAt ? "scheduled" : "draft";

    return await ctx.db.insert("socialPosts", {
      organizationId: org._id,
      content: args.content,
      platforms: args.platforms,
      imageUrls: args.imageUrls,
      scheduledAt: args.scheduledAt,
      status,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update a social post (only drafts and scheduled).
 */
export const updatePost = mutation({
  args: {
    id: v.id("socialPosts"),
    content: v.optional(v.string()),
    platforms: v.optional(v.array(platformValidator)),
    imageUrls: v.optional(v.array(v.string())),
    scheduledAt: v.optional(v.number()),
    status: v.optional(statusValidator),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const post = await ctx.db.get(args.id);
    if (!post || post.organizationId !== org._id) {
      throw new Error("Post not found");
    }
    if (post.status === "published") {
      throw new Error("Cannot edit a published post");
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
 * Delete a social post (only drafts and scheduled).
 */
export const deletePost = mutation({
  args: { id: v.id("socialPosts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const post = await ctx.db.get(args.id);
    if (!post || post.organizationId !== org._id) {
      throw new Error("Post not found");
    }
    if (post.status === "published" || post.status === "publishing") {
      throw new Error("Cannot delete a published or publishing post");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * List social posts for the current org.
 */
export const listPosts = query({
  args: {
    status: v.optional(statusValidator),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let posts = await ctx.db
      .query("socialPosts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    if (args.status) {
      posts = posts.filter((p) => p.status === args.status);
    }

    // Sort by scheduled date or creation date (newest first)
    posts.sort((a, b) => {
      const dateA = a.scheduledAt ?? a.createdAt;
      const dateB = b.scheduledAt ?? b.createdAt;
      return dateB - dateA;
    });

    return posts;
  },
});

/**
 * Retry a failed post.
 */
export const retryPost = mutation({
  args: { id: v.id("socialPosts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const post = await ctx.db.get(args.id);
    if (!post || post.organizationId !== org._id) {
      throw new Error("Post not found");
    }
    if (post.status !== "failed") {
      throw new Error("Only failed posts can be retried");
    }
    await ctx.db.patch(args.id, {
      status: "scheduled",
      scheduledAt: Date.now(),
      errorMessage: undefined,
    });
  },
});

// ─── Social Account Connections ──────────────────────────────────────

/**
 * The workspace's connected social accounts: only what the Social screen shows, never a token or the account's own id.
 */
export const listAccounts = query({
  args: {},
  returns: v.array(v.object({ _id: v.id("socialAccounts"), platform: platformValidator, accountName: v.string(), isConnected: v.boolean() })),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const accounts = await ctx.db
      .query("socialAccounts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(100);
    return accounts.map(({ _id, platform, accountName, isConnected }) => ({ _id, platform, accountName, isConnected }));
  },
});

/**
 * Connecting a social account, refused: nothing here can check with Facebook, Instagram or LinkedIn that the account is
 * theirs, so nothing is saved as connected. The real sign-in saves it from the server, never from what a browser sends.
 */
export const connectAccount = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await getWritableOrg(ctx, "admin");
    throw new Error("Connecting a social account is not available yet. Nothing was saved.");
  },
});

/**
 * Disconnect a social account.
 */
export const disconnectAccount = mutation({
  args: { id: v.id("socialAccounts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const account = await ctx.db.get(args.id);
    if (!account || account.organizationId !== org._id) {
      throw new Error("Account not found");
    }
    await ctx.db.patch(args.id, {
      isConnected: false,
      accessToken: undefined,
      refreshToken: undefined,
    });
  },
});

// ─── Internal (for cron/actions) ─────────────────────────────────────

/**
 * Get due scheduled posts for publishing.
 */
export const getDueScheduledPosts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const posts = await ctx.db
      .query("socialPosts")
      .withIndex("by_status", (q) => q.eq("status", "scheduled"))
      .collect();

    return posts.filter(
      (p) => p.scheduledAt && p.scheduledAt <= now
    );
  },
});

/**
 * Update post status after publishing attempt.
 */
export const updatePostStatus = internalMutation({
  args: {
    id: v.id("socialPosts"),
    status: statusValidator,
    publishedAt: v.optional(v.number()),
    errorMessage: v.optional(v.string()),
    platformResults: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const { id, ...patch } = args;
    await ctx.db.patch(id, patch);
  },
});
