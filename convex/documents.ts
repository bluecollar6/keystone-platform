import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { paginationOptsValidator, paginationResultValidator, type UserIdentity } from "convex/server";
import { ConvexError, v, type Infer, type ObjectType } from "convex/values";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg, tryGetAuthenticatedOrg } from "./auth";
import { findDeal, ownedDeal } from "./lib/dealRecords";
import {
  cleanDocumentName,
  cleanLink,
  dealLink,
  DEAL_MESSAGES,
  documentFileProblem,
  DOCUMENTS_MAX,
  HISTORY_PAGE_MAX,
  REMOVED_DOCUMENTS_SHOWN,
} from "./lib/deals";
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
const statusValidator = v.union(v.literal("draft"), v.literal("sent_for_signature"), v.literal("signed"), v.literal("final"));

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
  /** Where it stands, set by the agent; none for one never given one (lib/deals NO_DOCUMENT_STATUS). */
  status: v.optional(statusValidator),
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
    ...(doc.status === undefined ? {} : { status: doc.status }),
  };
}

// ─── A document's history ──────────────────────────────────────────────
// Only ever added to, here, beside the change it tells (recordDocumentEvent); read below; deleted only with the whole
// deal (transactions.ts removeStep). No function takes one line's id, so none can change or delete one.

type DocumentAction = Doc<"transactionDocumentEvents">["action"];
/** Who did something, as the history keeps them: their sign-in id, and the name the workspace knows them by now. */
type Who = { byUserId: string; byName: string };

async function whoIs(ctx: MutationCtx, organizationId: Id<"organizations">, identity: UserIdentity): Promise<Who> {
  const member = await getOrgUser(ctx, organizationId, identity.subject);
  return { byUserId: identity.subject, byName: member?.name?.trim() || identity.name?.trim() || "Someone in your workspace" };
}

/** One line of a document's history: the document as it is after the change (`doc`), and a name, category or status before and after. */
async function recordDocumentEvent(
  ctx: MutationCtx,
  who: Who,
  doc: Doc<"transactionDocuments">,
  action: DocumentAction,
  change: { from?: string; to?: string } = {},
) {
  await ctx.db.insert("transactionDocumentEvents", {
    organizationId: doc.organizationId,
    transactionId: doc.transactionId,
    documentId: doc._id,
    documentName: doc.name,
    documentCategory: doc.category,
    documentStatus: doc.status,
    action,
    from: change.from,
    to: change.to,
    ...who,
    at: Date.now(),
  });
}

/** A line of a document's history as a screen is shown it: never the person's sign-in id. */
const shownEvent = v.object({
  _id: v.id("transactionDocumentEvents"),
  documentId: v.id("transactionDocuments"),
  documentName: v.string(),
  documentCategory: v.string(),
  documentStatus: v.optional(v.string()),
  action: v.union(
    v.literal("added_file"),
    v.literal("added_link"),
    v.literal("renamed"),
    v.literal("category_changed"),
    v.literal("sign_link_added"),
    v.literal("sign_link_changed"),
    v.literal("sign_link_removed"),
    v.literal("status_changed"),
    v.literal("removed"),
  ),
  from: v.optional(v.string()),
  to: v.optional(v.string()),
  byName: v.string(),
  at: v.number(),
});
function shownLine(row: Doc<"transactionDocumentEvents">): Infer<typeof shownEvent> {
  const { _id, documentId, documentName, documentCategory, documentStatus, action, from, to, byName, at } = row;
  return {
    _id,
    documentId,
    documentName,
    documentCategory,
    ...(documentStatus === undefined ? {} : { documentStatus }),
    action,
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    byName,
    at,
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
    const { org, identity } = await getWritableOrg(ctx);
    const id = await ctx.db.insert("transactionDocuments", { ...(await checked(ctx, org._id, args)), url: cleanLink(url) });
    const doc = await ctx.db.get(id);
    if (doc) await recordDocumentEvent(ctx, await whoIs(ctx, org._id, identity), doc, "added_link");
    return id;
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
    const { org, identity } = await getWritableOrg(ctx);
    const refused = (message: string) => ({ ok: false as const, message });
    // Kept or refused (and deleted), it no longer waits to be cleared away.
    await unnote(ctx, storageId);
    const file = await ctx.db.system.get("_storage", storageId);
    if (!file) return refused(DEAL_MESSAGES.fileNotThere);
    if (await alreadyAttached(ctx, storageId)) return refused(DEAL_MESSAGES.fileInUse);
    const type = file.contentType ?? "";
    if (type.startsWith("video/")) return refused(DEAL_MESSAGES.video);
    let problem: string | null = documentFileProblem(type, file.size);
    let kept: Id<"transactionDocuments"> | null = null;
    if (!problem) {
      try {
        // `url` is empty: it opens through the app (fileToOpen).
        kept = await ctx.db.insert("transactionDocuments", { ...(await checked(ctx, org._id, args)), url: "", storageId });
      } catch (error) {
        // Only a refusal of our own (`checked`) is passed on. Anything else is ours to look into, and the file still goes.
        if (!(error instanceof ConvexError)) logger.error("A deal document could not be kept", { organizationId: org._id, error: String(error) });
        problem = error instanceof ConvexError ? String(error.data) : DEAL_MESSAGES.fileNotKept;
      }
    }
    // Kept: its line is written here, outside the catch above, so that a line that failed could never leave the row
    // kept and its file deleted. Failing here, the whole change is undone, the row with it.
    if (kept) {
      const doc = await ctx.db.get(kept);
      if (doc) await recordDocumentEvent(ctx, await whoIs(ctx, org._id, identity), doc, "added_file");
      return { ok: true as const };
    }
    await ctx.storage.delete(storageId);
    return refused(problem ?? DEAL_MESSAGES.fileNotKept);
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
    const { org, identity } = await getWritableOrg(ctx);
    const doc = await ownedDocument(ctx, org._id, args.id);
    const name = args.name === undefined ? doc.name : cleanDocumentName(args.name);
    const category = args.category ?? doc.category;
    const signLink =
      args.externalSignUrl === undefined ? doc.externalSignUrl : args.externalSignUrl.trim() ? cleanLink(args.externalSignUrl) : undefined;
    await ctx.db.patch(doc._id, {
      ...(args.name === undefined ? {} : { name }),
      ...(args.category === undefined ? {} : { category }),
      ...(args.externalSignUrl === undefined ? {} : { externalSignUrl: signLink }),
    });
    // One history line for each thing that really changed; a sign link is told as added, changed or removed, never by
    // its address.
    const now = { ...doc, name, category, externalSignUrl: signLink };
    const lines: { action: DocumentAction; from?: string; to?: string }[] = [];
    if (name !== doc.name) lines.push({ action: "renamed", from: doc.name, to: name });
    if (category !== doc.category) lines.push({ action: "category_changed", from: doc.category, to: category });
    if (signLink !== doc.externalSignUrl) {
      const action = doc.externalSignUrl === undefined ? "sign_link_added" : signLink === undefined ? "sign_link_removed" : "sign_link_changed";
      lines.push({ action });
    }
    if (lines.length === 0) return;
    const who = await whoIs(ctx, org._id, identity);
    for (const { action, ...change } of lines) await recordDocumentEvent(ctx, who, now, action, change);
  },
});

