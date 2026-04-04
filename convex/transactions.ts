import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { type Id } from "./_generated/dataModel";
import { getAuthenticatedOrg } from "./auth";

// ─── Checklist Templates ─────────────────────────────────────────────────────

const BUYER_CHECKLIST = [
  { title: "Execute purchase contract", order: 0 },
  { title: "Submit earnest money deposit", order: 1 },
  { title: "Open escrow", order: 2 },
  { title: "Order home inspection", order: 3 },
  { title: "Review inspection report", order: 4 },
  { title: "Negotiate inspection repairs", order: 5 },
  { title: "Order appraisal", order: 6 },
  { title: "Receive appraisal report", order: 7 },
  { title: "Submit loan application", order: 8 },
  { title: "Provide lender documentation", order: 9 },
  { title: "Receive loan approval", order: 10 },
  { title: "Order title search", order: 11 },
  { title: "Review title commitment", order: 12 },
  { title: "Obtain homeowners insurance", order: 13 },
  { title: "Request HOA documents", order: 14 },
  { title: "Review HOA documents", order: 15 },
  { title: "Schedule final walkthrough", order: 16 },
  { title: "Complete final walkthrough", order: 17 },
  { title: "Review closing disclosure", order: 18 },
  { title: "Attend closing", order: 19 },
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

async function computeProgress(
  ctx: QueryCtx | MutationCtx,
  transactionId: Id<"transactions">
): Promise<{ progressPercent: number; overdueCount: number }> {
  const items = await ctx.db
    .query("transactionChecklistItems")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", transactionId))
    .collect();

  if (!items || items.length === 0) {
    return { progressPercent: 0, overdueCount: 0 };
  }
  const completed = items.filter((i) => i.completed).length;
  const progressPercent = Math.round((completed / items.length) * 100);
  const now = Date.now();
  const overdueCount = items.filter(
    (i) => !i.completed && i.dueDate && i.dueDate < now
  ).length;
  return { progressPercent, overdueCount };
}

// ─── Mutations ────────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    contactId: v.id("contacts"),
    propertyAddress: v.string(),
    price: v.optional(v.number()),
    closingDate: v.optional(v.number()),
    type: v.union(
      v.literal("buyer"),
      v.literal("seller"),
      v.literal("dual")
    ),
    checklistTemplate: v.optional(
      v.union(v.literal("buyer"), v.literal("seller"), v.literal("dual"))
    ),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    // Verify contact belongs to this org
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    const template = args.checklistTemplate ?? args.type;
    const templateItems = getTemplateItems(template);

    // Insert transaction without checklist/timeline arrays
    const id = await ctx.db.insert("transactions", {
      organizationId: org._id,
      contactId: args.contactId,
      propertyAddress: args.propertyAddress,
      price: args.price,
      closingDate: args.closingDate,
      type: args.type,
      status: "active",
      checklistTemplate: template,
      notes: args.notes,
      progressPercent: 0,
      overdueCount: 0,
      createdAt: Date.now(),
    });

    // Insert checklist items into child table
    for (const item of templateItems) {
      await ctx.db.insert("transactionChecklistItems", {
        organizationId: org._id,
        transactionId: id,
        itemId: generateId(),
        title: item.title,
        dueDate: undefined,
        completed: false,
        completedAt: undefined,
        order: item.order,
      });
    }

    // Insert initial timeline event
    await ctx.db.insert("transactionTimelineEvents", {
      organizationId: org._id,
      transactionId: id,
      action: "created",
      timestamp: Date.now(),
      details: `Transaction created as ${args.type}`,
    });

    // Compute initial progress (all items incomplete, so 0/0 handled)
    const { progressPercent, overdueCount } = await computeProgress(ctx, id);
    await ctx.db.patch(id, { progressPercent, overdueCount });

    return id;
  },
});

export const update = mutation({
  args: {
    id: v.id("transactions"),
    propertyAddress: v.optional(v.string()),
    price: v.optional(v.number()),
    closingDate: v.optional(v.number()),
    contactId: v.optional(v.id("contacts")),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.id);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    if (args.contactId) {
      const contact = await ctx.db.get(args.contactId);
      if (!contact || contact.organizationId !== org._id) {
        throw new Error("Contact not found");
      }
    }

    const { id: _id, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(args.id, patch);
  },
});

