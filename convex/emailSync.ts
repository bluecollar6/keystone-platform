import {
  query,
  mutation,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";

const providerValidator = v.union(v.literal("gmail"), v.literal("outlook"));
const syncModeValidator = v.union(
  v.literal("all"),
  v.literal("contacts_only")
);

/**
 * The signed-in person's own connected mailboxes: a teammate's address is not theirs to see. Only what a screen would
 * show, never a token or the place a sync has got to.
 */
export const listAccounts = query({
  args: {},
  returns: v.array(
    v.object({ _id: v.id("emailSyncAccounts"), provider: providerValidator, emailAddress: v.string(), isConnected: v.boolean(), syncEnabled: v.boolean() }),
  ),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const user = await getOrgUser(ctx, org._id, identity.subject);
    if (!user) return [];
    const accounts = await ctx.db
      .query("emailSyncAccounts")
      .withIndex("by_userId", (q) => q.eq("userId", user._id))
      .take(100);
    return accounts
      .filter((account) => account.organizationId === org._id)
      .map(({ _id, provider, emailAddress, isConnected, syncEnabled }) => ({ _id, provider, emailAddress, isConnected, syncEnabled }));
  },
});

/**
 * Connecting Gmail or Outlook, refused: nothing here can check with Google or Microsoft that the mailbox is the
 * person's own, so nothing is saved as connected. The real sign-in saves it from the server, never from what a browser sends.
 */
export const connectAccount = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await getWritableOrg(ctx);
    throw new Error("Connecting an email account is not available yet. Nothing was saved.");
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
