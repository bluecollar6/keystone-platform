import { query, mutation, internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { deleteDocument, shown, shownDocument } from "./documents";
import { findDeal, isDealGone, ownedDeal } from "./lib/dealRecords";
import {
  CHECKLIST_MAX,
  CLOSING_ITEM_TITLE,
  cleanAddress,
  cleanDay,
  cleanItemTitle,
  cleanNotes,
  cleanPrice,
  DEAL_MESSAGES,
  DEAL_PAGE_ROWS,
  DEAL_PICK_MAX,
  dateChangeLine,
  dealProgress,
  houseAddressLine,
  isOpenDeal,
  movedDay,
  closingLine,
  mayBeClosingLine,
  withClosingDate,
  shiftProblem,
  statusChangeLine,
  statusProblem,
} from "./lib/deals";
import { logger } from "./lib/logger";
import { isRealDate, utcDay } from "./lib/openHouseVisits";

// A deal is a "transaction" in the code and the database, and a "deal" everywhere a person reads it.

/** Checklist items read on one deal (more than it can hold, for one made before the limit). */
const CHECKLIST_READ = 300;
/** The newest timeline lines shown on a deal. */
const TIMELINE_SHOWN = 200;
/** The most of each kind one step of a delete takes. Each document can also mean a stored file and its checks. */
const REMOVE_DOCUMENTS = 25;
const REMOVE_ROWS = 200;
/** How long after a large delete began it is looked at again, in case it stopped. */
const REMOVE_CHECK_MS = 60 * 60 * 1000;
/** How long a delete that keeps stopping is started again before it is given up. */
const REMOVE_GIVE_UP_MS = 24 * 60 * 60 * 1000;
/** Deals being deleted that a short list reads past, at most, to fill itself. */
const GONE_PASSED = 100;
/** Closing dates shown in one stretch of time, of active deals and of pending ones. */
const CLOSINGS_SHOWN = 100;
/** A contact's deals shown on their page, and the documents shown under each. */
const CONTACT_DEALS = 25;
const CONTACT_DOCUMENTS = 20;

const dealType = v.union(v.literal("buyer"), v.literal("seller"), v.literal("dual"));
const dealStatus = v.union(v.literal("active"), v.literal("pending"), v.literal("closed"), v.literal("canceled"));

// ─── Checklist Templates ─────────────────────────────────────────────────────

// New deals only: a deal keeps the checklist it was made with. "Inspection", the day itself, where two testers looked for
// it (the owner, 2026-12-14). A seller's list has "Buyer inspection period" in its place.
const BUYER_CHECKLIST = [
  { title: "Execute purchase contract", order: 0 },
  { title: "Submit earnest money deposit", order: 1 },
  { title: "Open escrow", order: 2 },
  { title: "Order home inspection", order: 3 },
  { title: "Inspection", order: 4 },
  { title: "Review inspection report", order: 5 },
  { title: "Negotiate inspection repairs", order: 6 },
  { title: "Order appraisal", order: 7 },
  { title: "Receive appraisal report", order: 8 },
  { title: "Submit loan application", order: 9 },
  { title: "Provide lender documentation", order: 10 },
  { title: "Receive loan approval", order: 11 },
  { title: "Order title search", order: 12 },
  { title: "Review title commitment", order: 13 },
  { title: "Obtain homeowners insurance", order: 14 },
  { title: "Request HOA documents", order: 15 },
  { title: "Review HOA documents", order: 16 },
  { title: "Schedule final walkthrough", order: 17 },
  { title: "Complete final walkthrough", order: 18 },
  { title: "Review closing disclosure", order: 19 },
  { title: "Attend closing", order: 20 },
];

const SELLER_CHECKLIST = [
  { title: "Execute listing agreement", order: 0 },
  { title: "Complete seller disclosures", order: 1 },
  { title: "Request HOA documents", order: 2 },
  { title: "Schedule professional photos", order: 3 },
  { title: "List property on MLS", order: 4 },
  { title: "Review and accept offer", order: 5 },
  { title: "Open escrow", order: 6 },
  { title: "Buyer inspection period", order: 7 },
  { title: "Negotiate inspection repairs", order: 8 },
  { title: "Complete agreed repairs", order: 9 },
  { title: "Buyer appraisal", order: 10 },
  { title: "Order title search", order: 11 },
  { title: "Review title commitment", order: 12 },
  { title: "Buyer final walkthrough", order: 13 },
  { title: "Review closing disclosure", order: 14 },
  { title: "Attend closing", order: 15 },
];

function generateId(): string {
  return Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
}

function getTemplateItems(template: "buyer" | "seller" | "dual") {
  if (template === "buyer") return BUYER_CHECKLIST;
  if (template === "seller") return SELLER_CHECKLIST;
  // dual: merge, deduplicate by title, reindex
  return [...BUYER_CHECKLIST, ...SELLER_CHECKLIST.filter(
    (s) => !BUYER_CHECKLIST.some((b) => b.title === s.title)
  )].map((item, idx) => ({ ...item, order: idx }));
}

// ─── Shared steps ─────────────────────────────────────────────────────────────

type Item = Doc<"transactionChecklistItems">;

/** A deal's checklist, in order. */
async function checklistOf(ctx: QueryCtx | MutationCtx, id: Id<"transactions">): Promise<Item[]> {
  const items = await ctx.db
    .query("transactionChecklistItems")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", id))
    .take(CHECKLIST_READ);
  return items.sort((a, b) => a.order - b.order);
}

/** The workspace's own deal with its checklist and the one item named. */
async function ownedItem(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"transactions">, itemId: string) {
  const deal = await ownedDeal(ctx, organizationId, id);
  const items = await checklistOf(ctx, deal._id);
  const item = items.find((i) => i.itemId === itemId);
  if (!item) throw new ConvexError("Checklist item not found. It may have been deleted.");
  return { deal, items, item };
}

/** Give the items the order they are listed in. */
async function renumber(ctx: MutationCtx, items: Item[]) {
  for (const [order, item] of items.entries()) {
    if (item.order !== order) await ctx.db.patch(item._id, { order });
  }
}

const percentDone = (items: { completed: boolean }[]) =>
  items.length === 0 ? 0 : Math.round((items.filter((i) => i.completed).length / items.length) * 100);

async function saveProgress(ctx: MutationCtx, id: Id<"transactions">) {
  await ctx.db.patch(id, { progressPercent: percentDone(await checklistOf(ctx, id)) });
}

/** A line in the deal's timeline. Also written from dealPeople.ts. */
export async function addToTimeline(ctx: MutationCtx, deal: Doc<"transactions">, action: string, details: string) {
  await ctx.db.insert("transactionTimelineEvents", {
    organizationId: deal.organizationId,
    transactionId: deal._id,
    action,
    timestamp: Date.now(),
    details,
  });
}

/** A contact a deal can be given to: in this workspace, and not deleted. */
async function requireContact(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"contacts">) {
  const contact = await ctx.db.get(id);
  if (!contact || contact.organizationId !== organizationId) throw new ConvexError("Contact not found");
  if (contact.deletedAt !== undefined) throw new ConvexError(DEAL_MESSAGES.contactGone);
}

/** Who a deal is with. Someone deleted from the contacts keeps their name here, and no page or details to open. */
async function clientOf(ctx: QueryCtx, deal: Doc<"transactions">) {
  const contact = await ctx.db.get(deal.contactId);
  const own = contact?.organizationId === deal.organizationId ? contact : null;
  const gone = !own || own.deletedAt !== undefined;
  return {
    contactName: own?.primaryName ?? "Unknown",
    contactGone: gone,
    contactEmail: gone ? undefined : own.primaryEmail,
    contactPhone: gone ? undefined : own.primaryPhone,
  };
}

/** The first deals of a list that are not being deleted, and whether there are more of those. */
async function firstDeals(rows: AsyncIterable<Doc<"transactions">>, organizationId: Id<"organizations">, most: number) {
  const deals: Doc<"transactions">[] = [];
  let read = 0;
  for await (const deal of rows) {
    if (deal.organizationId === organizationId && !isDealGone(deal)) deals.push(deal);
    read++;
    if (deals.length > most || read > most + GONE_PASSED) return { deals: deals.slice(0, most), more: true };
  }
  return { deals, more: false };
}

function requireToday(today: string) {
  if (!isRealDate(today)) throw new Error(DEAL_MESSAGES.date);
}

// ─── Mutations ────────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    contactId: v.id("contacts"),
    propertyAddress: v.string(),
    price: v.optional(v.number()),
    closingDate: v.optional(v.number()),
    type: dealType,
    checklistTemplate: v.optional(dealType),
    notes: v.optional(v.string()),
    // Already under contract when it is started ("pending"); otherwise active. Never closed or canceled from the start.
    status: v.optional(v.union(v.literal("active"), v.literal("pending"))),
    // Started from a house's page: the house is linked to it, so its "Open the deal checklist" step is done.
    propertyId: v.optional(v.id("properties")),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await requireContact(ctx, org._id, args.contactId);
    const house = args.propertyId === undefined ? null : await ownHouse(ctx, org._id, args.propertyId);
    if (args.propertyId !== undefined) {
      if (!house) throw new ConvexError(DEAL_MESSAGES.houseGone);
      const problem = houseProblem(house) ?? ((await dealHolding(ctx, org._id, house)) ? DEAL_MESSAGES.houseHasDeal : null);
      if (problem) throw new ConvexError(problem);
    }

    const template = args.checklistTemplate ?? args.type;
    const id = await ctx.db.insert("transactions", {
      organizationId: org._id,
      contactId: args.contactId,
      ...(house ? { propertyId: house._id } : {}),
      propertyAddress: cleanAddress(args.propertyAddress),
      price: args.price === undefined ? undefined : cleanPrice(args.price),
      closingDate: args.closingDate === undefined ? undefined : cleanDay(args.closingDate),
      type: args.type,
      status: args.status ?? "active",
      checklistTemplate: template,
      notes: args.notes === undefined ? undefined : cleanNotes(args.notes),
      progressPercent: 0,
      createdAt: Date.now(),
    });

    for (const item of getTemplateItems(template)) {
      await ctx.db.insert("transactionChecklistItems", {
        organizationId: org._id,
        transactionId: id,
        itemId: generateId(),
        title: item.title,
        // Its date is the deal's closing date: the two cannot disagree.
        closing: item.title === CLOSING_ITEM_TITLE,
        completed: false,
        order: item.order,
      });
    }
    if (house) await ctx.db.patch(house._id, { transactionId: id });
    await addToTimeline(ctx, await ownedDeal(ctx, org._id, id), "created", args.status === "pending" ? "Deal created, already under contract" : "Deal created");
    return id;
  },
});

