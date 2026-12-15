import { DAY, RateLimiter } from "@convex-dev/rate-limiter";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { checkPost } from "./lib/blogPost";
import {
  AGENT_WEBSITES,
  POSTS_A_DAY,
  POST_CHANGED,
  POST_GONE,
  SLUG_EMPTY,
  SLUG_FIXED,
  SLUG_MAX,
  SLUG_TAKEN,
  STILL_PUBLISHED,
  TITLE_MAX,
  TOO_MANY_POSTS,
  plainWords,
  slugFrom,
  tidyTitle,
} from "./lib/blogWords";

/** The most posts one page of the editor's list reads, as each is read with its whole text. */
const LIST_PAGE_ROWS = 20;

/** When a post was last saved: sent back by the editor, so a save never covers one it has not seen. */
const savedAtOf = (post: Doc<"blogPosts">) => post.updatedAt ?? post.createdAt;
/** The moment of this save, always later than the one before it. */
const nextSave = (post: Doc<"blogPosts">) => Math.max(Date.now(), savedAtOf(post) + 1);
/**
 * Once people could have linked to a post its address is kept: once agent websites are open and the post has been on
 * one. Before they open nobody can have, so a ready post keeps its address only while it is ready (Back to draft frees
 * it); a post marked ready before they open keeps its address from the moment they do.
 */
const linkedTo = (post: Doc<"blogPosts">) => AGENT_WEBSITES.open && post.publishedAt !== undefined;
const addressFixed = (post: Doc<"blogPosts">) => post.isPublished || linkedTo(post);

/** The workspace's posts, newest first, without their text. Everyone in the workspace may see them, drafts too. */
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("blogPosts"),
      title: v.string(),
      slug: v.string(),
      isPublished: v.boolean(),
      publishedAt: v.optional(v.number()),
      createdAt: v.number(),
      savedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const { numItems } = args.paginationOpts;
    if (!Number.isInteger(numItems) || numItems < 1 || numItems > LIST_PAGE_ROWS) {
      throw new ConvexError(`Ask for 1 to ${LIST_PAGE_ROWS} posts at a time.`);
    }
    const result = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((post) => ({
        _id: post._id, title: post.title, slug: post.slug, isPublished: post.isPublished,
        publishedAt: post.publishedAt, createdAt: post.createdAt, savedAt: savedAtOf(post),
      })),
    };
  },
});

/** One post with its text, for the editor. Null when it is gone or is another workspace's. */
export const get = query({
  args: { id: v.id("blogPosts") },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("blogPosts"),
      title: v.string(),
      slug: v.string(),
      slugFixed: v.boolean(),
      // The app made the address from the title, so while the post was never ready it follows the title.
      slugMade: v.boolean(),
      content: v.string(),
      isPublished: v.boolean(),
      publishedAt: v.optional(v.number()),
      savedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const post = await ctx.db.get(args.id);
    if (!post || post.organizationId !== org._id) return null;
    return {
      _id: post._id, title: post.title, slug: post.slug, slugFixed: addressFixed(post), slugMade: post.slugMade === true, content: post.content,
      isPublished: post.isPublished, publishedAt: post.publishedAt, savedAt: savedAtOf(post),
    };
  },
});

/** Whether another post of this workspace has this title, as a save would keep it. A quiet note, never a refusal. */
export const titleUsed = query({
  args: { title: v.string(), except: v.optional(v.id("blogPosts")) },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const title = tidyTitle(args.title);
    // Nothing, or longer than a save keeps: no post can have it.
    if (!title || title.length > TITLE_MAX) return false;
    const same = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId_and_title", (q) => q.eq("organizationId", org._id).eq("title", title))
      .take(2);
    return same.some((post) => post._id !== args.except);
  },
});

/** The most posts on the public list, so a long blog never makes one visit read everything. */
const PUBLIC_POSTS_MAX = 50;
/** Posts sharing one address read to find the published one. */
const SAME_SLUG_READ = 10;
/** The start of a post that its first line on the list is taken from, and how much of that line is shown. */
const EXCERPT_FROM = 5_000;
const EXCERPT_MAX = 200;

/** Whether a workspace's posts may be read by the public: agent websites are open, and it exists and is not canceled. */
async function blogOpen(ctx: QueryCtx, organizationId: Id<"organizations">): Promise<boolean> {
  if (!AGENT_WEBSITES.open) return false;
  const org = await ctx.db.get(organizationId);
  return org !== null && org.status !== "canceled";
}

