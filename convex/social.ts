import { internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { isRealDate } from "./lib/openHouseVisits";
import { PLANNED_CHANGED, PLANNED_FULL, PLANNED_MAX, plannedProblems, plannedVersion } from "./lib/plannedPosts";
import { STAGE_SOCIAL_OCCASIONS } from "./lib/propertyStages";
import { propertyIn } from "./openHouseVisits";
import { socialOccasion, socialPlatform } from "./schema";

const platformValidator = v.union(v.literal("facebook"), v.literal("instagram"), v.literal("linkedin"));

// ─── Planned posts ───────────────────────────────────────────────────
//
// What the agent means to post by hand, and when (lib/plannedPosts). Nothing here posts. In the table, "published" only
// means that somebody said they posted it, or sample data from before; every other status is still to be posted.
// Refusals are ConvexErrors: the words of any other error never reach the screen of a live backend (src/lib/server-message.ts).

type Row = Doc<"socialPosts">;
const TO_POST = ["scheduled", "draft", "publishing", "failed"] as const;
/** Posted ones the screen lists, newest first. */
const POSTED_SHOWN = 50;

const ofStatus = (ctx: QueryCtx, organizationId: Id<"organizations">, status: Row["status"]) =>
  ctx.db.query("socialPosts").withIndex("by_organizationId_and_status_and_postedAt", (q) => q.eq("organizationId", organizationId).eq("status", status)).order("desc");

/** Still to be posted: one more than the most there can be, so a full list is noticed. */
async function toPost(ctx: QueryCtx, organizationId: Id<"organizations">): Promise<Row[]> {
  const rows = await Promise.all(TO_POST.map((status) => ofStatus(ctx, organizationId, status).take(PLANNED_MAX + 1)));
  return rows.flat().slice(0, PLANNED_MAX + 1);
}

type Source = { occasion: NonNullable<Row["copiedFrom"]>["occasion"]; platform: NonNullable<Row["copiedFrom"]>["platform"] };
/** The words of one of the property's own posts now; those written before each occasion kept its own are on the property. */
async function wordsOf(ctx: QueryCtx, property: Doc<"properties">, { occasion, platform }: Source): Promise<string | null> {
  const row = await ctx.db
    .query("propertySocialPosts")
    .withIndex("by_propertyId_and_occasion_and_platform", (q) => q.eq("propertyId", property._id).eq("occasion", occasion).eq("platform", platform))
    .first();
  if (row) return row.text;
  return property.socialPosts?.occasion === occasion ? property.socialPosts[platform] : null;
}

/** More than a property's own post can be (propertySocial saves at most its platform's own limit). */
const COPIED_MAX = 10_000;

const typed = { words: v.string(), places: v.array(platformValidator), day: v.string() };
function checked(post: { words: string; places: Row["platforms"]; day: string }) {
  const problem = Object.values(plannedProblems(post))[0];
  if (problem) throw new ConvexError(problem);
  return { content: post.words.trim(), platforms: [...new Set(post.places)], plannedFor: post.day, status: "scheduled" as const };
}

async function ownPost(ctx: MutationCtx, id: Id<"socialPosts">) {
  const { org, identity } = await getWritableOrg(ctx);
  const post = await ctx.db.get(id);
  if (!post || post.organizationId !== org._id) throw new ConvexError("Post not found");
  return { post, identity };
}
/** A post still to be posted, to change or delete. */
async function postToPost(ctx: MutationCtx, id: Id<"socialPosts">) {
  const { post } = await ownPost(ctx, id);
  if (post.status === "published") throw new ConvexError("This post is marked as posted. Press Undo on it first.");
  return post;
}

const postRow = v.object({
  _id: v.id("socialPosts"),
  words: v.string(),
  places: v.array(platformValidator),
  /** The day it is planned for. Null for one from before days were kept: `at` is its time, if it had one. */
  day: v.union(v.string(), v.null()),
  at: v.union(v.number(), v.null()),
  /** `toolOpen`: its stage has posts and pictures to make. */
  property: v.union(v.null(), v.object({ _id: v.id("properties"), address: v.string(), toolOpen: v.boolean() })),
  /** The property's own post says something else now than when it was copied here. */
  sourceChanged: v.boolean(),
  /** The day somebody said they posted it, and whether that is the person asking. Null until then. */
  posted: v.union(v.null(), v.object({ day: v.union(v.string(), v.null()), at: v.union(v.number(), v.null()), byYou: v.boolean() })),
});

/** Everything still to be posted, and the newest of what was. `full`: no more can be planned. */
export const planned = query({
  args: {},
  returns: v.object({ toPost: v.array(postRow), posted: v.array(postRow), morePosted: v.boolean(), full: v.boolean() }),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const properties = new Map<Id<"properties">, Doc<"properties"> | null>();
    const show = async (row: Row) => {
      const id = row.propertyId;
      if (id && !properties.has(id)) properties.set(id, await ctx.db.get(id));
      const found = id ? (properties.get(id) ?? null) : null;
      const property = found?.organizationId === org._id ? found : null;
      const posted = row.status === "published";
      const now = property && row.copiedFrom && !posted ? await wordsOf(ctx, property, row.copiedFrom) : null;
      return {
        _id: row._id,
        words: row.content,
        places: row.platforms,
        day: row.plannedFor ?? null,
        at: row.scheduledAt ?? null,
        property: property && { _id: property._id, address: property.address, toolOpen: STAGE_SOCIAL_OCCASIONS[property.stage].length > 0 },
        sourceChanged: now !== null && now !== row.copiedFrom?.text,
        posted: posted ? { day: row.postedOn ?? null, at: row.publishedAt ?? null, byYou: row.markedBy === identity.subject } : null,
      };
    };
    const open = await toPost(ctx, org._id);
    const done = await ofStatus(ctx, org._id, "published").take(POSTED_SHOWN + 1);
    const result = { toPost: [], posted: [] } as { toPost: Awaited<ReturnType<typeof show>>[]; posted: Awaited<ReturnType<typeof show>>[] };
    for (const row of open) result.toPost.push(await show(row));
    for (const row of done.slice(0, POSTED_SHOWN)) result.posted.push(await show(row));
    return { ...result, morePosted: done.length > POSTED_SHOWN, full: open.length >= PLANNED_MAX };
  },
});