/** The workspace's own house, or null when it is not there or belongs to another workspace. */
async function ownHouse(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, id: Id<"properties">) {
  const house = await ctx.db.get(id);
  return house && house.organizationId === organizationId ? house : null;
}

/** The deal a house is linked to, while it is there and not canceled; null when the house is free to start one. */
async function dealHolding(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, house: Doc<"properties">) {
  if (!house.transactionId) return null;
  const deal = await findDeal(ctx, organizationId, house.transactionId);
  return deal && deal.status !== "canceled" ? deal : null;
}

/** Why a house cannot start its deal from its page, other than already having one; null when it can. */
function houseProblem(house: Doc<"properties">): string | null {
  if (house.archivedAt !== undefined) return DEAL_MESSAGES.houseArchived;
  return house.stage === "under_contract" ? null : DEAL_MESSAGES.houseNotUnderContract;
}

/** The details and notes of a deal that a save can find changed by someone else since it was started. */
const DEAL_FIELDS = ["propertyAddress", "price", "closingDate", "contactId", "type", "notes"] as const;
const dealField = v.union(...DEAL_FIELDS.map((field) => v.literal(field)));
/** An empty field is the same whether it is missing, null or "". */
const sameValue = (now: unknown, was: unknown) => (now ?? "") === (was ?? "");