/** The start of a post, never ending inside a character or inside one written as "&amp;". */
function startOf(content: string): string {
  if (content.length <= EXCERPT_FROM) return content;
  const inPair = (content.codePointAt(EXCERPT_FROM - 1) ?? 0) > 0xffff;
  return content.slice(0, inPair ? EXCERPT_FROM - 1 : EXCERPT_FROM).replace(/&[#a-z0-9]{0,8}$/i, "");
}

/** The first words of a post without its formatting. */
function excerptOf(content: string): string {
  return [...plainWords(startOf(content))].slice(0, EXCERPT_MAX).join("").trim();
}

/** The public blog list, the last to go up first: what the list prints and nothing else. Anyone can call this. */
export const listPublished = query({
  args: { organizationId: v.id("organizations") },
  returns: v.array(
    v.object({
      _id: v.id("blogPosts"),
      title: v.string(),
      slug: v.string(),
      excerpt: v.string(),
      featuredImageUrl: v.optional(v.string()),
      publishedAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await blogOpen(ctx, args.organizationId))) return [];
    const posts = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId_and_isPublished_and_publishedAt", (q) => q.eq("organizationId", args.organizationId).eq("isPublished", true))
      .order("desc")
      .take(PUBLIC_POSTS_MAX);
    return posts.map(({ _id, title, slug, content, featuredImageUrl, publishedAt }) => ({
      _id, title, slug, excerpt: excerptOf(content), featuredImageUrl, publishedAt,
    }));
  },
});

/** One published post by its address: what the post's page prints and nothing else. Anyone can call this. */
export const getBySlug = query({
  args: { organizationId: v.id("organizations"), slug: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      title: v.string(),
      content: v.string(),
      featuredImageUrl: v.optional(v.string()),
      publishedAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await blogOpen(ctx, args.organizationId))) return null;
    const posts = await ctx.db
      .query("blogPosts")
      .withIndex("by_organizationId_slug", (q) => q.eq("organizationId", args.organizationId).eq("slug", args.slug))
      .take(SAME_SLUG_READ);
    const post = posts.find((one) => one.isPublished);
    if (!post) return null;
    return { title: post.title, content: post.content, featuredImageUrl: post.featuredImageUrl, publishedAt: post.publishedAt };
  },
});

const newPosts = new RateLimiter(components.rateLimiter, {
  blogPostStarted: { kind: "fixed window", rate: POSTS_A_DAY, period: DAY },
});

/** Whether another post of this workspace, a draft too, has this address. Read in the save itself, so two at once cannot both get it. */
async function slugTaken(ctx: MutationCtx, organizationId: Id<"organizations">, slug: string, own?: Id<"blogPosts">): Promise<boolean> {
  const same = await ctx.db
    .query("blogPosts")
    .withIndex("by_organizationId_slug", (q) => q.eq("organizationId", organizationId).eq("slug", slug))
    .take(2);
  return same.some((post) => post._id !== own);
}

/** The address someone typed, as an address, or a refusal. */
async function typedSlug(ctx: MutationCtx, organizationId: Id<"organizations">, typed: string, own?: Id<"blogPosts">): Promise<string> {
  const slug = slugFrom(typed);
  if (!slug) throw new ConvexError(SLUG_EMPTY);
  if (await slugTaken(ctx, organizationId, slug, own)) throw new ConvexError(SLUG_TAKEN);
  return slug;
}

/** Numbers tried after a taken address before the time is used instead. */
const SLUG_NUMBERS = 20;

/**
 * A free address made from the title: "market-update", then "market-update-2" and so on. `own`: the post it is for,
 * whose own address counts as free.
 */
async function slugFromTitle(ctx: MutationCtx, organizationId: Id<"organizations">, title: string, own?: Id<"blogPosts">): Promise<string> {
  const base = slugFrom(title) || "post";
  if (!(await slugTaken(ctx, organizationId, base, own))) return base;
  const ended = (end: string) => `${slugFrom(title, SLUG_MAX - end.length - 1) || "post"}-${end}`;
  for (let number = 2; number <= SLUG_NUMBERS; number++) {
    const slug = ended(String(number));
    if (!(await slugTaken(ctx, organizationId, slug, own))) return slug;
  }
  return await typedSlug(ctx, organizationId, ended(Date.now().toString(36)), own);
}

/** Never marked ready: nobody can have linked to it, and its address is still the one it started with or was given. */
const neverReady = (post: Doc<"blogPosts">) => !post.isPublished && post.publishedAt === undefined;

/**
 * The workspace and a post of its own to change. The blog is part of the website, which "Can edit" cannot change
 * (lib/team.ts ACCESS_CHOICES), so this and create need an admin.
 */
async function ownPost(ctx: MutationCtx, id: Id<"blogPosts">): Promise<{ org: Doc<"organizations">; post: Doc<"blogPosts"> }> {
  const { org } = await getWritableOrg(ctx, "admin");
  const post = await ctx.db.get(id);
  if (!post || post.organizationId !== org._id) throw new ConvexError(POST_GONE);
  return { org, post };
}