/**
 * Plan a post. `from`: the property's own post its words were copied from, with what it said when the agent chose it, so
 * the screen can say when that changes, also between choosing and saving.
 */
export const plan = mutation({
  args: { ...typed, propertyId: v.optional(v.id("properties")), from: v.optional(v.object({ occasion: socialOccasion, platform: socialPlatform, text: v.string() })) },
  returns: v.id("socialPosts"),
  handler: async (ctx, { propertyId, from, ...post }) => {
    const { org } = await getWritableOrg(ctx);
    const row = checked(post);
    if ((await toPost(ctx, org._id)).length >= PLANNED_MAX) throw new ConvexError(PLANNED_FULL);
    const property = propertyId && (await propertyIn(ctx, org._id, propertyId));
    if (from && from.text.length > COPIED_MAX) throw new ConvexError("That post is too long to copy.");
    return await ctx.db.insert("socialPosts", {
      organizationId: org._id,
      ...row,
      ...(property ? { propertyId: property._id } : {}),
      ...(property && from ? { copiedFrom: from } : {}),
      createdAt: Date.now(),
    });
  },
});

/**
 * Whether a post is still there. The screen asks only about the one being changed when `planned` no longer has it: deleted,
 * or marked as posted with more than POSTED_SHOWN marked since.
 */
export const exists = query({
  args: { id: v.id("socialPosts") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return (await ctx.db.get(id))?.organizationId === org._id;
  },
});

/** Change the words, the places or the day of one not posted yet. `basedOn`: plannedVersion of what was opened. */
export const change = mutation({
  args: { id: v.id("socialPosts"), basedOn: v.string(), ...typed },
  returns: v.null(),
  handler: async (ctx, { id, basedOn, ...post }) => {
    const saved = await postToPost(ctx, id);
    if (basedOn !== plannedVersion({ words: saved.content, places: saved.platforms, day: saved.plannedFor ?? "" })) throw new ConvexError(PLANNED_CHANGED);
    await ctx.db.patch(id, { ...checked(post), errorMessage: undefined });
    return null;
  },
});