/**
 * Change a deal's details or notes. `clearFields` empties a box: leaving a value out means "no change". With
 * `expected` (what the person started from, for each field they change; null when it was empty), nothing is saved
 * when any of those fields was changed somewhere else meanwhile, and the answer names them: one person never puts back
 * another's change without a word. Without it, it saves as it is told.
 */
export const update = mutation({
  args: {
    id: v.id("transactions"),
    propertyAddress: v.optional(v.string()),
    price: v.optional(v.number()),
    closingDate: v.optional(v.number()),
    contactId: v.optional(v.id("contacts")),
    // Changing it leaves the checklist as it is: the agent may have edited it.
    type: v.optional(dealType),
    notes: v.optional(v.string()),
    clearFields: v.optional(v.array(v.union(v.literal("price"), v.literal("closingDate"), v.literal("notes")))),
    expected: v.optional(
      v.object({
        propertyAddress: v.optional(v.string()),
        price: v.optional(v.union(v.number(), v.null())),
        closingDate: v.optional(v.union(v.number(), v.null())),
        contactId: v.optional(v.id("contacts")),
        type: v.optional(dealType),
        notes: v.optional(v.union(v.string(), v.null())),
      }),
    ),
  },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), changed: v.array(dealField) })),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.id);
    const { expected } = args;
    // Every field sent is compared, and each it names: one sent that it does not name is expected empty.
    const sent = (field: (typeof DEAL_FIELDS)[number]) => args[field] !== undefined || (args.clearFields ?? []).some((one) => one === field);
    const changed = expected
      ? DEAL_FIELDS.filter((field) => (sent(field) || expected[field] !== undefined) && !sameValue(deal[field], expected[field]))
      : [];
    if (changed.length > 0) return { ok: false as const, changed };
    // The same person again is always fine, even once they are deleted from the contacts.
    if (args.contactId && args.contactId !== deal.contactId) await requireContact(ctx, org._id, args.contactId);

    const patch: Partial<Doc<"transactions">> = {};
    if (args.propertyAddress !== undefined) patch.propertyAddress = cleanAddress(args.propertyAddress);
    if (args.price !== undefined) patch.price = cleanPrice(args.price);
    if (args.closingDate !== undefined) patch.closingDate = cleanDay(args.closingDate);
    if (args.contactId !== undefined) patch.contactId = args.contactId;
    if (args.type !== undefined) patch.type = args.type;
    if (args.notes !== undefined) patch.notes = cleanNotes(args.notes);
    for (const field of args.clearFields ?? []) {
      if (args[field] !== undefined) throw new Error("Cannot set and clear the same field");
      patch[field] = undefined;
    }
    await ctx.db.patch(deal._id, patch);
    const closing = "closingDate" in patch ? dateChangeLine("Closing date", deal.closingDate, patch.closingDate) : null;
    if (closing) await addToTimeline(ctx, deal, "closing_date", closing);
    return { ok: true as const };
  },
});

