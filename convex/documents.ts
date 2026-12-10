import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { findDeal, ownedDeal } from "./lib/dealRecords";
import { cleanDocumentName, cleanLink, dealLink, DEAL_MESSAGES, DOCUMENTS_MAX } from "./lib/deals";
import { alreadyAttached } from "./personalize";

/**
 * A stored file named by the browser, as a deal document: it must be a real
 * upload that belongs to nothing yet, so no one can record another workspace's
 * photo, logo or film as their own document (and later have it deleted with it).
 */
async function looseUpload(ctx: MutationCtx, storageId: string): Promise<Id<"_storage">> {
  const id = ctx.db.system.normalizeId("_storage", storageId);
  if (!id) throw new Error("That is not an uploaded file");
  const file = await ctx.db.system.get("_storage", id);
  if (!file) throw new Error("The file did not finish uploading");
  if (await alreadyAttached(ctx, id)) throw new Error("That file is already in use");
  // A video may be a property's phone reel, which cannot be looked up (see alreadyAttached): refused, never deleted.
  if (/^video\//.test(file.contentType ?? "")) throw new Error(DEAL_MESSAGES.video);
  return id;
}

/** The workspace's own document, on a deal that is still there. */
async function ownedDocument(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"transactionDocuments">) {
  const doc = await ctx.db.get(id);
  if (!doc || doc.organizationId !== organizationId || !(await findDeal(ctx, organizationId, doc.transactionId))) {
    throw new Error("Document not found");
  }
  return doc;
}

/**
 * Delete a document and its uploaded file, unless something else still uses the file. A video is never deleted here:
 * one can only be on a row from before videos were refused, and it may be a property's reel (see looseUpload).
 */
export async function deleteDocument(ctx: MutationCtx, doc: Doc<"transactionDocuments">): Promise<void> {
  await ctx.db.delete(doc._id);
  const fileId = doc.storageId === undefined ? null : ctx.db.system.normalizeId("_storage", doc.storageId);
  if (!fileId) return;
  const file = await ctx.db.system.get("_storage", fileId);
  if (file && !/^video\//.test(file.contentType ?? "") && !(await alreadyAttached(ctx, fileId))) {
    await ctx.storage.delete(fileId);
  }
}

/**
 * The document with the address it opens at. An uploaded one opens from its own stored file, never from an address
 * the browser sent with it; one that is only a link keeps the link the agent typed. A link recorded before links were
 * checked, and not safe to open, comes back empty.
 */
export async function withOpenLink(ctx: QueryCtx, doc: Doc<"transactionDocuments">): Promise<Doc<"transactionDocuments">> {
  const fileId = doc.storageId === undefined ? null : ctx.db.system.normalizeId("_storage", doc.storageId);
  const stored = fileId ? await ctx.storage.getUrl(fileId) : null;
  return {
    ...doc,
    url: stored ?? dealLink(doc.url) ?? "",
    externalSignUrl: (doc.externalSignUrl && dealLink(doc.externalSignUrl)) || undefined,
  };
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
 * Create a document record linked to a deal.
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
    const deal = await ownedDeal(ctx, org._id, args.transactionId);

    const held = await ctx.db
      .query("transactionDocuments")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
      .take(DOCUMENTS_MAX);
    if (held.length >= DOCUMENTS_MAX) throw new Error(DEAL_MESSAGES.documentsFull);
    const storageId = args.storageId === undefined ? undefined : await looseUpload(ctx, args.storageId);

    return await ctx.db.insert("transactionDocuments", {
      organizationId: org._id,
      transactionId: deal._id,
      name: cleanDocumentName(args.name),
      url: cleanLink(args.url),
      storageId,
      category: args.category,
      externalSignUrl: args.externalSignUrl?.trim() ? cleanLink(args.externalSignUrl) : undefined,
      uploadedAt: Date.now(),
    });
  },
});

/**
 * Update a document record. An empty externalSignUrl takes that link away.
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
    const doc = await ownedDocument(ctx, org._id, args.id);
    await ctx.db.patch(doc._id, {
      ...(args.name === undefined ? {} : { name: cleanDocumentName(args.name) }),
      ...(args.category === undefined ? {} : { category: args.category }),
      ...(args.externalSignUrl === undefined
        ? {}
        : { externalSignUrl: args.externalSignUrl.trim() ? cleanLink(args.externalSignUrl) : undefined }),
    });
  },
});

/**
 * Delete a document, with its uploaded file.
 */
export const remove = mutation({
  args: { id: v.id("transactionDocuments") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await deleteDocument(ctx, await ownedDocument(ctx, org._id, args.id));
  },
});

/**
 * List documents for a deal, newest first.
 */
export const listByTransaction = query({
  args: { transactionId: v.id("transactions") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    if (!(await findDeal(ctx, org._id, args.transactionId))) return [];

    const docs = await ctx.db
      .query("transactionDocuments")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.transactionId))
      .take(DOCUMENTS_MAX);
    const own = docs.filter((doc) => doc.organizationId === org._id);
    const opened = await Promise.all(own.map((doc) => withOpenLink(ctx, doc)));
    return opened.sort((a, b) => b.uploadedAt - a.uploadedAt);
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
