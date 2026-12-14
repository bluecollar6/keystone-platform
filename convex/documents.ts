import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { ConvexError, v, type Infer, type ObjectType } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg, tryGetAuthenticatedOrg } from "./auth";
import { findDeal, ownedDeal } from "./lib/dealRecords";
import { cleanDocumentName, cleanLink, dealLink, DEAL_MESSAGES, documentFileProblem, DOCUMENTS_MAX } from "./lib/deals";
import { logger } from "./lib/logger";
import { alreadyAttached } from "./personalize";

/** Uploaded files one person opens in a minute. */
const FILES_OPENED_PER_MINUTE = 60;
/** Files one person may put up for clearing away in an hour: more than anyone uploads by hand. */
export const UPLOADS_NOTED_PER_HOUR = 60;
/** Files of one workspace waiting to be kept at once; past that, more are not noted. */
export const UPLOADS_WAITING_MAX = 500;
/** How new a file must be to be noted: one that has just arrived, never an old one whose id has got out. */
export const UPLOAD_FRESH_MS = 30 * MINUTE;
/** How long a file that arrived may wait to be kept before it is cleared away. */
export const UPLOAD_KEPT_WITHIN_MS = 24 * HOUR;
/** Files looked at in one run of the clearing; then it runs again. */
const CLEARED_PER_RUN = 100;

/** The workspace's own document, on a deal that is still there. */
async function ownedDocument(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"transactionDocuments">) {
  const doc = await ctx.db.get(id);
  if (!doc || doc.organizationId !== organizationId || !(await findDeal(ctx, organizationId, doc.transactionId))) {
    throw new ConvexError("Document not found. It may have been deleted.");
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

/** A document as a screen shows it. */
export const shownDocument = v.object({
  _id: v.id("transactionDocuments"),
  name: v.string(),
  category: categoryValidator,
  uploadedAt: v.number(),
  /** A file uploaded here: it opens through the app's own address, which asks who is opening it (fileToOpen). */
  uploaded: v.boolean(),
  /** Where a link goes. Empty for an uploaded file, and for a link from before links were checked that is not safe to open. */
  url: v.string(),
  externalSignUrl: v.optional(v.string()),
});

/** What a screen is told of a document: never its storage id, nor its storage address, which opens for anyone. */
export function shown(doc: Doc<"transactionDocuments">): Infer<typeof shownDocument> {
  const uploaded = doc.storageId !== undefined;
  return {
    _id: doc._id,
    name: doc.name,
    category: doc.category,
    uploadedAt: doc.uploadedAt,
    uploaded,
    url: uploaded ? "" : (dealLink(doc.url) ?? ""),
    externalSignUrl: (doc.externalSignUrl && dealLink(doc.externalSignUrl)) || undefined,
  };
}

/** What storage knows of a document's uploaded file, or null when it has none. */
async function storedFile(ctx: QueryCtx | MutationCtx, doc: Doc<"transactionDocuments">) {
  const id = doc.storageId === undefined ? null : ctx.db.system.normalizeId("_storage", doc.storageId);
  return id && (await ctx.db.system.get("_storage", id));
}

const openLimits = new RateLimiter(components.rateLimiter, {
  openFile: { kind: "fixed window", rate: FILES_OPENED_PER_MINUTE, period: MINUTE },
  noteUpload: { kind: "fixed window", rate: UPLOADS_NOTED_PER_HOUR, period: HOUR },
});

/**
 * For the HTTP route that sends an uploaded file ("/deal-file" in http.ts): the file, when the person asking may see
 * it. Who they are, and their workspace, come from their token alone. One that is not there, is only a link, is on a
 * deleted deal or belongs to another workspace is the same "gone", as is any for someone with no workspace. Every open is counted, per person.
 */
export const fileToOpen = internalMutation({
  args: { id: v.string() },
  returns: v.union(
    v.object({ is: v.literal("file"), storageId: v.id("_storage"), name: v.string(), type: v.string() }),
    v.object({ is: v.literal("gone") }),
    v.object({ is: v.literal("limited") }),
  ),
  handler: async (ctx, args) => {
    const gone = { is: "gone" as const };
    const person = await tryGetAuthenticatedOrg(ctx);
    if (!person) return gone;
    const { org, identity } = person;
    const allowed = await openLimits.limit(ctx, "openFile", { key: `${org._id}:${identity.subject}` });
    if (!allowed.ok) return { is: "limited" as const };
    const id = ctx.db.normalizeId("transactionDocuments", args.id);
    const doc = id && (await ctx.db.get(id));
    if (!doc || doc.organizationId !== org._id || doc.storageId === undefined || !(await findDeal(ctx, org._id, doc.transactionId))) return gone;
    const file = await storedFile(ctx, doc);
    return file ? { is: "file" as const, storageId: file._id, name: doc.name, type: file.contentType ?? "" } : gone;
  },
});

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
  if (held.length >= DOCUMENTS_MAX) throw new ConvexError(DEAL_MESSAGES.documentsFull);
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
    // Kept or refused (and deleted), it no longer waits to be cleared away.
    await unnote(ctx, storageId);
    const file = await ctx.db.system.get("_storage", storageId);
    if (!file) return refused(DEAL_MESSAGES.fileNotThere);
    if (await alreadyAttached(ctx, storageId)) return refused(DEAL_MESSAGES.fileInUse);
    const type = file.contentType ?? "";
    if (type.startsWith("video/")) return refused(DEAL_MESSAGES.video);
    let problem: string | null = documentFileProblem(type, file.size);
    if (!problem) {
      try {
        // `url` is empty: it opens through the app (fileToOpen).
        await ctx.db.insert("transactionDocuments", { ...(await checked(ctx, org._id, args)), url: "", storageId });
        return { ok: true as const };
      } catch (error) {
        // Only a refusal of our own (`checked`) is passed on. Anything else is ours to look into, and the file still goes.
        if (!(error instanceof ConvexError)) logger.error("A deal document could not be kept", { organizationId: org._id, error: String(error) });
        problem = error instanceof ConvexError ? String(error.data) : DEAL_MESSAGES.fileNotKept;
      }
    }
    await ctx.storage.delete(storageId);
    return refused(problem);
  },
});