/** Move a deal between statuses. A closed or canceled deal can be reopened; every move is kept in its timeline. */
export const updateStatus = mutation({
  args: { id: v.id("transactions"), status: dealStatus },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.id);
    // Already there: a second press changes nothing and leaves no second line.
    if (deal.status === args.status) return;
    const problem = statusProblem(deal.status, args.status);
    if (problem) throw new ConvexError(problem);
    await ctx.db.patch(deal._id, { status: args.status });
    await addToTimeline(ctx, deal, "status_change", statusChangeLine(deal.status, args.status));
    // A canceled deal lets go of every house pointing at it (as remove does); reopened, it takes its own house back only
    // when no other deal has it since.
    if (args.status === "canceled") {
      const houses = await ctx.db
        .query("properties")
        .withIndex("by_organizationId_and_transactionId", (q) => q.eq("organizationId", org._id).eq("transactionId", deal._id))
        .take(REMOVE_ROWS);
      for (const linked of houses) await ctx.db.patch(linked._id, { transactionId: undefined });
    }
    const house = deal.propertyId === undefined ? null : await ownHouse(ctx, org._id, deal.propertyId);
    if (house && deal.status === "canceled" && house.archivedAt === undefined && !(await dealHolding(ctx, org._id, house))) {
      await ctx.db.patch(house._id, { transactionId: deal._id });
    }
  },
});

/**
 * One step of a delete: up to a batch of each thing that belongs to the deal, and the deal itself once nothing is
 * left. True when it is gone. Deleted from the front each time, so no cursor is needed. Its tasks stay, and a
 * property stays, no longer pointing at it.
 */
async function removeStep(ctx: MutationCtx, deal: Doc<"transactions">): Promise<boolean> {
  const documents = await ctx.db
    .query("transactionDocuments")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
    .take(REMOVE_DOCUMENTS);
  for (const doc of documents) await deleteDocument(ctx, doc);

  const items = await ctx.db
    .query("transactionChecklistItems")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
    .take(REMOVE_ROWS);
  for (const item of items) await ctx.db.delete(item._id);

  const events = await ctx.db
    .query("transactionTimelineEvents")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
    .take(REMOVE_ROWS);
  for (const event of events) await ctx.db.delete(event._id);

  const tasks = await ctx.db
    .query("tasks")
    .withIndex("by_organizationId_and_linkedTransactionId", (q) =>
      q.eq("organizationId", deal.organizationId).eq("linkedTransactionId", deal._id),
    )
    .take(REMOVE_ROWS);
  for (const task of tasks) await ctx.db.patch(task._id, { linkedTransactionId: undefined });

  const properties = await ctx.db
    .query("properties")
    .withIndex("by_organizationId_and_transactionId", (q) =>
      q.eq("organizationId", deal.organizationId).eq("transactionId", deal._id),
    )
    .take(REMOVE_ROWS);
  for (const property of properties) await ctx.db.patch(property._id, { transactionId: undefined });

  // The other people on it (dealPeople.ts): at most PEOPLE_MAX, so one batch.
  const people = await ctx.db
    .query("transactionPeople")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
    .take(REMOVE_ROWS);
  for (const person of people) await ctx.db.delete(person._id);

  // Its documents' history (documents.ts): the one place lines of it are deleted, and only with the whole deal.
  const documentLines = await ctx.db
    .query("transactionDocumentEvents")
    .withIndex("by_transactionId_and_action", (q) => q.eq("transactionId", deal._id))
    .take(REMOVE_ROWS);
  for (const line of documentLines) await ctx.db.delete(line._id);

  const more =
    documents.length === REMOVE_DOCUMENTS ||
    [items, events, tasks, properties, people, documentLines].some((rows) => rows.length === REMOVE_ROWS);
  if (!more) await ctx.db.delete(deal._id);
  return !more;
}

/**
 * Delete a deal for good, with its checklist, timeline, documents and their uploaded files. From the first step it
 * reads as gone everywhere (deletingAt), and a large one is finished in batches, so it is never seen half deleted.
 */
export const remove = mutation({
  args: { id: v.id("transactions") },
  handler: async (ctx, args): Promise<{ done: boolean }> => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.id);
    await ctx.db.patch(deal._id, { deletingAt: Date.now() });
    const done = await removeStep(ctx, deal);
    if (!done) {
      await ctx.scheduler.runAfter(0, internal.transactions.removeInBatches, { id: deal._id });
      await ctx.scheduler.runAfter(REMOVE_CHECK_MS, internal.transactions.resumeRemoval, { id: deal._id });
    }
    return { done };
  },
});

/**
 * An hour after a large delete began: if it stopped part way, start its batches again, and look again in an hour.
 * Nobody can press Delete a second time, because the deal is already out of sight. After a day of that it stops, and
 * the workspace is told once.
 */
