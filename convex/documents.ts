import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

const categoryValidator = v.union(
  v.literal("contract"),
  v.literal("disclosure"),
  v.literal("hoa"),
  v.literal("financing"),
  v.literal("title"),
  v.literal("insurance"),
  v.literal("inspection"),
  v.literal("other")
);

/**
 * Create a document record linked to a transaction.
 */
export const create = mutation({
  args: {
    transactionId: v.id("transactions"),
    name: v.string(),
    url: v.string(),
    storageId: v.optional(v.string()),
    category: categoryValidator,
    externalSignUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    // Verify transaction belongs to this org
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    return await ctx.db.insert("transactionDocuments", {
      organizationId: org._id,
      transactionId: args.transactionId,
      name: args.name,
      url: args.url,
      storageId: args.storageId,
      category: args.category,
      externalSignUrl: args.externalSignUrl,
      uploadedAt: Date.now(),
    });
  },
});

/**
 * Update a document record.
 */
export const update = mutation({
  args: {
    id: v.id("transactionDocuments"),
    name: v.optional(v.string()),
    category: v.optional(categoryValidator),
    externalSignUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const doc = await ctx.db.get(args.id);
    if (!doc || doc.organizationId !== org._id) {
      throw new Error("Document not found");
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
 * Delete a document.
 */
export const remove = mutation({
  args: { id: v.id("transactionDocuments") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const doc = await ctx.db.get(args.id);
    if (!doc || doc.organizationId !== org._id) {
      throw new Error("Document not found");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * List documents for a transaction.
 */
export const listByTransaction = query({
  args: { transactionId: v.id("transactions") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      return [];
    }

    const docs = await ctx.db
      .query("transactionDocuments")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();

    return docs.sort((a, b) => b.uploadedAt - a.uploadedAt);
  },
});

/**
 * Generate an upload URL for Convex file storage.
 */
export const generateUploadUrl = mutation({
  handler: async (ctx) => {
    await getAuthenticatedOrg(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});