export const updateStatus = mutation({
  args: {
    id: v.id("transactions"),
    status: v.union(
      v.literal("active"),
      v.literal("pending"),
      v.literal("closed"),
      v.literal("canceled")
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.id);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    // Validate status transitions
    const validTransitions: Record<string, string[]> = {
      active: ["pending", "canceled"],
      pending: ["closed", "canceled"],
      closed: [],
      canceled: [],
    };
    if (!validTransitions[txn.status]?.includes(args.status)) {
      throw new Error(
        `Cannot transition from ${txn.status} to ${args.status}`
      );
    }

    await ctx.db.patch(args.id, { status: args.status });

    // Insert timeline event into child table
    await ctx.db.insert("transactionTimelineEvents", {
      organizationId: org._id,
      transactionId: args.id,
      action: "status_change",
      timestamp: Date.now(),
      details: `Status changed from ${txn.status} to ${args.status}`,
    });
  },
});

export const remove = mutation({
  args: { id: v.id("transactions") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.id);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    // Delete child checklist items
    const checklistItems = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.id))
      .collect();
    for (const item of checklistItems) {
      await ctx.db.delete(item._id);
    }

    // Delete child timeline events
    const timelineEvents = await ctx.db
      .query("transactionTimelineEvents")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.id))
      .collect();
    for (const event of timelineEvents) {
      await ctx.db.delete(event._id);
    }

    await ctx.db.delete(args.id);
  },
});

// ─── Checklist Mutations ──────────────────────────────────────────────────────

export const toggleChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemId: v.string(),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    // Find the row in the child table by transactionId + itemId
    const items = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();

    const row = items.find((i) => i.itemId === args.itemId);
    if (!row) throw new Error("Checklist item not found");

    const nowCompleted = !row.completed;
    await ctx.db.patch(row._id, {
      completed: nowCompleted,
      completedAt: nowCompleted ? Date.now() : undefined,
    });

    // Insert timeline event
    await ctx.db.insert("transactionTimelineEvents", {
      organizationId: org._id,
      transactionId: args.transactionId,
      action: nowCompleted ? "item_completed" : "item_uncompleted",
      timestamp: Date.now(),
      details: row.title,
    });

    // Update progress on the transaction
    const { progressPercent, overdueCount } = await computeProgress(
      ctx,
      args.transactionId
    );
    await ctx.db.patch(args.transactionId, { progressPercent, overdueCount });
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
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    // Fetch existing items sorted by order
    const existingItems = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();
    existingItems.sort((a, b) => a.order - b.order);

    let insertOrder = existingItems.length;
    if (args.afterItemId) {
      const afterIdx = existingItems.findIndex(
        (i) => i.itemId === args.afterItemId
      );
      if (afterIdx >= 0) insertOrder = afterIdx + 1;
    }

    // Shift orders of items that come after the insertion point
    for (const item of existingItems) {
      if (item.order >= insertOrder) {
        await ctx.db.patch(item._id, { order: item.order + 1 });
      }
    }

    // Insert the new item
    await ctx.db.insert("transactionChecklistItems", {
      organizationId: org._id,
      transactionId: args.transactionId,
      itemId: generateId(),
      title: args.title,
      dueDate: args.dueDate,
      completed: false,
      completedAt: undefined,
      order: insertOrder,
    });

    // Reindex all items to ensure clean sequential order
    const allItems = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();
    allItems.sort((a, b) => a.order - b.order);
    for (let idx = 0; idx < allItems.length; idx++) {
      if (allItems[idx].order !== idx) {
        await ctx.db.patch(allItems[idx]._id, { order: idx });
      }
    }

    const { progressPercent, overdueCount } = await computeProgress(
      ctx,
      args.transactionId
    );
    await ctx.db.patch(args.transactionId, { progressPercent, overdueCount });
  },
});

export const removeChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemId: v.string(),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    const items = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();

    const row = items.find((i) => i.itemId === args.itemId);
    if (!row) throw new Error("Checklist item not found");

    await ctx.db.delete(row._id);

    // Reindex remaining items
    const remaining = items
      .filter((i) => i.itemId !== args.itemId)
      .sort((a, b) => a.order - b.order);
    for (let idx = 0; idx < remaining.length; idx++) {
      if (remaining[idx].order !== idx) {
        await ctx.db.patch(remaining[idx]._id, { order: idx });
      }
    }

    const { progressPercent, overdueCount } = await computeProgress(
      ctx,
      args.transactionId
    );
    await ctx.db.patch(args.transactionId, { progressPercent, overdueCount });
  },
});

export const updateChecklistItem = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemId: v.string(),
    title: v.optional(v.string()),
    dueDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    const items = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();

    const row = items.find((i) => i.itemId === args.itemId);
    if (!row) throw new Error("Checklist item not found");

    const patch: Record<string, unknown> = {};
    if (args.title !== undefined) patch.title = args.title;
    if (args.dueDate !== undefined) patch.dueDate = args.dueDate;
    await ctx.db.patch(row._id, patch);

    const { progressPercent, overdueCount } = await computeProgress(
      ctx,
      args.transactionId
    );
    await ctx.db.patch(args.transactionId, { progressPercent, overdueCount });
  },
});