export const resumeRemoval = internalMutation({
  args: { id: v.id("transactions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const deal = await ctx.db.get(args.id);
    if (!deal || !isDealGone(deal)) return null;
    const now = Date.now();
    if (now - (deal.deletingAt ?? now) >= REMOVE_GIVE_UP_MS) {
      logger.error("A deal's delete kept stopping and was given up; the workspace has been alerted", {
        transactionId: deal._id,
        organizationId: deal.organizationId,
      });
      await ctx.db.insert("alerts", {
        organizationId: deal.organizationId,
        type: "system",
        message: DEAL_MESSAGES.notFullyDeleted(deal.propertyAddress),
        isRead: false,
        createdAt: now,
      });
      return null;
    }
    await ctx.scheduler.runAfter(0, internal.transactions.removeInBatches, args);
    await ctx.scheduler.runAfter(REMOVE_CHECK_MS, internal.transactions.resumeRemoval, args);
    return null;
  },
});

/** The next batch of a large deal's delete (see remove). */
export const removeInBatches = internalMutation({
  args: { id: v.id("transactions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const deal = await ctx.db.get(args.id);
    // Only ever a deal already marked as being deleted.
    if (!deal || !isDealGone(deal)) return null;
    if (!(await removeStep(ctx, deal))) {
      await ctx.scheduler.runAfter(0, internal.transactions.removeInBatches, args);
    }
    return null;
  },
});

// ─── Checklist Mutations ──────────────────────────────────────────────────────

export const toggleChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemId: v.string(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { deal, item } = await ownedItem(ctx, org._id, args.transactionId, args.itemId);
    const completed = !item.completed;
    await ctx.db.patch(item._id, { completed, completedAt: completed ? Date.now() : undefined });
    await addToTimeline(ctx, deal, completed ? "item_completed" : "item_uncompleted", item.title);
    await saveProgress(ctx, deal._id);
  },
});

export const addChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    title: v.string(),
    dueDate: v.optional(v.number()),
    afterItemId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.transactionId);
    const items = await checklistOf(ctx, deal._id);
    if (items.length >= CHECKLIST_MAX) throw new ConvexError(DEAL_MESSAGES.checklistFull);

    const after = args.afterItemId === undefined ? -1 : items.findIndex((i) => i.itemId === args.afterItemId);
    const at = after >= 0 ? after + 1 : items.length;
    for (const [index, item] of items.entries()) {
      const order = index < at ? index : index + 1;
      if (item.order !== order) await ctx.db.patch(item._id, { order });
    }
    await ctx.db.insert("transactionChecklistItems", {
      organizationId: org._id,
      transactionId: deal._id,
      itemId: generateId(),
      title: cleanItemTitle(args.title),
      // Only a line a deal starts with can stand for its closing (lib/deals closingLine).
      closing: false,
      dueDate: args.dueDate === undefined ? undefined : cleanDay(args.dueDate),
      completed: false,
      order: at,
    });
    await saveProgress(ctx, deal._id);
  },
});

export const removeChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemId: v.string(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { deal, items, item } = await ownedItem(ctx, org._id, args.transactionId, args.itemId);
    await ctx.db.delete(item._id);
    await renumber(ctx, items.filter((i) => i._id !== item._id));
    await saveProgress(ctx, deal._id);
  },
});

/** Change an item's words or date. `clearDueDate` takes its date away: leaving the date out means "no change". */
export const updateChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemId: v.string(),
    title: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    clearDueDate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { deal, items, item } = await ownedItem(ctx, org._id, args.transactionId, args.itemId);
    if (args.clearDueDate && args.dueDate !== undefined) throw new Error("Cannot set and clear the same field");
    const title = args.title === undefined ? item.title : cleanItemTitle(args.title);
    const dueDate = args.clearDueDate ? undefined : args.dueDate === undefined ? item.dueDate : cleanDay(args.dueDate);
    await ctx.db.patch(item._id, {
      ...(args.title === undefined ? {} : { title }),
      // A line of an older deal (not marked) renamed is marked as what it was: the closing line stays it under any name,
      // and a line renamed to its words does not become it.
      ...(args.title !== undefined && item.closing === undefined ? { closing: closingLine(items) === item } : {}),
      ...(args.dueDate === undefined ? {} : { dueDate }),
      ...(args.clearDueDate ? { dueDate: undefined } : {}),
    });
    // The closing line's own date, where the deal has a closing date, is shown nowhere: letting it go says nothing.
    const unseen = deal.closingDate !== undefined && closingLine(items) === item;
    const line = unseen ? null : dateChangeLine(`Date for “${title}”`, item.dueDate, dueDate);
    if (title !== item.title) await addToTimeline(ctx, deal, "item_renamed", `Renamed “${item.title}” to “${title}”`);
    if (line) await addToTimeline(ctx, deal, "item_date", line);
  },
});

/** Put the items in the order given. One left out (added on another screen meanwhile) goes after them. */
export const reorderChecklist = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.transactionId);
    const items = await checklistOf(ctx, deal._id);
    const asked = new Map(args.itemIds.map((itemId, index) => [itemId, index]));
    const place = (item: Item) => asked.get(item.itemId) ?? args.itemIds.length;
    await renumber(ctx, [...items].sort((a, b) => place(a) - place(b)));
  },
});

