import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { styleOf } from "./personalize";
import { SHOWINGS_MAX } from "./lib/showings";
import { SOCIAL_PLATFORM_KEYS, type SocialOccasion } from "./lib/propertyStages";
import {
  LIVE_OCCASIONS,
  PRICE_CHANGES_MAX,
  centsOf,
  changeProblem,
  earlierPricesIn,
  netSheetEarlier,
  type StillShows,
  formatPriceCents,
  remindersFor,
  whatStillShows,
  type SavedPost,
} from "./lib/priceChange";

/**
 * A new asking price on a Live property, kept for the record: the old price, the new one, when and who. The
 * property's price is set in the same step. Nothing here rewrites, regenerates or posts anything: `remake` only says
 * which of the agent's saved words still name an earlier price of this property, and the agent remakes them in the
 * existing tools. Anyone in the workspace may read the history; only members who may edit change the price.
 */

const reminder = v.union(v.literal("flyer"), v.literal("pictures"), v.literal("reels"), v.literal("otherPosts"), v.literal("mls"));
const occasion = v.union(v.literal("just_listed"), v.literal("open_house"), v.literal("price_change"), v.literal("under_contract"), v.literal("sold"));
const platform = v.union(v.literal("facebook"), v.literal("instagram"), v.literal("short"));
/** Saved posts read per property: far more than the 15 one property can have (5 occasions, 3 platforms). */
const POSTS_READ = 60;