/** Start a post, as a draft or straight onto the website. Without an address it gets one from its title. */
export const create = mutation({
  args: {
    title: v.string(),
    slug: v.optional(v.string()),
    content: v.string(),
    isPublished: v.boolean(),
  },
  returns: v.id("blogPosts"),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const { title, content } = checkPost({ title: args.title, content: args.content, published: args.isPublished });
    const made = !args.slug?.trim();
    const slug = made ? await slugFromTitle(ctx, org._id, title) : await typedSlug(ctx, org._id, args.slug ?? "");
    if (!(await newPosts.limit(ctx, "blogPostStarted", { key: org._id })).ok) throw new ConvexError(TOO_MANY_POSTS);
    const now = Date.now();
    return await ctx.db.insert("blogPosts", {
      organizationId: org._id,
      title,
      slug,
      ...(made ? { slugMade: true } : {}),
      content,
      isPublished: args.isPublished,
      publishedAt: args.isPublished ? now : undefined,
      createdAt: now,
    });
  },
});

/**
 * Save a post's words. On a published post they are on the website at once. Without an address it keeps its own. A
 * post never marked ready gets one from its title for a blank address, and follows a new title until one is typed.
 */
export const update = mutation({
  args: { id: v.id("blogPosts"), title: v.string(), content: v.string(), slug: v.optional(v.string()), savedAt: v.number() },
  returns: v.object({ slug: v.string(), savedAt: v.number() }),
  handler: async (ctx, args) => {
    const { org, post } = await ownPost(ctx, args.id);
    if (savedAtOf(post) !== args.savedAt) throw new ConvexError(POST_CHANGED);
    const { title, content } = checkPost({ title: args.title, content: args.content, published: post.isPublished });
    let slug = post.slug;
    // Whether the app made the address: kept on the post, never guessed from how the address looks.
    let slugMade = post.slugMade;
    const typed = args.slug?.trim();
    if (typed && typed !== post.slug && slugFrom(typed) !== post.slug) {
      if (addressFixed(post)) throw new ConvexError(SLUG_FIXED);
      slug = await typedSlug(ctx, org._id, typed, post._id);
      slugMade = undefined;
    } else if (args.slug !== undefined && neverReady(post)) {
      // Never marked ready only: one that is or has been ready keeps its address here. The box emptied: made from the
      // title. The box as it was, and an address the app made: it follows a new title.
      const follows = typed !== undefined && typed !== "" && title !== post.title && post.slugMade === true;
      if (!typed || follows) {
        slug = await slugFromTitle(ctx, org._id, title, post._id);
        slugMade = true;
      }
    }
    const updatedAt = nextSave(post);
    await ctx.db.patch(post._id, { title, content, slug, slugMade, updatedAt });
    return { slug, savedAt: updatedAt };
  },
});

/** Put a post on the website as it was last saved. Its first date stays when it goes back up. Pressed twice, it stays up. */
export const publish = mutation({
  args: { id: v.id("blogPosts"), savedAt: v.number() },
  returns: v.object({ savedAt: v.number() }),
  handler: async (ctx, args) => {
    const { org, post } = await ownPost(ctx, args.id);
    if (post.isPublished) return { savedAt: savedAtOf(post) };
    // Only what the person has seen goes up.
    if (savedAtOf(post) !== args.savedAt) throw new ConvexError(POST_CHANGED);
    const { title, content } = checkPost({ title: post.title, content: post.content, published: true });
    // Drafts kept before addresses were checked may share one, or have one that is not an address, and one changed after
    // Back to draft is checked too: it is tidied now, as nobody can have linked to it yet.
    const slug = linkedTo(post) ? post.slug : await typedSlug(ctx, org._id, post.slug, post._id);
    const updatedAt = nextSave(post);
    // Ready: the address is no longer the app's to move (slugMade cleared), whatever becomes of the never-ready rule.
    await ctx.db.patch(post._id, {
      title, content, slug, slugMade: undefined, isPublished: true, publishedAt: post.publishedAt ?? Date.now(), updatedAt,
    });
    return { savedAt: updatedAt };
  },
});

/** Take a post off the website and keep it as a draft, with its address and its first date. */
export const unpublish = mutation({
  args: { id: v.id("blogPosts") },
  returns: v.object({ savedAt: v.number() }),
  handler: async (ctx, args) => {
    const { post } = await ownPost(ctx, args.id);
    if (!post.isPublished) return { savedAt: savedAtOf(post) };
    const updatedAt = nextSave(post);
    // A post from before dates were kept still counts as one that has been up.
    await ctx.db.patch(post._id, { isPublished: false, publishedAt: post.publishedAt ?? post.createdAt, updatedAt });
    return { savedAt: updatedAt };
  },
});

/** Delete a draft for good. A post on the website has to come off it first, and one saved since it was seen stays. */
export const remove = mutation({
  args: { id: v.id("blogPosts"), savedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { post } = await ownPost(ctx, args.id);
    if (post.isPublished) throw new ConvexError(STILL_PUBLISHED);
    if (savedAtOf(post) !== args.savedAt) throw new ConvexError(POST_CHANGED);
    await ctx.db.delete(post._id);
    return null;
  },
});