/** Move every date still open on the checklist by the same number of days, as the agent asked. */
export const shiftDeadlines = mutation({
  args: {
    transactionId: v.id("transactions"),
    shiftDays: v.number(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.transactionId);
    const days = args.shiftDays;
    // The closing line's own date, where the deal has a closing date, is shown nowhere and is not an open date: left alone.
    const all = await checklistOf(ctx, deal._id);
    const unseen = deal.closingDate === undefined ? undefined : closingLine(all);
    const items = all.filter((item) => item !== unseen);
    const problem = shiftProblem(items, days);
    if (problem) throw new ConvexError(problem);

    for (const item of items) {
      if (item.completed || item.dueDate === undefined) continue;
      await ctx.db.patch(item._id, { dueDate: cleanDay(movedDay(item.dueDate, days)) });
    }
    const count = Math.abs(days);
    await addToTimeline(ctx, deal, "deadlines_shifted", `Open dates moved ${count} day${count === 1 ? "" : "s"} ${days > 0 ? "later" : "earlier"}`);
  },
});

// ─── Queries ──────────────────────────────────────────────────────────────────

function requirePageSize(rows: number, what: "deals" | "dates") {
  if (!Number.isInteger(rows) || rows < 1 || rows > DEAL_PAGE_ROWS) throw new Error(`Ask for 1 to ${DEAL_PAGE_ROWS} ${what} at a time`);
}

const dealRow = v.object({
  _id: v.id("transactions"),
  propertyAddress: v.string(),
  price: v.optional(v.number()),
  closingDate: v.optional(v.number()),
  type: dealType,
  status: dealStatus,
  contactId: v.id("contacts"),
  contactName: v.string(),
  contactGone: v.boolean(),
  done: v.number(),
  total: v.number(),
  late: v.number(),
  nextDue: v.optional(v.number()),
  /** When a closed deal was closed, where its timeline still says. */
  closedAt: v.optional(v.number()),
});

/**
 * When a closed deal was closed: its newest status change, when that was the move to closed. One read, by index. A deal
 * closed before moves were kept, or not closed, has none: it is not known.
 */
async function closedAtOf(ctx: QueryCtx, deal: Doc<"transactions">): Promise<number | undefined> {
  if (deal.status !== "closed") return undefined;
  const newest = await ctx.db
    .query("transactionTimelineEvents")
    .withIndex("by_transactionId_and_action", (q) => q.eq("transactionId", deal._id).eq("action", "status_change"))
    .order("desc")
    .first();
  return newest && / to closed$/.test(newest.details ?? "") ? newest.timestamp : undefined;
}

async function toRow(ctx: QueryCtx, deal: Doc<"transactions">, today: string): Promise<Infer<typeof dealRow>> {
  const { contactName, contactGone } = await clientOf(ctx, deal);
  const closedAt = await closedAtOf(ctx, deal);
  return {
    _id: deal._id,
    propertyAddress: deal.propertyAddress,
    price: deal.price,
    closingDate: deal.closingDate,
    type: deal.type,
    status: deal.status,
    contactId: deal.contactId,
    contactName,
    contactGone,
    ...(closedAt === undefined ? {} : { closedAt }),
    ...dealProgress(deal.status, withClosingDate(await checklistOf(ctx, deal._id), deal.closingDate), today),
  };
}

/**
 * One page of the deals of one status: open ones soonest closing first, finished ones latest closing first. `dated`
 * asks only for those with a closing date (true) or without one (false), because a deal with no date would otherwise
 * come first. A page can come back short: it is filtered after it is read. `today` is the agent's own date.
 */
export const listPage = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: dealStatus,
    dated: v.optional(v.boolean()),
    search: v.optional(v.string()),
    today: v.string(),
  },
  returns: paginationResultValidator(dealRow),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    requirePageSize(args.paginationOpts.numItems, "deals");
    requireToday(args.today);

    const result = await ctx.db
      .query("transactions")
      .withIndex("by_organizationId_and_status_and_closingDate", (q) => {
        const inStatus = q.eq("organizationId", org._id).eq("status", args.status);
        if (args.dated === undefined) return inStatus;
        return args.dated ? inStatus.gt("closingDate", undefined) : inStatus.eq("closingDate", undefined);
      })
      .order(isOpenDeal(args.status) ? "asc" : "desc")
      .paginate(args.paginationOpts);

    const wanted = result.page.filter((deal) => !isDealGone(deal));
    const rows = await Promise.all(wanted.map((deal) => toRow(ctx, deal, args.today)));
    const term = args.search?.trim().toLowerCase();
    const page = term
      ? rows.filter((row) => row.propertyAddress.toLowerCase().includes(term) || row.contactName.toLowerCase().includes(term))
      : rows;
    return { ...result, page };
  },
});

/** Days as "YYYY-MM-DD", both ends counted. Without `from` it is everything up to `to`, and the latest comes first. */
const stretch = { from: v.optional(v.string()), to: v.string() };

