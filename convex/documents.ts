import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v, type ObjectType } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { findDeal, ownedDeal } from "./lib/dealRecords";
import { cleanDocumentName, cleanLink, dealLink, DEAL_MESSAGES, documentFileProblem, DOCUMENTS_MAX } from "./lib/deals";
import { alreadyAttached } from "./personalize";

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
 * one can only be on a row from before videos were refused, and it may be a property's reel (see addFile).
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

const typed = {
  transactionId: v.id("transactions"),
  name: v.string(),
  category: categoryValidator,
  externalSignUrl: v.optional(v.string()),
};

/** What was typed, checked, for a deal of this workspace that has room for one more; throws the plain refusal. */
async function checked(ctx: MutationCtx, organizationId: Id<"organizations">, args: ObjectType<typeof typed>) {
  const deal = await ownedDeal(ctx, organizationId, args.transactionId);
  const held = await ctx.db
    .query("transactionDocuments")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
    .take(DOCUMENTS_MAX);
  if (held.length >= DOCUMENTS_MAX) throw new Error(DEAL_MESSAGES.documentsFull);
  return {
    organizationId,
    transactionId: deal._id,
    name: cleanDocumentName(args.name),
    category: args.category,
    externalSignUrl: args.externalSignUrl?.trim() ? cleanLink(args.externalSignUrl) : undefined,
    uploadedAt: Date.now(),
  };
}

/** Add a link to a document the agent keeps somewhere else. */
export const create = mutation({
  args: { ...typed, url: v.string() },
  returns: v.id("transactionDocuments"),
  handler: async (ctx, { url, ...args }) => {
    const { org } = await getWritableOrg(ctx);
    return await ctx.db.insert("transactionDocuments", { ...(await checked(ctx, org._id, args)), url: cleanLink(url) });
  },
});

/**
 * Keep a file that was just uploaded (generateUploadUrl) as a document of a deal, or delete it and say why not. The
 * refusal is returned, never thrown: a thrown one would undo the delete and leave a file that belongs to nothing.
 *
 * The file must belong to nothing yet, so no one can record another workspace's photo, logo or film as their own
 * document (and later have it deleted with it). Convex does not say who uploaded a file: its id is only ever given to
 * the browser that did. One in use is left alone, and so is a video: it may be a property's phone reel, which cannot be
 * looked up (see alreadyAttached).
 */
export const addFile = mutation({
  args: { ...typed, storageId: v.id("_storage") },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() })),
  handler: async (ctx, { storageId, ...args }) => {
    const { org } = await getWritableOrg(ctx);
    const refused = (message: string) => ({ ok: false as const, message });
    const file = await ctx.db.system.get("_storage", storageId);
    if (!file) return refused(DEAL_MESSAGES.fileNotThere);
    if (await alreadyAttached(ctx, storageId)) return refused(DEAL_MESSAGES.fileInUse);
    const type = file.contentType ?? "";
    if (type.startsWith("video/")) return refused(DEAL_MESSAGES.video);
    let problem = documentFileProblem(type, file.size);
    if (!problem) {
      try {
        // `url` is empty: it opens from its own stored file (withOpenLink).
        await ctx.db.insert("transactionDocuments", { ...(await checked(ctx, org._id, args)), url: "", storageId });
        return { ok: true as const };
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        problem = error.message;
      }
    }
    await ctx.storage.delete(storageId);
    return refused(problem);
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
 * Where the browser sends a file, before addFile keeps it. If the browser is closed between the two, the file stays in
 * storage and belongs to nothing: nothing clears those away yet (the same for photos).
 */
export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await getWritableOrg(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});
