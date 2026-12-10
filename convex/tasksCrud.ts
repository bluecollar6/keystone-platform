import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { findDeal } from "./lib/dealRecords";
import { TASKS_DONE_MAX, TASKS_OPEN_MAX } from "./lib/tasks";

import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

/** Tasks of one contact or one deal read at most, newest first. */
const LINKED_MAX = 500;

async function validateLinks(ctx: MutationCtx, organizationId: Id<"organizations">, args: {
  linkedContactId?: Id<"contacts">;
  linkedTransactionId?: Id<"transactions">;
  linkedPropertyId?: Id<"properties">;
  assignedTo?: Id<"users">;
}) {
  for (const id of [args.linkedContactId, args.linkedPropertyId, args.assignedTo]) {
    if (!id) continue;
    const linked = await ctx.db.get(id);
    if (!linked || linked.organizationId !== organizationId) throw new Error("Linked record not found");
  }
  // A deal being deleted reads as gone everywhere, so no task is given to it.
  if (args.linkedTransactionId && !(await findDeal(ctx, organizationId, args.linkedTransactionId))) {
    throw new Error("The deal linked to this task was not found. Choose another deal, or none.");
  }
}

/**
 * Create a standalone task.
 */
export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    linkedContactId: v.optional(v.id("contacts")),
    linkedTransactionId: v.optional(v.id("transactions")),
    linkedPropertyId: v.optional(v.id("properties")),
    assignedTo: v.optional(v.id("users")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    await validateLinks(ctx, org._id, args);

    return await ctx.db.insert("tasks", {
      organizationId: org._id,
      title: args.title,
      description: args.description,
      dueDate: args.dueDate,
      linkedContactId: args.linkedContactId,
      linkedTransactionId: args.linkedTransactionId,
      linkedPropertyId: args.linkedPropertyId,
      assignedTo: args.assignedTo,
      priority: args.priority ?? "medium",
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

/**
 * Update a task.
 */
export const update = mutation({
  args: {
    id: v.id("tasks"),
    clearFields: v.optional(
      v.array(
        v.union(
          v.literal("dueDate"),
          v.literal("description"),
          v.literal("linkedContactId"),
          v.literal("linkedTransactionId"),
        ),
      ),
    ),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    linkedContactId: v.optional(v.id("contacts")),
    linkedTransactionId: v.optional(v.id("transactions")),
    assignedTo: v.optional(v.id("users")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    ),
    status: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("in_progress"),
        v.literal("completed"),
      ),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const task = await ctx.db.get(args.id);
    if (!task || task.organizationId !== org._id) {
      throw new Error("Task not found");
    }

    // A link sent again unchanged is no change: it was checked when it was made, and what it points at may have gone.
    const changed = <T,>(next: T | undefined, now: T | undefined) => (next === now ? undefined : next);
    await validateLinks(ctx, org._id, {
      linkedContactId: changed(args.linkedContactId, task.linkedContactId),
      linkedTransactionId: changed(args.linkedTransactionId, task.linkedTransactionId),
      assignedTo: changed(args.assignedTo, task.assignedTo),
    });
    const { id: _id, clearFields, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    for (const field of clearFields ?? []) {
      if (updates[field] !== undefined)
        throw new Error("Cannot set and clear the same field");
      patch[field] = undefined;
    }
    await ctx.db.patch(args.id, patch);
    return null;
  },
});

/**
 * Delete a task.
 */
export const remove = mutation({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const task = await ctx.db.get(args.id);
    if (!task || task.organizationId !== org._id) {
      throw new Error("Task not found");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * Get a single task.
 */
export const get = query({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const task = await ctx.db.get(args.id);
    if (!task || task.organizationId !== org._id) {
      return null;
    }
    return task;
  },
});

const taskStatus = v.union(
  v.literal("pending"),
  v.literal("in_progress"),
  v.literal("completed"),
);
const filterArgs = {
  status: v.optional(taskStatus),
  priority: v.optional(
    v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
  ),
  search: v.optional(v.string()),
};
type Filters = {
  status?: Doc<"tasks">["status"];
  priority?: "low" | "medium" | "high";
  search?: string;
};

/**
 * At most `most` tasks of these statuses, those with a date first (soonest first, or latest first), then the newest
 * without one, and whether there are more.
 */
async function readTasks(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  { statuses, most, latest = false }: { statuses: Doc<"tasks">["status"][]; most: number; latest?: boolean },
) {
  const rows: Doc<"tasks">[] = [];
  for (const dated of [true, false]) {
    const left = most + 1 - rows.length;
    if (left <= 0) break;
    const found = await Promise.all(
      statuses.map((status) =>
        ctx.db
          .query("tasks")
          .withIndex("by_organizationId_and_status_and_dueDate", (q) => {
            const own = q.eq("organizationId", organizationId).eq("status", status);
            return dated ? own.gt("dueDate", undefined) : own.eq("dueDate", undefined);
          })
          .order(dated && !latest ? "asc" : "desc")
          .take(left),
      ),
    );
    // Tasks due the same day share one moment, so the first added goes first whichever status it was read under.
    const sign = latest ? -1 : 1;
    const inOrder = found
      .flat()
      .sort((a, b) =>
        dated
          ? sign * ((a.dueDate ?? 0) - (b.dueDate ?? 0) || a._creationTime - b._creationTime)
          : b._creationTime - a._creationTime,
      );
    rows.push(...inOrder.slice(0, left));
  }
  return { tasks: rows.slice(0, most), more: rows.length > most };
}

/** The workspace's tasks up to the limits in lib/tasks.ts, of one status or of all. */
async function workspaceTasks(ctx: QueryCtx, organizationId: Id<"organizations">, status?: Doc<"tasks">["status"]) {
  const none = { tasks: [] as Doc<"tasks">[], more: false };
  const open = status === "completed"
    ? none
    : await readTasks(ctx, organizationId, { statuses: status ? [status] : ["pending", "in_progress"], most: TASKS_OPEN_MAX });
  const done = status === undefined || status === "completed"
    ? await readTasks(ctx, organizationId, { statuses: ["completed"], most: TASKS_DONE_MAX, latest: true })
    : none;
  return { tasks: [...open.tasks, ...done.tasks], more: { open: open.more, done: done.more } };
}

/** The tasks that pass the filters, with the names they are shown with, in the order they are shown in. */
async function shownTasks(ctx: QueryCtx, organizationId: Id<"organizations">, tasks: Doc<"tasks">[], filters: Filters) {
  const term = filters.search?.toLowerCase();
  const wanted = tasks.filter(
    (t) =>
      (!filters.status || t.status === filters.status) &&
      (!filters.priority || t.priority === filters.priority) &&
      (!term || t.title.toLowerCase().includes(term) || (t.description?.toLowerCase().includes(term) ?? false)),
  );

  // Enrich with contact/transaction names
  const enriched = await Promise.all(
    wanted.map(async (t) => {
      let contactName: string | undefined;
      let transactionAddress: string | undefined;
      if (t.linkedContactId) {
        const contact = await ctx.db.get(t.linkedContactId);
        contactName = contact?.organizationId === organizationId ? contact.primaryName : undefined;
      }
      if (t.linkedTransactionId) {
        transactionAddress = (await findDeal(ctx, organizationId, t.linkedTransactionId))?.propertyAddress;
      }
      return { ...t, contactName, transactionAddress };
    }),
  );

  // Sort: overdue first, then by due date, then by priority
  const priorityWeight = { high: 0, medium: 1, low: 2 };
  return enriched.sort((a, b) => {
    // Completed items last
    if (a.status === "completed" && b.status !== "completed") return 1;
    if (b.status === "completed" && a.status !== "completed") return -1;

    // Then by due date
    if (a.dueDate && b.dueDate) return a.dueDate - b.dueDate || a._creationTime - b._creationTime;
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;

    // Then by priority, and the first added first
    return (
      priorityWeight[a.priority ?? "medium"] - priorityWeight[b.priority ?? "medium"] ||
      a._creationTime - b._creationTime
    );
  });
}

/**
 * The Tasks screen: the workspace's tasks up to the limits in lib/tasks.ts, and whether some were left out, so the
 * screen can say so.
 */
export const board = query({
  args: filterArgs,
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const read = await workspaceTasks(ctx, org._id, args.status);
    return { tasks: await shownTasks(ctx, org._id, read.tasks, args), more: read.more };
  },
});

/**
 * List tasks with filters: one contact's or one deal's (the newest 500), or the workspace's up to the limits in
 * lib/tasks.ts.
 */
export const list = query({
  args: {
    ...filterArgs,
    linkedTransactionId: v.optional(v.id("transactions")),
    linkedContactId: v.optional(v.id("contacts")),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const { linkedContactId, linkedTransactionId } = args;

    if (linkedContactId || linkedTransactionId) {
      const rows = ctx.db.query("tasks");
      const linked = linkedContactId
        ? rows.withIndex("by_organizationId_and_linkedContactId", (q) =>
            q.eq("organizationId", org._id).eq("linkedContactId", linkedContactId),
          )
        : rows.withIndex("by_organizationId_and_linkedTransactionId", (q) =>
            q.eq("organizationId", org._id).eq("linkedTransactionId", linkedTransactionId),
          );
      const found = await linked.order("desc").take(LINKED_MAX);
      const own = found.filter((t) => !linkedTransactionId || t.linkedTransactionId === linkedTransactionId);
      return await shownTasks(ctx, org._id, own, args);
    }

    return await shownTasks(ctx, org._id, (await workspaceTasks(ctx, org._id, args.status)).tasks, args);
  },
});

/**
 * List upcoming tasks (next 7 days + overdue) for dashboard widget.
 */
export const listUpcoming = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const now = Date.now();
    const sevenDaysFromNow = now + 7 * 24 * 60 * 60 * 1000;

    // Unfinished tasks with a date come first in this read, soonest first: what is due is never past its limit
    // unless the limit itself is all due.
    const { tasks } = await readTasks(ctx, org._id, { statuses: ["pending", "in_progress"], most: TASKS_OPEN_MAX });
    return tasks.filter((t) => t.dueDate && t.dueDate <= sevenDaysFromNow);
  },
});
