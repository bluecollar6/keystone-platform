import {
  query,
  mutation,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

const providerValidator = v.union(v.literal("gmail"), v.literal("outlook"));
const syncModeValidator = v.union(
  v.literal("all"),
  v.literal("contacts_only")
);

/**
 * List email sync accounts for the current org.
 */
export const listAccounts = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const accounts = await ctx.db
      .query("emailSyncAccounts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .take(100);

    return accounts.map(({ accessToken: _accessToken, refreshToken: _refreshToken, ...account }) => account);
  },
});

/**
 * Connect an email sync account (stores OAuth tokens).
 */
export const connectAccount = mutation({
  args: {
    userId: v.id("users"),
    provider: providerValidator,
    emailAddress: v.string(),
    accessToken: v.optional(v.string()),
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
    syncMode: v.optional(syncModeValidator),
  },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);

    const user = await ctx.db.get(args.userId);
    if (!user || user.organizationId !== org._id || user.clerkUserId !== identity.subject) {
      throw new Error("User not found");
    }

    // Check if already connected for this user + provider
    const existing = await ctx.db
      .query("emailSyncAccounts")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .collect();

    const match = existing.find(
      (a) =>
        a.provider === args.provider && a.organizationId === org._id
    );

    if (match) {
      await ctx.db.patch(match._id, {
        emailAddress: args.emailAddress,
        accessToken: args.accessToken,
        refreshToken: args.refreshToken,
        tokenExpiresAt: args.tokenExpiresAt,
        isConnected: true,
        syncEnabled: true,
        syncMode: args.syncMode ?? "contacts_only",
        connectedAt: Date.now(),
      });
      return match._id;
    }

    return await ctx.db.insert("emailSyncAccounts", {
      organizationId: org._id,
      userId: args.userId,
      provider: args.provider,
      emailAddress: args.emailAddress,
      accessToken: args.accessToken,
      refreshToken: args.refreshToken,
      tokenExpiresAt: args.tokenExpiresAt,
      isConnected: true,
      syncEnabled: true,
      syncMode: args.syncMode ?? "contacts_only",
      connectedAt: Date.now(),
    });
  },
});

/**
 * Disconnect an email sync account.
 */
export const disconnectAccount = mutation({
  args: { id: v.id("emailSyncAccounts") },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const account = await ctx.db.get(args.id);
    if (!account || account.organizationId !== org._id) {
      throw new Error("Account not found");
    }
    const user = await ctx.db.get(account.userId);
    if (!user || user.clerkUserId !== identity.subject) throw new Error("Account not found");
    await ctx.db.patch(args.id, {
      isConnected: false,
      syncEnabled: false,
      accessToken: undefined,
      refreshToken: undefined,
    });
  },
});

/**
 * Toggle sync on/off for an account.
 */
export const toggleSync = mutation({
  args: { id: v.id("emailSyncAccounts") },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const account = await ctx.db.get(args.id);
    if (!account || account.organizationId !== org._id) {
      throw new Error("Account not found");
    }
    if (!account.isConnected) {
      throw new Error("Account is not connected");
    }
    const user = await ctx.db.get(account.userId);
    if (!user || user.clerkUserId !== identity.subject) throw new Error("Account not found");
    await ctx.db.patch(args.id, { syncEnabled: !account.syncEnabled });
    return { syncEnabled: !account.syncEnabled };
  },
});

/**
 * Update sync mode (all vs contacts_only).
 */
export const updateSyncMode = mutation({
  args: {
    id: v.id("emailSyncAccounts"),
    syncMode: syncModeValidator,
  },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const account = await ctx.db.get(args.id);
    if (!account || account.organizationId !== org._id) {
      throw new Error("Account not found");
    }
    const user = await ctx.db.get(account.userId);
    if (!user || user.clerkUserId !== identity.subject) throw new Error("Account not found");
    await ctx.db.patch(args.id, { syncMode: args.syncMode });
  },
});

// ─── Internal (for cron sync) ────────────────────────────────────────

/**
 * Get all connected and sync-enabled accounts.
 */
export const getActiveAccounts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.db
      .query("emailSyncAccounts")
      .collect();

    return accounts.filter((a) => a.isConnected && a.syncEnabled);
  },
});

/**
 * Update last sync timestamp and cursor.
 */
export const updateSyncState = internalMutation({
  args: {
    id: v.id("emailSyncAccounts"),
    lastSyncAt: v.number(),
    lastSyncCursor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      lastSyncAt: args.lastSyncAt,
      lastSyncCursor: args.lastSyncCursor,
    });
  },
});
