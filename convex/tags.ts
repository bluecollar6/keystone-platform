import { query, mutation, internalMutation, type MutationCtx } from "./_generated/server";
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { logger } from "./lib/logger";
import { sentAny } from "./lib/newsletterText";
import { aimedTags, changedTags, type TagChange } from "./lib/tagChanges";
import { moveStartingTags } from "./lib/campaignStart";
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

/** Newsletters that one call re-aims, and the most characters of them it reads: the first call has read
 * up to 8 MB of contacts already, and Convex stops one at 16 MB. */
const AIM_ROWS = 100;
const AIM_CHARACTERS = 1_500_000;
/** The ones that can still go to somebody, in the order they are re-aimed. First those under way: the first call takes
 * only so many, and should the rest of the change never run, a removed tag must be off those that are going out now. A
 * scheduled one may start meanwhile, and one being sent may stop or fail: STEPS looks for those again. */
const AIMED = ["sending", "stopped", "scheduled", "failed", "draft"] as const;
/** When they take more than one call, a draft may be scheduled or sent in between, behind the place reached: those again. */
const STEPS: readonly (typeof AIMED)[number][] = [...AIMED, "scheduled", "sending", "stopped"];
type NewsletterPlace = { step: number; after: number };

/** The workspace's newsletters of one kind, from `after` on. "stopped": ended part-way, so it can carry on. */
const newslettersOf = (ctx: MutationCtx, organizationId: Id<"organizations">, status: (typeof AIMED)[number], after: number) =>
  status === "stopped"
    ? ctx.db
        .query("newsletters")
        .withIndex("by_organizationId_and_status_and_stoppedEarly", (q) =>
          q.eq("organizationId", organizationId).eq("status", "sent").eq("stoppedEarly", true).gt("_creationTime", after),
        )
    : ctx.db
        .query("newsletters")
        .withIndex("by_organizationId_and_status", (q) => q.eq("organizationId", organizationId).eq("status", status).gt("_creationTime", after));

/**
 * Re-aim the workspace's newsletters that can still go to somebody (AIMED; one that is over, or failed with some of it
 * perhaps sent, keeps what it was sent to; one that failed with nothing sent can be tried again) at the tag's new name.
 * One already under way sends nobody twice: whoever has a record of it is left out. A tag removed with nothing in its
 * place comes off one under way too, at once, so it reaches nobody else even if the removal is later given up with some
 * contacts still carrying it; it is kept in `removedTags`, to say who it went to. Returns where to carry on from when
 * there are more than one call takes, or null when all are done. Running a batch twice changes nothing.
 */
async function aimNewsletters(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  { kind, from, to }: TagChange,
  finished: boolean,
  start?: NewsletterPlace,
): Promise<NewsletterPlace | null> {
  let rows = 0;
  let characters = 0;
  // All in one call: nothing can have moved in between.
  const end = start ? STEPS.length : AIMED.length;
  for (let step = start?.step ?? 0; step < end; step++) {
    const status = STEPS[step];
    const underWay = status === "sending" || status === "stopped";
    let after = step === start?.step ? start.after : 0;
    for await (const newsletter of newslettersOf(ctx, organizationId, status, after)) {
      const keeps = status === "failed" && sentAny(newsletter);
      const tags = keeps ? null : aimedTags(newsletter.recipientTags, { kind, from, to }, finished);
      if (tags) {
        const removed = underWay && to === undefined ? { removedTags: [...new Set([...(newsletter.removedTags ?? []), from])] } : {};
        await ctx.db.patch(newsletter._id, { recipientTags: tags, ...removed });
      }
      after = newsletter._creationTime;
      characters += newsletter.body.length + JSON.stringify(newsletter.blocks ?? []).length;
      if (++rows >= AIM_ROWS || characters >= AIM_CHARACTERS) return { step, after };
    }
  }
  return null;
}

/** The change's cursor once its contacts are done and its newsletters are not: where they have got to. */
const NEWSLETTERS_FROM = "newsletters:";
const newslettersCursor = ({ step, after }: NewsletterPlace) => `${NEWSLETTERS_FROM}${step}:${after}`;
function newslettersPlace(cursor: string): NewsletterPlace | null {
  if (!cursor.startsWith(NEWSLETTERS_FROM)) return null;
  const [step, after] = cursor.slice(NEWSLETTERS_FROM.length).split(":").map(Number);
  // One written before the steps were numbered starts over: running a batch twice changes nothing.
  return STEPS[step] ? { step, after } : { step: 0, after: 0 };
}

