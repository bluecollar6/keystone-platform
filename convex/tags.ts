import { query, mutation, internalMutation, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { logger } from "./lib/logger";
import { changedTags, type TagChange } from "./lib/tagChanges";
import { contactsInOrder } from "./contacts";
import { TAG_COUNT_CAP } from "./lib/contactPaging";
import { OPEN_HOUSE_TAG, suggestedTagsAfter, tagNameProblem } from "./lib/tagText";

/**
 * The standard suggested tags: a workspace that has never renamed or removed one lists these (organizations
 * suggestedTags unset).
 */
export const PREDEFINED_TAGS = [
  "SOI",
  "Lead",
  OPEN_HOUSE_TAG,
  "Buyer",
  "Seller",
  "Investor",
  "Past Client",
] as const;

/**
 * List all unique tags in the organization with contact counts. Deleted
 * contacts are not counted. Looks through at most 4,000 contacts by name;
 * `complete` says whether that was everyone, so the counts are exact.
 */
export const list = query({
  args: {},
  returns: v.object({
    tags: v.array(v.object({ name: v.string(), count: v.number() })),
    complete: v.boolean(),
  }),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    // Build tag → count map
    const tagCounts = new Map<string, number>();
    let read = 0;
    let complete = true;
    for await (const contact of contactsInOrder(ctx, org._id, "name")) {
      if (read >= TAG_COUNT_CAP) {
        complete = false;
        break;
      }
      read++;
      for (const tag of contact.tags ?? []) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }

    // The suggested tags are listed even when no contact has them: the workspace's own, as renamed or removed.
    for (const tag of org.suggestedTags ?? PREDEFINED_TAGS) {
      if (!tagCounts.has(tag)) {
        tagCounts.set(tag, 0);
      }
    }

    const tags = Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { tags, complete };
  },
});

/** One background page of a tag change: at most this many contacts, and at most this many bytes read. */
export const TAG_CHANGE_PAGE_ROWS = 500;
const TAG_CHANGE_PAGE_BYTES = 4 * 1024 * 1024;
/**
 * The part done in the call itself: at most this many contacts (deleted ones
 * included) and this many bytes read, so at most 1,000 contacts written. Convex
 * allows one paginated read per call, so this is one larger page rather than a
 * loop: a workspace of up to 500 living contacts finishes in the call unless it
 * also has more than 500 deleted ones, or its first 1,000 contacts pass 8 MiB.
 */
export const TAG_CHANGE_FIRST_ROWS = 1000;
const TAG_CHANGE_FIRST_BYTES = 8 * 1024 * 1024;
/** A tag change whose row has not moved for this long has stalled, and is resumed. */
export const TAG_CHANGE_STUCK_MS = 5 * 60 * 1000;
/** Resumed this many times at the same page without getting past it, a change is given up. */
export const TAG_CHANGE_MAX_RESUMES = 3;
/** Shown when a rename or removal is asked for while another is still going through the contacts. */
export const TAG_CHANGE_BUSY = "Another tag change is still running. Try again in a minute.";

/** The system alert when a change is given up part way. Running it again is safe. */
export function stoppedTagChangeMessage(change: TagChange): string {
  const what =
    change.kind === "rename"
      ? `Renaming ${change.from} to ${change.to}`
      : change.to
        ? `Removing ${change.from} and moving its contacts to ${change.to}`
        : `Removing ${change.from}`;
  return `${what} stopped part way. Run it again: contacts already changed are left as they are.`;
}

/**
 * Apply the change to one page of the workspace's contacts, deleted ones
 * included (as always, so a contact brought back keeps the change).
 */
async function applyPage(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  change: TagChange,
  cursor: string | null,
  size = { rows: TAG_CHANGE_PAGE_ROWS, bytes: TAG_CHANGE_PAGE_BYTES },
) {
  const page = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .paginate({ cursor, numItems: size.rows, maximumBytesRead: size.bytes });
  let updated = 0;
  for (const contact of page.page) {
    const tags = changedTags(contact.tags, change);
    if (tags) {
      await ctx.db.patch(contact._id, { tags });
      updated++;
    }
  }
  return { updated, isDone: page.isDone, cursor: page.continueCursor };
}

/**
 * Start a rename or removal. The first 1,000 contacts change at once, so an
 * ordinary workspace sees it finished when the call returns ({ done: true }).
 * Beyond that it carries on in the background, a page at a time, while
 * tags.changeInProgress says so. Only one runs per workspace at a time.
 */