/** Whatever became of a noted file, it no longer waits. */
async function unnote(ctx: MutationCtx, storageId: Id<"_storage">) {
  const waiting = await ctx.db.query("pendingDocumentFiles").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).first();
  if (waiting) await ctx.db.delete(waiting._id);
}

/**
 * Told by the browser as soon as a file has arrived, before addFile keeps it: one never kept (the tab was closed, the
 * form canceled, another file chosen) is cleared away a day later. Says nothing either way, so it tells no one anything
 * about a file. Only a file that has just arrived, attached to nothing and not a video (a video may be a property's
 * reel, which cannot be looked up), and so many in an hour per person and in all per workspace.
 */
export const noteUpload = mutation({
  args: { storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { storageId }) => {
    const { org, identity } = await getWritableOrg(ctx);
    const file = await ctx.db.system.get("_storage", storageId);
    if (!file || file._creationTime < Date.now() - UPLOAD_FRESH_MS || /^video\//.test(file.contentType ?? "")) return null;
    if (await alreadyAttached(ctx, storageId)) return null;
    if (await ctx.db.query("pendingDocumentFiles").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).first()) return null;
    const waiting = await ctx.db.query("pendingDocumentFiles").withIndex("by_organizationId", (q) => q.eq("organizationId", org._id)).take(UPLOADS_WAITING_MAX);
    if (waiting.length >= UPLOADS_WAITING_MAX) return null;
    if (!(await openLimits.limit(ctx, "noteUpload", { key: `${org._id}:${identity.subject}` })).ok) return null;
    await ctx.db.insert("pendingDocumentFiles", { organizationId: org._id, storageId, createdAt: Date.now() });
    return null;
  },
});

/**
 * Clears away the files noted a day ago and never kept, oldest first, so many at a time. One that anything uses by
 * then is left, and so is a video. NOT SEEN by the in-use check: a property's phone reels (an array, which has no
 * index) and the video editor's download copies. They are protected only by the video rule and by their ids never
 * reaching a browser. So this is NOT RUN BY ANYTHING, and must not be scheduled until the owner decides (the plan to
 * let the check see them is on his list). Then, in crons.ts:
 * crons.hourly("clear-unkept-document-files", { minuteUTC: 20 }, internal.documents.clearUnkeptFiles, {});
 */
export const clearUnkeptFiles = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const due = await ctx.db
      .query("pendingDocumentFiles")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", Date.now() - UPLOAD_KEPT_WITHIN_MS))
      .take(CLEARED_PER_RUN);
    for (const waiting of due) {
      await ctx.db.delete(waiting._id);
      const file = await ctx.db.system.get("_storage", waiting.storageId);
      if (!file || /^video\//.test(file.contentType ?? "") || (await alreadyAttached(ctx, waiting.storageId))) continue;
      await ctx.storage.delete(waiting.storageId);
    }
    if (due.length === CLEARED_PER_RUN) await ctx.scheduler.runAfter(0, internal.documents.clearUnkeptFiles, {});
    return null;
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

/** List documents for a deal, newest first. `size` is an uploaded file's, in bytes; none when its file is gone. */
export const listByTransaction = query({
  args: { transactionId: v.id("transactions") },
  returns: v.array(shownDocument.extend({ size: v.optional(v.number()) })),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    if (!(await findDeal(ctx, org._id, args.transactionId))) return [];

    const docs = await ctx.db
      .query("transactionDocuments")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.transactionId))
      .take(DOCUMENTS_MAX);
    const own = docs.filter((doc) => doc.organizationId === org._id).sort((a, b) => b.uploadedAt - a.uploadedAt);
    return await Promise.all(own.map(async (doc) => ({ ...shown(doc), size: (await storedFile(ctx, doc))?.size })));
  },
});

/**
 * Where the browser sends a file, before addFile keeps it. One that arrives is noted at once (noteUpload), so that it
 * is cleared away if it is never kept. Photos, logos and headshots are not yet.
 */
export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await getWritableOrg(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});