export const reorderChecklist = mutation({
  args: {
    transactionId: v.id("transactions"),
    itemIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    const items = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();

    const rowMap = new Map(items.map((i) => [i.itemId, i]));

    for (let idx = 0; idx < args.itemIds.length; idx++) {
      const row = rowMap.get(args.itemIds[idx]);
      if (row && row.order !== idx) {
        await ctx.db.patch(row._id, { order: idx });
      }
    }

    const { progressPercent, overdueCount } = await computeProgress(
      ctx,
      args.transactionId
    );
    await ctx.db.patch(args.transactionId, { progressPercent, overdueCount });
  },
});

export const shiftDeadlines = mutation({
  args: {
    transactionId: v.id("transactions"),
    shiftDays: v.number(),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.transactionId);
    if (!txn || txn.organizationId !== org._id) {
      throw new Error("Transaction not found");
    }

    const shiftMs = args.shiftDays * 24 * 60 * 60 * 1000;

    const items = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) =>
        q.eq("transactionId", args.transactionId)
      )
      .collect();

    for (const item of items) {
      if (!item.completed && item.dueDate) {
        await ctx.db.patch(item._id, { dueDate: item.dueDate + shiftMs });
      }
    }

    const { progressPercent, overdueCount } = await computeProgress(
      ctx,
      args.transactionId
    );
    await ctx.db.patch(args.transactionId, { progressPercent, overdueCount });

    // Insert timeline event
    await ctx.db.insert("transactionTimelineEvents", {
      organizationId: org._id,
      transactionId: args.transactionId,
      action: "deadlines_shifted",
      timestamp: Date.now(),
      details: `Deadlines shifted by ${args.shiftDays} days`,
    });
  },
});

// ─── Queries ──────────────────────────────────────────────────────────────────

export const list = query({
  args: {
    status: v.optional(
      v.union(
        v.literal("active"),
        v.literal("pending"),
        v.literal("closed"),
        v.literal("canceled")
      )
    ),
    type: v.optional(
      v.union(v.literal("buyer"), v.literal("seller"), v.literal("dual"))
    ),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let transactions;
    if (args.status) {
      const status = args.status;
      transactions = await ctx.db
        .query("transactions")
        .withIndex("by_organizationId_status", (q) =>
          q.eq("organizationId", org._id).eq("status", status)
        )
        .collect();
    } else {
      transactions = await ctx.db
        .query("transactions")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", org._id)
        )
        .collect();
    }

    if (args.type) {
      transactions = transactions.filter((t) => t.type === args.type);
    }

    if (args.search) {
      const term = args.search.toLowerCase();
      transactions = transactions.filter((t) =>
        t.propertyAddress.toLowerCase().includes(term)
      );
    }

    // Enrich with contact names
    const enriched = await Promise.all(
      transactions.map(async (t) => {
        const contact = await ctx.db.get(t.contactId);
        return {
          ...t,
          contactName: contact?.primaryName ?? "Unknown",
        };
      })
    );

    // Sort by closing date (soonest first), then by createdAt
    enriched.sort((a, b) => {
      if (a.closingDate && b.closingDate) return a.closingDate - b.closingDate;
      if (a.closingDate) return -1;
      if (b.closingDate) return 1;
      return b.createdAt - a.createdAt;
    });

    return enriched;
  },
});

export const get = query({
  args: { id: v.id("transactions") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const txn = await ctx.db.get(args.id);
    if (!txn || txn.organizationId !== org._id) {
      return null;
    }

    const contact = await ctx.db.get(txn.contactId);

    // Fetch checklist items from child table
    const checklistRows = await ctx.db
      .query("transactionChecklistItems")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.id))
      .collect();
    checklistRows.sort((a, b) => a.order - b.order);
    const checklist = checklistRows.map((row) => ({
      id: row.itemId,
      title: row.title,
      dueDate: row.dueDate,
      completed: row.completed,
      completedAt: row.completedAt,
      order: row.order,
    }));

    // Fetch timeline events from child table
    const timelineRows = await ctx.db
      .query("transactionTimelineEvents")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.id))
      .collect();
    timelineRows.sort((a, b) => a.timestamp - b.timestamp);
    const timeline = timelineRows.map((row) => ({
      action: row.action,
      timestamp: row.timestamp,
      details: row.details,
    }));

    return {
      ...txn,
      contactName: contact?.primaryName ?? "Unknown",
      contactEmail: contact?.primaryEmail,
      contactPhone: contact?.primaryPhone,
      checklist,
      timeline,
    };
  },
});