/**
 * While the contacts are still changing: the next batch of newsletters aimed at both names. Stops once the change has
 * finished with them (continueTagChange then aims every one at the new name).
 */
export const aimAtBothNames = internalMutation({
  args: { changeId: v.id("tagChanges"), step: v.number(), after: v.number() },
  returns: v.null(),
  handler: async (ctx, { changeId, step, after }) => {
    const change = await ctx.db.get(changeId);
    if (!change || newslettersPlace(change.cursor)) return null;
    const next = await aimNewsletters(ctx, change.organizationId, change, false, { step, after });
    if (next) await ctx.scheduler.runAfter(0, internal.tags.aimAtBothNames, { changeId, ...next });
    return null;
  },
});

/**
 * A change is being given up, with some contacts changed and some not: every newsletter once more, a batch at a time, as
 * its background steps may never have reached them. A removed tag comes off them all; after a rename they go to both
 * names, so nobody is missed, unless every contact was done. Until the last of them the change still counts as running:
 * one going out meanwhile is sent to the tags as changed (lib/tagChanges tagsAimedNow), and no other rename can make the
 * name live again behind this. Then it is over (finishGivingUp).
 */
export const aimAfterGivingUp = internalMutation({
  args: { changeId: v.id("tagChanges"), step: v.number(), after: v.number() },
  returns: v.null(),
  handler: async (ctx, { changeId, step, after }) => {
    const change = await ctx.db.get(changeId);
    if (!change?.givingUp) return null;
    const next = await aimNewsletters(ctx, change.organizationId, change, newslettersPlace(change.cursor) !== null, { step, after });
    if (!next) {
      await finishGivingUp(ctx, change);
      return null;
    }
    await ctx.db.patch(changeId, { updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.tags.aimAfterGivingUp, { changeId, ...next });
    return null;
  },
});

/** The end of a change given up: the row goes (which clears the line on Settings → Tags), and one notice says to run it again. */
async function finishGivingUp(ctx: MutationCtx, change: Doc<"tagChanges">) {
  await ctx.db.insert("alerts", {
    organizationId: change.organizationId,
    type: "system",
    message: stoppedTagChangeMessage(change),
    isRead: false,
    tagChangeId: change._id,
    place: "contact_tags",
    createdAt: Date.now(),
  });
  await ctx.db.delete(change._id);
}

/**
 * Start a rename or removal. The first 1,000 contacts change at once, so an
 * ordinary workspace sees it finished when the call returns ({ done: true }).
 * Beyond that it carries on in the background, a page at a time, while
 * tags.changeInProgress says so. Only one runs per workspace at a time, and it
 * runs until the last newsletter is done: a second rename let in before then
 * could leave one aimed at a name nobody has.
 */
async function startTagChange(ctx: MutationCtx, org: Doc<"organizations">, change: TagChange): Promise<Infer<typeof tagChangeResult>> {
  const running = await ctx.db
    .query("tagChanges")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
    .first();
  if (running) throw new Error(TAG_CHANGE_BUSY);
  // The suggested tags change with it, so a tag no contact has is really renamed or removed.
  const suggested = suggestedTagsAfter(org.suggestedTags ?? PREDEFINED_TAGS, change);
  if (suggested) await ctx.db.patch(org._id, { suggestedTags: suggested });
  const first = await applyPage(ctx, org._id, change, null, { rows: TAG_CHANGE_FIRST_ROWS, bytes: TAG_CHANGE_FIRST_BYTES });
  const moved = await moveStartingTags(ctx, org._id, change);
  const said = moved.length ? { campaigns: moved } : {};
  const more = await aimNewsletters(ctx, org._id, change, first.isDone);
  if (first.isDone && !more) return { updated: first.updated, done: true, ...said };
  const cursor = first.isDone && more ? newslettersCursor(more) : first.cursor;
  const now = Date.now();
  const changeId = await ctx.db.insert("tagChanges", {
    organizationId: org._id,
    ...change,
    cursor,
    updated: first.updated,
    startedAt: now,
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.tags.continueTagChange, { changeId, cursor });
  if (!first.isDone && more) await ctx.scheduler.runAfter(0, internal.tags.aimAtBothNames, { changeId, ...more });
  return { updated: first.updated, done: false, changeId, ...said };
}

/** `changeId`: only when it carries on in the background, to ask how it ended (changeStopped). `campaigns`: only when some changed. */
const tagChangeResult = v.object({
  updated: v.number(),
  done: v.boolean(),
  changeId: v.optional(v.id("tagChanges")),
  campaigns: v.optional(v.array(v.object({ campaign: v.string(), tag: v.optional(v.string()), heldBy: v.optional(v.string()) }))),
});

/**
 * Rename a tag across all contacts in the organization, and in the newsletters that can still go to somebody and the
 * campaigns that use it.
 */
export const rename = mutation({
  args: {
    oldName: v.string(),
    newName: v.string(),
  },
  returns: tagChangeResult,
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
 * Delete a tag from all contacts, optionally reassigning to another tag; newsletters that can still go to
 * somebody and campaigns that use it follow.
 */
export const remove = mutation({
  args: {
    tagName: v.string(),
    reassignTo: v.optional(v.string()),
  },
  returns: tagChangeResult,
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const problem = args.reassignTo === undefined ? null : tagNameProblem(args.reassignTo);
    if (problem) throw new Error(problem);
    // Single-spaced like a new name, so moving people never starts a second spelling of the tag.
    const to = args.reassignTo?.trim().replace(/\s+/g, " ");
    return await startTagChange(ctx, org, { kind: "remove", from: args.tagName, to });
  },
});

/**
 * Why this change is not done, when it was given up part way (its notification's words), or null.
 * The Tags page asks once changeInProgress says nothing is running, so it never says done when it is not.
 */
export const changeStopped = query({
  args: { changeId: v.id("tagChanges") },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { changeId }) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const alert = await ctx.db.query("alerts").withIndex("by_tagChangeId", (q) => q.eq("tagChangeId", changeId)).first();
    return alert?.organizationId === org._id ? alert.message : null;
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
 * transaction: the contacts, then the newsletters. The row is
 * deleted when the last of both is done.
 */
export const continueTagChange = internalMutation({
  args: { changeId: v.id("tagChanges"), cursor: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const change = await ctx.db.get(args.changeId);
    // Finished, or another run of this change (one resumed after stalling) has moved past this page.
    if (!change || change.givingUp || change.cursor !== args.cursor) return null;
    const place = newslettersPlace(change.cursor);
    const page = place ? { updated: 0, isDone: true, cursor: change.cursor } : await applyPage(ctx, change.organizationId, change, change.cursor);
    const updated = change.updated + page.updated;
    const more = page.isDone ? await aimNewsletters(ctx, change.organizationId, change, true, place ?? undefined) : null;
    if (page.isDone && !more) {
      logger.info(`Tag ${change.kind} of "${change.from}" finished: ${updated} contact(s) changed`, { organizationId: change.organizationId });
      await ctx.db.delete(change._id);
      return null;
    }
    const cursor = more ? newslettersCursor(more) : page.cursor;
    await ctx.db.patch(change._id, { cursor, updated, resumes: undefined, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.tags.continueTagChange, { changeId: change._id, cursor });
    return null;
  },
});

/**
 * Cron: resume a tag change that has stalled, from the page it reached. One
 * that has been resumed 3 times at the same page without getting past it is
 * given up, so it never blocks the workspace's tags for long: its newsletters are gone over once more
 * (aimAfterGivingUp), then it is over and one system alert asks the agent to run it again.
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
        // Its own step, never here: a batch reads up to a few megabytes, and past Convex's limit nothing can be caught, so
        // up to 50 changes in this one call could all fail to be given up. Should it fail too, the next time is the end.
        if (change.givingUp) await finishGivingUp(ctx, change);
        else {
          await ctx.db.patch(change._id, { givingUp: true, updatedAt: now });
          await ctx.scheduler.runAfter(0, internal.tags.aimAfterGivingUp, { changeId: change._id, step: 0, after: 0 });
        }
        continue;
      }
      logger.error("A tag change stalled and is being resumed", { changeId: change._id, organizationId: change.organizationId });
      await ctx.db.patch(change._id, { resumes: resumes + 1, updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.tags.continueTagChange, { changeId: change._id, cursor: change.cursor });
    }
    return null;
  },
});