/**
 * Set where a document stands (lib/deals DOCUMENT_STATUSES), or take it away (null). The same again tells nothing.
 */
export const setStatus = mutation({
  args: { id: v.id("transactionDocuments"), status: v.union(statusValidator, v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const doc = await ownedDocument(ctx, org._id, args.id);
    const status = args.status ?? undefined;
    if (status === doc.status) return null;
    await ctx.db.patch(doc._id, { status });
    await recordDocumentEvent(ctx, await whoIs(ctx, org._id, identity), { ...doc, status }, "status_changed", { from: doc.status, to: status });
    return null;
  },
});

/**
 * Delete a document, with its uploaded file. Its history stays with the deal, with a line saying who removed it and
 * what it was then.
 */
export const remove = mutation({
  args: { id: v.id("transactionDocuments") },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const doc = await ownedDocument(ctx, org._id, args.id);
    await recordDocumentEvent(ctx, await whoIs(ctx, org._id, identity), doc, "removed");
    await deleteDocument(ctx, doc);
  },
});

/**
 * One page of a document's history, newest first, for a document of this deal: also one removed since. Nothing for a
 * deal that is not this workspace's, or is being deleted.
 */
export const history = query({
  args: { transactionId: v.id("transactions"), documentId: v.id("transactionDocuments"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(shownEvent),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    if (args.paginationOpts.numItems > HISTORY_PAGE_MAX) throw new ConvexError(`Ask for ${HISTORY_PAGE_MAX} history lines at most.`);
    const nothing = { page: [], isDone: true, continueCursor: "" };
    const deal = await findDeal(ctx, org._id, args.transactionId);
    if (!deal) return nothing;
    // Every line of a document is of one deal: the first says whose it is, before any page could say how many there are.
    const first = await ctx.db
      .query("transactionDocumentEvents")
      .withIndex("by_documentId_and_at", (q) => q.eq("documentId", args.documentId))
      .first();
    if (!first || first.organizationId !== org._id || first.transactionId !== deal._id) return nothing;
    const result = await ctx.db
      .query("transactionDocumentEvents")
      .withIndex("by_documentId_and_at", (q) => q.eq("documentId", args.documentId))
      .order("desc")
      .paginate(args.paginationOpts);
    const page = result.page.filter((row) => row.organizationId === org._id && row.transactionId === deal._id).map(shownLine);
    return { ...result, page };
  },
});

/** The deal's removed documents, newest first: each one's last line, what it was then. `more`: older ones are not listed. */
export const removedDocuments = query({
  args: { transactionId: v.id("transactions") },
  returns: v.object({ rows: v.array(shownEvent), more: v.boolean() }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const deal = await findDeal(ctx, org._id, args.transactionId);
    if (!deal) return { rows: [], more: false };
    const found = await ctx.db
      .query("transactionDocumentEvents")
      .withIndex("by_transactionId_and_action", (q) => q.eq("transactionId", deal._id).eq("action", "removed"))
      .order("desc")
      .take(REMOVED_DOCUMENTS_SHOWN + 1);
    const rows = found.slice(0, REMOVED_DOCUMENTS_SHOWN).filter((row) => row.organizationId === org._id).map(shownLine);
    return { rows, more: found.length > REMOVED_DOCUMENTS_SHOWN };
  },
});

/** List documents for a deal, newest first. `size` is an uploaded file's, in bytes; none when its file is gone. */
export const listByTransaction = query({
  // Any string: a mistyped or stale link has no documents, as a missing deal has none.
  args: { transactionId: v.string() },
  returns: v.array(shownDocument.extend({ size: v.optional(v.number()) })),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const transactionId = ctx.db.normalizeId("transactions", args.transactionId);
    if (!transactionId || !(await findDeal(ctx, org._id, transactionId))) return [];

    const docs = await ctx.db
      .query("transactionDocuments")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", transactionId))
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