async function startTagChange(ctx: MutationCtx, org: Doc<"organizations">, change: TagChange) {
  const running = await ctx.db
    .query("tagChanges")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
    .first();
  if (running) throw new Error(TAG_CHANGE_BUSY);
  // The suggested tags change with it, so a tag no contact has is really renamed or removed.
  const suggested = suggestedTagsAfter(org.suggestedTags ?? PREDEFINED_TAGS, change);
  if (suggested) await ctx.db.patch(org._id, { suggestedTags: suggested });
  const first = await applyPage(ctx, org._id, change, null, { rows: TAG_CHANGE_FIRST_ROWS, bytes: TAG_CHANGE_FIRST_BYTES });
  if (first.isDone) return { updated: first.updated, done: true };
  const now = Date.now();
  const changeId = await ctx.db.insert("tagChanges", {
    organizationId: org._id,
    ...change,
    cursor: first.cursor,
    updated: first.updated,
    startedAt: now,
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.tags.continueTagChange, { changeId, cursor: first.cursor });
  return { updated: first.updated, done: false };
}

/**
 * Rename a tag across all contacts in the organization.
 */
export const rename = mutation({
  args: {
    oldName: v.string(),
    newName: v.string(),
  },
  returns: v.object({ updated: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    // One name, as typed text is stored: never a comma tag, never over the length (the page says why first).
    const problem = tagNameProblem(args.newName);
    if (problem) throw new Error(problem);
    const newName = args.newName.trim().replace(/\s+/g, " ");
    if (args.oldName === newName) return { updated: 0, done: true };
    return await startTagChange(ctx, org, { kind: "rename", from: args.oldName, to: newName });
  },
});

/**
 * Delete a tag from all contacts, optionally reassigning to another tag.
 */
export const remove = mutation({
  args: {
    tagName: v.string(),
    reassignTo: v.optional(v.string()),
  },
  returns: v.object({ updated: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const problem = args.reassignTo === undefined ? null : tagNameProblem(args.reassignTo);
    if (problem) throw new Error(problem);
    // Single-spaced like a new name, so moving people never starts a second spelling of the tag.
    const to = args.reassignTo?.trim().replace(/\s+/g, " ");
    return await startTagChange(ctx, org, { kind: "remove", from: args.tagName, to });
  },
});

/** The rename or removal still going through this workspace's contacts, if any (Settings → Tags shows it). */
export const changeInProgress = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({ kind: v.union(v.literal("rename"), v.literal("remove")), from: v.string(), to: v.optional(v.string()) }),
  ),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const running = await ctx.db
      .query("tagChanges")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .first();
    return running ? { kind: running.kind, from: running.from, ...(running.to !== undefined ? { to: running.to } : {}) } : null;
  },
});

/**
 * The next page of a tag change, scheduled with the one before it in the same
 * transaction. The row is deleted when the last page is done.
 */
export const continueTagChange = internalMutation({
  args: { changeId: v.id("tagChanges"), cursor: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const change = await ctx.db.get(args.changeId);
    // Finished, or another run of this change (one resumed after stalling) has moved past this page.
    if (!change || change.cursor !== args.cursor) return null;
    const page = await applyPage(ctx, change.organizationId, change, change.cursor);
    const updated = change.updated + page.updated;
    if (page.isDone) {
      logger.info(`Tag ${change.kind} of "${change.from}" finished: ${updated} contact(s) changed`, { organizationId: change.organizationId });
      await ctx.db.delete(change._id);
      return null;
    }
    await ctx.db.patch(change._id, { cursor: page.cursor, updated, resumes: undefined, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.tags.continueTagChange, { changeId: change._id, cursor: page.cursor });
    return null;
  },
});

/**
 * Cron: resume a tag change that has stalled, from the page it reached. One
 * that has been resumed 3 times at the same page without getting past it is
 * given up, so it never blocks the workspace's tags: the row goes (which clears
 * the line on Settings → Tags) and one system alert asks the agent to run it again.
 */
export const resumeStalledTagChanges = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const stalled = await ctx.db
      .query("tagChanges")
      .withIndex("by_updatedAt", (q) => q.lt("updatedAt", now - TAG_CHANGE_STUCK_MS))
      .take(50);
    for (const change of stalled) {
      const resumes = change.resumes ?? 0;
      if (resumes >= TAG_CHANGE_MAX_RESUMES) {
        logger.error("A tag change kept failing and was given up", {
          changeId: change._id,
          organizationId: change.organizationId,
          kind: change.kind,
          updated: change.updated,
        });
        await ctx.db.insert("alerts", {
          organizationId: change.organizationId,
          type: "system",
          message: stoppedTagChangeMessage(change),
          isRead: false,
          createdAt: now,
        });
        await ctx.db.delete(change._id);
        continue;
      }
      logger.error("A tag change stalled and is being resumed", { changeId: change._id, organizationId: change.organizationId });
      await ctx.db.patch(change._id, { resumes: resumes + 1, updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.tags.continueTagChange, { changeId: change._id, cursor: change.cursor });
    }
    return null;
  },
});