/** The stretch as dates are stored, midnight UTC of their day: from the first day's start to before the day after the last. */
function bounds({ from, to }: { from?: string; to: string }) {
  for (const day of from === undefined ? [to] : [from, to]) requireToday(day);
  // From 0, not from nothing: one with no date is never in it.
  return { start: from === undefined ? 0 : Date.parse(from), end: movedDay(Date.parse(to), 1), order: from === undefined ? ("desc" as const) : ("asc" as const) };
}

const openDate = {
  transactionId: v.id("transactions"),
  /** "YYYY-MM-DD": a plain day, so no time zone can move it. */
  day: v.string(),
  propertyAddress: v.string(),
  contactName: v.string(),
};

/**
 * One page of the checklist items not ticked yet, on every open deal of the workspace, by date. An item does not know
 * its deal's status, so those of other deals are left out after the page is read, and it can come back short.
 */
export const openItemDates = query({
  args: { paginationOpts: paginationOptsValidator, ...stretch },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("transactionChecklistItems"),
      itemId: v.string(),
      title: v.string(),
      ...openDate,
      /** Its date comes after its deal's closing date: said, never refused (it may be right). */
      afterClosing: v.optional(v.boolean()),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    requirePageSize(args.paginationOpts.numItems, "dates");
    const { start, end, order } = bounds(args);
    const result = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_organizationId_and_completed_and_dueDate", (q) =>
        q.eq("organizationId", org._id).eq("completed", false).gte("dueDate", start).lt("dueDate", end),
      )
      .order(order)
      .paginate(args.paginationOpts);

    // Each deal once, however many of its items are on the page.
    const ids = [...new Set(result.page.map((item) => item.transactionId))];
    const open = new Map(
      await Promise.all(
        ids.map(async (id) => {
          const deal = await findDeal(ctx, org._id, id);
          if (!deal || !isOpenDeal(deal.status)) return [id, null] as const;
          // Where the deal has a closing date, that is listed (openClosings) and its closing line's own date is not. Which
          // line that is, is read from the deal's checklist (lib/deals closingLine), only for a deal with a line here
          // that could be it.
          const unseen =
            deal.closingDate !== undefined && result.page.some((item) => item.transactionId === id && mayBeClosingLine(item))
              ? closingLine(await checklistOf(ctx, id))?._id
              : undefined;
          const shown = { propertyAddress: deal.propertyAddress, contactName: (await clientOf(ctx, deal)).contactName };
          return [id, { shown, unseen, closingDate: deal.closingDate }] as const;
        }),
      ),
    );
    const page = result.page.flatMap((item) => {
      const deal = open.get(item.transactionId);
      if (!deal || item.dueDate === undefined || item._id === deal.unseen) return [];
      const afterClosing = deal.closingDate !== undefined && item.dueDate > deal.closingDate;
      return [
        {
          _id: item._id,
          itemId: item.itemId,
          title: item.title,
          transactionId: item.transactionId,
          day: utcDay(item.dueDate),
          ...deal.shown,
          ...(afterClosing ? { afterClosing } : {}),
        },
      ];
    });
    return { ...result, page };
  },
});

/** The closing dates of open deals in a stretch of days. `more` says that some are left out. */
export const openClosings = query({
  args: stretch,
  returns: v.object({ closings: v.array(v.object(openDate)), more: v.boolean() }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const { start, end, order } = bounds(args);
    const found = await Promise.all(
      (["active", "pending"] as const).map((status) =>
        ctx.db
          .query("transactions")
          .withIndex("by_organizationId_and_status_and_closingDate", (q) =>
            q.eq("organizationId", org._id).eq("status", status).gte("closingDate", start).lt("closingDate", end),
          )
          .order(order)
          .take(CLOSINGS_SHOWN + 1),
      ),
    );
    const deals = found.flatMap((rows) => rows.slice(0, CLOSINGS_SHOWN)).filter((deal) => !isDealGone(deal));
    const closings = await Promise.all(
      deals.map(async (deal) => ({
        transactionId: deal._id,
        day: utcDay(deal.closingDate ?? 0),
        propertyAddress: deal.propertyAddress,
        contactName: (await clientOf(ctx, deal)).contactName,
      })),
    );
    return { closings, more: found.some((rows) => rows.length > CLOSINGS_SHOWN) };
  },
});

/** A contact's deals, newest first, each with its documents, for the contact's page. */
export const forContact = query({
  args: { contactId: v.id("contacts"), today: v.string() },
  returns: v.object({
    deals: v.array(
      v.object({
        ...dealRow.fields,
        documents: v.array(shownDocument.pick("_id", "name", "url", "uploaded")),
        moreDocuments: v.boolean(),
      }),
    ),
    more: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    requireToday(args.today);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt !== undefined) return { deals: [], more: false };

    const own = await firstDeals(
      ctx.db.query("transactions").withIndex("by_contactId", (q) => q.eq("contactId", contact._id)).order("desc"),
      org._id,
      CONTACT_DEALS,
    );
    const deals = await Promise.all(
      own.deals.map(async (deal) => {
        const documents = (
          await ctx.db
            .query("transactionDocuments")
            .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
            .order("desc")
            .take(CONTACT_DOCUMENTS + 1)
        ).filter((doc) => doc.organizationId === org._id);
        return {
          ...(await toRow(ctx, deal, args.today)),
          documents: documents
            .slice(0, CONTACT_DOCUMENTS)
            .map(shown)
            .map(({ _id, name, url, uploaded }) => ({ _id, name, url, uploaded })),
          moreDocuments: documents.length > CONTACT_DOCUMENTS,
        };
      }),
    );
    return { deals, more: own.more };
  },
});

