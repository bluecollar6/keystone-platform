import { query, mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { alreadyAttached } from "./personalize";

/**
 * A stored file named by the browser, as a deal document: it must be a real
 * upload that belongs to nothing yet, so no one can record another workspace's
 * photo, logo or film as their own document (and later have it deleted with it).
 */
async function looseUpload(ctx: MutationCtx, storageId: string): Promise<Id<"_storage">> {
  const id = ctx.db.system.normalizeId("_storage", storageId);
  if (!id) throw new Error("That is not an uploaded file");
  if (!(await ctx.db.system.get("_storage", id))) throw new Error("The file did not finish uploading");
  if (await alreadyAttached(ctx, id)) throw new Error("That file is already in use");
  return id;
}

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
    const { org } = await getWritableOrg(ctx);

    // Verify transaction belongs to this org
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }
    const storageId = args.storageId === undefined ? undefined : await looseUpload(ctx, args.storageId);

    return await ctx.db.insert("transactionDocuments", {
      organizationId: org._id,
      transactionId: args.transactionId,
      name: args.name,
      url: args.url,
      storageId,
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
    const { org } = await getWritableOrg(ctx);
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
    const { org } = await getWritableOrg(ctx);
    const doc = await ctx.db.get(args.id);
    if (!doc || doc.organizationId !== org._id) {
      throw new Error("Document not found");
    }
    await ctx.db.delete(args.id);
    // Its uploaded file goes too, unless something else still uses it. A video is never deleted here:
    // a property's phone reel cannot be looked up (see alreadyAttached), and deal documents are not videos.
    const fileId = doc.storageId === undefined ? null : ctx.db.system.normalizeId("_storage", doc.storageId);
    if (fileId) {
      const file = await ctx.db.system.get("_storage", fileId);
      if (file && !/^video\//.test(file.contentType ?? "") && !(await alreadyAttached(ctx, fileId))) {
        await ctx.storage.delete(fileId);
      }
    }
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

    // An uploaded document opens from its own stored file, never from an address the browser sent with it.
    // A document that is only a link keeps the link the agent typed.
    const withUrls = await Promise.all(
      docs.map(async (doc) => {
        const fileId = doc.storageId === undefined ? null : ctx.db.system.normalizeId("_storage", doc.storageId);
        const stored = fileId ? await ctx.storage.getUrl(fileId) : null;
        return stored ? { ...doc, url: stored } : doc;
      }),
    );
    return withUrls.sort((a, b) => b.uploadedAt - a.uploadedAt);
  },
});

/**
 * Generate an upload URL for Convex file storage.
 */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await getWritableOrg(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});
