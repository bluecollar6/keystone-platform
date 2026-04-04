import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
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

function buildChecklist(
  template: "buyer" | "seller" | "dual",
  closingDate?: number
) {
  let items =
    template === "buyer"
      ? BUYER_CHECKLIST
      : template === "seller"
        ? SELLER_CHECKLIST
        : [...BUYER_CHECKLIST, ...SELLER_CHECKLIST.filter(
            (s) => !BUYER_CHECKLIST.some((b) => b.title === s.title)
          )].map((item, idx) => ({ ...item, order: idx }));

  return items.map((item) => ({
    id: generateId(),
    title: item.title,
    dueDate: undefined as number | undefined,
    completed: false,
    completedAt: undefined as number | undefined,
    order: item.order,
  }));
}

function computeProgress(
  checklist: Array<{ completed: boolean; dueDate?: number }>
) {
  if (!checklist || checklist.length === 0) {
    return { progressPercent: 0, overdueCount: 0 };
  }
  const completed = checklist.filter((i) => i.completed).length;
  const progressPercent = Math.round((completed / checklist.length) * 100);
  const now = Date.now();
  const overdueCount = checklist.filter(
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
    const checklist = buildChecklist(template, args.closingDate);
    const { progressPercent, overdueCount } = computeProgress(checklist);

    const id = await ctx.db.insert("transactions", {
      organizationId: org._id,
      contactId: args.contactId,
      propertyAddress: args.propertyAddress,
      price: args.price,
      closingDate: args.closingDate,
      type: args.type,
      status: "active",
      checklistTemplate: template,
      checklist,
      notes: args.notes,
      progressPercent,
      overdueCount,
      timeline: [
        {
          action: "created",
          timestamp: Date.now(),
          details: `Transaction created as ${args.type}`,
        },
      ],
      createdAt: Date.now(),
    });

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

    const { id, ...updates } = args;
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

    const timeline = txn.timeline ?? [];
    timeline.push({
      action: "status_change",
      timestamp: Date.now(),
      details: `Status changed from ${txn.status} to ${args.status}`,
    });

    await ctx.db.patch(args.id, { status: args.status, timeline });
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

    const checklist = txn.checklist ?? [];
    const item = checklist.find((i) => i.id === args.itemId);
    if (!item) throw new Error("Checklist item not found");

    item.completed = !item.completed;
    item.completedAt = item.completed ? Date.now() : undefined;

    const { progressPercent, overdueCount } = computeProgress(checklist);

    const timeline = txn.timeline ?? [];
    timeline.push({
      action: item.completed ? "item_completed" : "item_uncompleted",
      timestamp: Date.now(),
      details: item.title,
    });

    await ctx.db.patch(args.transactionId, {
      checklist,
      progressPercent,
      overdueCount,
      timeline,
    });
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

    const checklist = txn.checklist ?? [];

    let insertOrder = checklist.length;
    if (args.afterItemId) {
      const afterIdx = checklist.findIndex((i) => i.id === args.afterItemId);
      if (afterIdx >= 0) insertOrder = afterIdx + 1;
    }

    const newItem = {
      id: generateId(),
      title: args.title,
      dueDate: args.dueDate,
      completed: false,
      completedAt: undefined as number | undefined,
      order: insertOrder,
    };

    checklist.splice(insertOrder, 0, newItem);
    // Reindex order
    checklist.forEach((item, idx) => {
      item.order = idx;
    });

    const { progressPercent, overdueCount } = computeProgress(checklist);
    await ctx.db.patch(args.transactionId, {
      checklist,
      progressPercent,
      overdueCount,
    });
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

    let checklist = (txn.checklist ?? []).filter((i) => i.id !== args.itemId);
    checklist.forEach((item, idx) => {
      item.order = idx;
    });

    const { progressPercent, overdueCount } = computeProgress(checklist);
    await ctx.db.patch(args.transactionId, {
      checklist,
      progressPercent,
      overdueCount,
    });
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

    const checklist = txn.checklist ?? [];
    const item = checklist.find((i) => i.id === args.itemId);
    if (!item) throw new Error("Checklist item not found");

    if (args.title !== undefined) item.title = args.title;
    if (args.dueDate !== undefined) item.dueDate = args.dueDate;

    const { progressPercent, overdueCount } = computeProgress(checklist);
    await ctx.db.patch(args.transactionId, {
      checklist,
      progressPercent,
      overdueCount,
    });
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

    const checklistMap = new Map(
      (txn.checklist ?? []).map((i) => [i.id, i])
    );
    const reordered = args.itemIds
      .map((id, idx) => {
        const item = checklistMap.get(id);
        if (item) return { ...item, order: idx };
        return null;
      })
      .filter(Boolean) as NonNullable<typeof txn.checklist>;

    const { progressPercent, overdueCount } = computeProgress(reordered);
    await ctx.db.patch(args.transactionId, {
      checklist: reordered,
      progressPercent,
      overdueCount,
    });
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
    const checklist = (txn.checklist ?? []).map((item) => {
      if (!item.completed && item.dueDate) {
        return { ...item, dueDate: item.dueDate + shiftMs };
      }
      return item;
    });

    const { progressPercent, overdueCount } = computeProgress(checklist);

    const timeline = txn.timeline ?? [];
    timeline.push({
      action: "deadlines_shifted",
      timestamp: Date.now(),
      details: `Deadlines shifted by ${args.shiftDays} days`,
    });

    await ctx.db.patch(args.transactionId, {
      checklist,
      progressPercent,
      overdueCount,
      timeline,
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
      transactions = await ctx.db
        .query("transactions")
        .withIndex("by_organizationId_status", (q) =>
          q.eq("organizationId", org._id).eq("status", args.status!)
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

    return {
      ...txn,
      contactName: contact?.primaryName ?? "Unknown",
      contactEmail: contact?.primaryEmail,
      contactPhone: contact?.primaryPhone,
    };
  },
});