/** Delete one not posted yet. */
export const remove = mutation({
  args: { id: v.id("socialPosts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await postToPost(ctx, id);
    await ctx.db.delete(id);
    return null;
  },
});

const DAY_MS = 86_400_000;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** "I posted it": what the person says, on their own calendar day. Said twice, the first stays. */
export const markPosted = mutation({
  args: { id: v.id("socialPosts"), day: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, day }) => {
    const { post, identity } = await ownPost(ctx, id);
    if (post.status === "published") return null;
    // A day either side of the server's own: wherever the agent is, it may be tomorrow there already, or still yesterday.
    if (!isRealDate(day) || day > dayOf(Date.now() + DAY_MS)) throw new ConvexError("That day has not come yet.");
    if (day < dayOf(post.createdAt - DAY_MS)) throw new ConvexError("That day is before this post was planned.");
    await ctx.db.patch(id, { status: "published", postedOn: day, postedAt: Date.now(), markedBy: identity.subject });
    return null;
  },
});

/** Take "I posted it" back: it is still to be posted, on the day it was planned for. Refused when there is no room for it. */
export const undoPosted = mutation({
  args: { id: v.id("socialPosts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { post } = await ownPost(ctx, id);
    if (post.status !== "published") return null;
    if ((await toPost(ctx, post.organizationId)).length >= PLANNED_MAX) throw new ConvexError(PLANNED_FULL);
    const hasDay = post.plannedFor !== undefined || post.scheduledAt !== undefined;
    await ctx.db.patch(id, { status: hasDay ? "scheduled" : "draft", postedOn: undefined, postedAt: undefined, markedBy: undefined });
    return null;
  },
});

/** Posts one count reads. */
const COUNT_MAX = 2000;

/**
 * For the owner of the platform, run by hand: how many posts say "published" though nobody marked them (sample data, or
 * an earlier version's pretending), and how many of those carry an address it made up. Reads only. `more`: there were
 * more than one run reads.
 */
export const countPublished = internalQuery({
  args: {},
  returns: v.object({ published: v.number(), madeUp: v.number(), more: v.boolean() }),
  handler: async (ctx) => {
    const posts = await ctx.db.query("socialPosts").withIndex("by_status", (q) => q.eq("status", "published")).take(COUNT_MAX + 1);
    const read = posts.slice(0, COUNT_MAX).filter((post) => post.postedAt === undefined);
    const madeUp = read.filter((post) => JSON.stringify(post.platformResults ?? null).includes('"postId":"mock_')).length;
    return { published: read.length, madeUp, more: posts.length > COUNT_MAX };
  },
});

// ─── Social Account Connections ──────────────────────────────────────

/**
 * The workspace's connected social accounts: only what the Social screen shows, never a token or the account's own id.
 */
export const listAccounts = query({
  args: {},
  returns: v.array(v.object({ _id: v.id("socialAccounts"), platform: platformValidator, accountName: v.string(), isConnected: v.boolean() })),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const accounts = await ctx.db
      .query("socialAccounts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(100);
    return accounts.map(({ _id, platform, accountName, isConnected }) => ({ _id, platform, accountName, isConnected }));
  },
});

/**
 * Connecting a social account, refused: nothing here can check with Facebook, Instagram or LinkedIn that the account is
 * theirs, so nothing is saved as connected. The real sign-in saves it from the server, never from what a browser sends.
 */
export const connectAccount = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await getWritableOrg(ctx, "admin");
    throw new Error("Connecting a social account is not available yet. Nothing was saved.");
  },
});

/**
 * Disconnect a social account.
 */
export const disconnectAccount = mutation({
  args: { id: v.id("socialAccounts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const account = await ctx.db.get(args.id);
    if (!account || account.organizationId !== org._id) {
      throw new Error("Account not found");
    }
    await ctx.db.patch(args.id, {
      isConnected: false,
      accessToken: undefined,
      refreshToken: undefined,
    });
  },
});