/**
 * The person a new deal is started for, named by the page's address (?contact=). Any text can stand there, so what is
 * no contact's id is answered as someone who is gone (null), never with an error that takes the page down.
 */
export const clientFromAddress = query({
  args: { id: v.string() },
  returns: v.union(v.null(), v.object({ _id: v.id("contacts"), primaryName: v.string() })),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const id = ctx.db.normalizeId("contacts", args.id);
    const contact = id && (await ctx.db.get(id));
    if (!contact || contact.organizationId !== org._id || contact.deletedAt !== undefined) return null;
    return { _id: contact._id, primaryName: contact.primaryName };
  },
});

/**
 * The house a new deal is started for, named by the page's address (?property=): its address on one line, its seller
 * while they are still a contact, why it cannot start a deal (or null), and the deal it already has (or null). What is
 * no house of this workspace is answered as gone (null).
 */
export const houseForNewDeal = query({
  args: { id: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("properties"),
      address: v.string(),
      seller: v.union(v.null(), v.object({ _id: v.id("contacts"), primaryName: v.string() })),
      problem: v.union(v.null(), v.string()),
      dealId: v.union(v.null(), v.id("transactions")),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const id = ctx.db.normalizeId("properties", args.id);
    const house = id && (await ownHouse(ctx, org._id, id));
    if (!house) return null;
    const contact = house.sellerContactId && (await ctx.db.get(house.sellerContactId));
    const seller = contact && contact.organizationId === org._id && contact.deletedAt === undefined ? { _id: contact._id, primaryName: contact.primaryName } : null;
    return {
      _id: house._id,
      address: houseAddressLine(house),
      seller,
      problem: houseProblem(house),
      dealId: (await dealHolding(ctx, org._id, house))?._id ?? null,
    };
  },
});

/** The open deals a task can be linked to, by address: at most 100 active and 100 pending, the newest. */
export const pickList = query({
  args: {},
  returns: v.object({
    deals: v.array(v.object({ _id: v.id("transactions"), propertyAddress: v.string() })),
    more: v.boolean(),
  }),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const newest = (status: "active" | "pending") =>
      firstDeals(
        ctx.db
          .query("transactions")
          .withIndex("by_organizationId_status", (q) => q.eq("organizationId", org._id).eq("status", status))
          .order("desc"),
        org._id,
        DEAL_PICK_MAX,
      );
    const both = [await newest("active"), await newest("pending")];
    return {
      deals: both
        .flatMap((found) => found.deals)
        .map((deal) => ({ _id: deal._id, propertyAddress: deal.propertyAddress }))
        .sort((a, b) => a.propertyAddress.localeCompare(b.propertyAddress)),
      more: both.some((found) => found.more),
    };
  },
});

/**
 * One deal with its checklist and the newest lines of its timeline. What is late is left to the screen (dealProgress),
 * so nothing asked for here changes at midnight and the page is never loaded again under someone typing.
 */
export const get = query({
  // Any string: a mistyped or stale link is not found, as a missing deal is, and the page says so.
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const id = ctx.db.normalizeId("transactions", args.id);
    const deal = id ? await findDeal(ctx, org._id, id) : null;
    if (!deal) return null;

    const items = await checklistOf(ctx, deal._id);
    const line = closingLine(items);
    const newest = await ctx.db
      .query("transactionTimelineEvents")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
      .order("desc")
      .take(TIMELINE_SHOWN + 1);
    // When it was closed. Not known (a deal closed before moves were kept), and the page says the closing date as before.
    const closedAt = await closedAtOf(ctx, deal);

    return {
      ...deal,
      ...(await clientOf(ctx, deal)),
      progressPercent: percentDone(items),
      // An old count no longer kept up: never handed out.
      overdueCount: undefined,
      // The server's own note of which date it last gave notice of (dealNotices.ts).
      told: undefined,
      closedAt,
      checklist: items.map((row) => ({
        id: row.itemId,
        title: row.title,
        // Shows and changes the deal's closing date; its own date, if an older deal has one, is only said once.
        closing: row === line,
        dueDate: row.dueDate,
        completed: row.completed,
        completedAt: row.completedAt,
        order: row.order,
      })),
      timeline: newest
        .slice(0, TIMELINE_SHOWN)
        .reverse()
        .map(({ action, timestamp, details }) => ({ action, timestamp, details })),
      timelineMore: newest.length > TIMELINE_SHOWN,
    };
  },
});