async function propertyIn(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">) {
  const property = await ctx.db.get(propertyId);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

async function changesOf(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("propertyPriceChanges")
    .withIndex("by_propertyId_and_at", (q) => q.eq("propertyId", propertyId))
    .order("desc")
    .take(PRICE_CHANGES_MAX);
}

/**
 * One row in the price history for a new asking price on a Live property: from the price it had, now (after the
 * latest row), by whom. The New price tool and Property info both write it. Nothing is written when the property is
 * not Live, had no price (a first price is not a change), is losing its price, keeps the same price, or already has
 * the most rows on record (the history then says the change has no date on record). True when a row was written.
 */
export async function recordPriceChange(ctx: MutationCtx, property: Doc<"properties">, newDollars: number | undefined, by: string) {
  if (property.stage !== "live" || property.listPrice === undefined || newDollars === undefined) return false;
  const fromCents = centsOf(property.listPrice);
  const toCents = centsOf(newDollars);
  if (fromCents === toCents) return false;
  const rows = await changesOf(ctx, property._id);
  if (rows.length >= PRICE_CHANGES_MAX) return false;
  await ctx.db.insert("propertyPriceChanges", {
    organizationId: property.organizationId,
    propertyId: property._id,
    fromCents,
    toCents,
    at: Math.max(Date.now(), (rows[0]?.at ?? 0) + 1),
    by,
  });
  return true;
}

const stalePrice = (currentDollars: number | undefined) =>
  currentDollars === undefined
    ? "The price was cleared somewhere else while you were typing. Look at it, then try again."
    : `The price was changed somewhere else to ${formatPriceCents(centsOf(currentDollars))} while you were typing. Look at it, then try again.`;

/** The posts as Social posts shows them: its own rows, and the older single copy for an occasion with no rows. */
async function savedPosts(ctx: QueryCtx | MutationCtx, property: Doc<"properties">) {
  const rows = await ctx.db
    .query("propertySocialPosts")
    .withIndex("by_propertyId_and_occasion_and_platform", (q) => q.eq("propertyId", property._id))
    .take(POSTS_READ);
  const posts: (SavedPost & { at: number; note?: string })[] = rows.map((row) => ({
    occasion: row.occasion,
    platform: row.platform,
    text: row.text,
    note: row.note,
    at: row.updatedAt,
  }));
  const old = property.socialPosts;
  if (old && !rows.some((row) => row.occasion === old.occasion)) {
    for (const key of SOCIAL_PLATFORM_KEYS) posts.push({ occasion: old.occasion, platform: key, text: old[key], note: old.note, at: old.generatedAt });
  }
  return posts;
}

/** Posts written before the change for occasions Social posts does not show on Live. */
function otherPostsOf<T extends { occasion: SocialOccasion; at: number }>(posts: T[], before: number): T[] {
  return posts.filter((post) => !LIVE_OCCASIONS.includes(post.occasion) && post.at < before);
}
const occasionsOf = (posts: { occasion: SocialOccasion }[]) => [...new Set(posts.map((post) => post.occasion))];

/** The history, for Price history and for the reminders. Light: one bounded read and the people's names. */
export const history = query({
  args: { propertyId: v.id("properties") },
  returns: v.object({
    stage: v.string(),
    priceCents: v.union(v.number(), v.null()),
    changes: v.array(
      v.object({
        _id: v.id("propertyPriceChanges"),
        fromCents: v.number(),
        toCents: v.number(),
        at: v.number(),
        byName: v.union(v.string(), v.null()),
        recordedAfterwards: v.boolean(),
        doneItems: v.array(reminder),
      }),
    ),
    /** The price now differs from the latest recorded change: changed without a dated record (not Live, at the most rows, or the listing fill). */
    untracked: v.boolean(),
    /** The price was removed in Property info after a change. */
    cleared: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    const rows = await changesOf(ctx, property._id);
    const names = new Map<string, string | null>();
    for (const row of rows) {
      if (names.has(row.by)) continue;
      const user = await ctx.db
        .query("users")
        .withIndex("by_organizationId_and_clerkUserId", (q) => q.eq("organizationId", org._id).eq("clerkUserId", row.by))
        .unique();
      names.set(row.by, user?.name?.trim() || null);
    }
    const priceCents = typeof property.listPrice === "number" ? centsOf(property.listPrice) : null;
    const latest = rows[0];
    return {
      stage: property.stage,
      priceCents,
      changes: rows.map((row) => ({
        _id: row._id,
        fromCents: row.fromCents,
        toCents: row.toCents,
        at: row.at,
        byName: names.get(row.by) ?? null,
        recordedAfterwards: row.recordedAfterwards === true,
        doneItems: row.doneItems ?? [],
      })),
      untracked: Boolean(latest && priceCents !== null && priceCents !== latest.toCents),
      cleared: Boolean(latest && priceCents === null),
    };
  },
});

/**
 * What still names an earlier price, once a change is on record, on a Live property. Null otherwise. Asked only by
 * people who can edit (the screen skips it for others).
 */
export const remake = query({
  args: { propertyId: v.id("properties") },
  returns: v.union(
    v.null(),
    v.object({
      stillShows: v.array(
        v.union(
          v.object({
            kind: v.literal("description"),
            found: v.array(v.string()),
            parts: v.array(v.object({ part: v.union(v.literal("headline"), v.literal("description"), v.literal("points")), found: v.array(v.string()) })),
          }),
          v.object({ kind: v.literal("flyerWords"), found: v.array(v.string()) }),
          v.object({ kind: v.literal("post"), occasion, platform, found: v.array(v.string()) }),
          v.object({ kind: v.literal("priceNote"), found: v.array(v.string()), where: v.array(v.union(v.literal("social"), v.literal("pictures"))) }),
          v.object({ kind: v.literal("netSheet"), found: v.array(v.string()) }),
        ),
      ),
      /** Each occasion of posts written before the change that Live does not show, with the earlier prices they say. */
      otherPosts: v.array(v.object({ occasion, found: v.array(v.string()) })),
      look: v.object({
        flyerShow: v.union(v.boolean(), v.null()),
        flyerShowDefault: v.union(v.boolean(), v.null()),
        flyerShowPrice: v.union(v.boolean(), v.null()),
        photoCount: v.number(),
        reelCount: v.number(),
      }),
    }),
  ),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    if (property.stage !== "live") return null;
    const rows = await changesOf(ctx, property._id);
    const latest = rows[0];
    if (!latest) return null;
    const posts = await savedPosts(ctx, property);
    const priceCents = typeof property.listPrice === "number" ? centsOf(property.listPrice) : null;

    // Where the new price typed for Price change posts is filled in from: Social posts starts from the first of
    // them it shows; Picture posts from the copy kept on the property.
    const notes = new Map<string, ("social" | "pictures")[]>();
    const socialNote = posts.find((post) => post.occasion === "price_change")?.note;
    if (socialNote) notes.set(socialNote, ["social"]);
    const old = property.socialPosts;
    if (old?.occasion === "price_change" && old.note) notes.set(old.note, [...(notes.get(old.note) ?? []), "pictures"]);

    const recordedCents = rows.flatMap((row) => [row.fromCents, row.toCents]);
    // The seller net sheet, read through its own saved sale price (one per property).
    const sheet = await ctx.db
      .query("sellerNetSheets")
      .withIndex("by_propertyId", (q) => q.eq("propertyId", property._id))
      .unique();
    const sheetSays = priceCents !== null && sheet?.organizationId === org._id ? netSheetEarlier(sheet.salePriceCents, recordedCents, priceCents) : null;

    const stillShows: StillShows[] =
      priceCents === null
        ? []
        : whatStillShows({
            currentCents: priceCents,
            recordedCents,
            listing: { headline: property.headline, description: property.description, sellingPoints: property.sellingPoints },
            flyerWords: property.flyer
              ? { headline: property.flyer.headline, description: property.flyer.description, points: property.flyer.points }
              : null,
            posts,
            priceNotes: [...notes].map(([note, where]) => ({ note, where })),
          });
    if (sheetSays) stillShows.push({ kind: "netSheet", found: [sheetSays] });
    const style = await styleOf(ctx, org._id, identity.subject);
    const others = otherPostsOf(posts, latest.at);
    return {
      stillShows,
      otherPosts: occasionsOf(others).map((occasion) => ({
        occasion,
        found:
          priceCents === null
            ? []
            : earlierPricesIn(
                others.filter((post) => post.occasion === occasion).map((post) => post.text),
                recordedCents,
                priceCents,
              ),
      })),
      look: {
        flyerShow: property.flyer?.show?.price ?? null,
        flyerShowDefault: style?.flyerShowDefaults?.price ?? null,
        flyerShowPrice: style?.flyerShowPrice ?? null,
        photoCount: property.photoCount,
        reelCount: property.video?.reels?.length ?? 0,
      },
    };
  },
});

/** How often price came up in the logged showings: for the agent, asked only while the New price panel is open. */
export const showingsFact = query({
  args: { propertyId: v.id("properties") },
  returns: v.object({ logged: v.number(), priceCameUp: v.number() }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    const showings = await ctx.db
      .query("propertyShowings")
      .withIndex("by_propertyId_and_date_and_time", (q) => q.eq("propertyId", property._id))
      .take(SHOWINGS_MAX);
    return { logged: showings.length, priceCameUp: showings.filter((showing) => showing.priceCameUp).length };
  },
});

/** Change the asking price of a Live property and keep the old one on record. `basedOn` is the price on screen, in dollars. */
export const change = mutation({
  args: { propertyId: v.id("properties"), newCents: v.number(), basedOn: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    if (property.stage !== "live") throw new Error("A new price is recorded on a Live property only.");
    if (property.listPrice !== args.basedOn) throw new Error(stalePrice(property.listPrice));
    const currentCents = centsOf(property.listPrice);
    const problem = changeProblem(currentCents, args.newCents);
    if (problem) throw new Error(problem);
    const rows = await changesOf(ctx, property._id);
    if (rows.length >= PRICE_CHANGES_MAX) throw new Error(`This property already has ${PRICE_CHANGES_MAX} price changes on record.`);
    // Every check above holds, so the row is written.
    await recordPriceChange(ctx, property, args.newCents / 100, identity.subject);
    await ctx.db.patch(property._id, { listPrice: args.newCents / 100 });
    return null;
  },
});

/** A price changed in Property info, put in the history from the last recorded price, stamped now and marked as such. */
export const addToHistory = mutation({
  args: { propertyId: v.id("properties"), basedOn: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    if (property.stage !== "live") throw new Error("A new price is recorded on a Live property only.");
    if (property.listPrice !== args.basedOn) throw new Error(stalePrice(property.listPrice));
    const rows = await changesOf(ctx, property._id);
    const latest = rows[0];
    if (!latest) throw new Error("There is no earlier price on record to start from.");
    const currentCents = centsOf(property.listPrice);
    if (currentCents === latest.toCents) throw new Error("This price is already in the history.");
    if (rows.length >= PRICE_CHANGES_MAX) throw new Error(`This property already has ${PRICE_CHANGES_MAX} price changes on record.`);
    await ctx.db.insert("propertyPriceChanges", {
      organizationId: org._id,
      propertyId: property._id,
      fromCents: latest.toCents,
      toCents: currentCents,
      at: Math.max(Date.now(), latest.at + 1),
      by: identity.subject,
      recordedAfterwards: true,
    });
    return null;
  },
});

/** Tick or untick one reminder after the latest change. Only the latest change has a list, and only what applies is ticked. */
export const setDone = mutation({
  args: { changeId: v.id("propertyPriceChanges"), item: reminder, done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const row = await ctx.db.get(args.changeId);
    if (!row || row.organizationId !== org._id) throw new Error("Price change not found");
    const property = await propertyIn(ctx, org._id, row.propertyId);
    const [latest] = await changesOf(ctx, property._id);
    if (latest?._id !== row._id) throw new Error("Only the latest price change has a list to tick.");
    if (args.done) {
      const style = await styleOf(ctx, org._id, identity.subject);
      const applies = remindersFor({
        picturesShowPrice: style?.flyerShowPrice !== false,
        photoCount: property.photoCount,
        reelCount: property.video?.reels?.length ?? 0,
        otherOccasions: occasionsOf(otherPostsOf(await savedPosts(ctx, property), row.at)),
      });
      if (!applies.includes(args.item)) throw new Error("That is not on the list for this property.");
    }
    const kept = (row.doneItems ?? []).filter((item) => item !== args.item);
    const doneItems = args.done ? [...kept, args.item] : kept;
    await ctx.db.patch(row._id, { doneItems: doneItems.length ? doneItems : undefined });
    return null;
  },
});
