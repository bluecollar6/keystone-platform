import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { SHOWINGS_MAX, cleanShowing, dayAfter, newestFirst, showingProblem, type ShowingTerms } from "./lib/showings";

/**
 * The showings logged on a property and what the showing agents said. Anyone in the workspace may read them and make
 * the seller update; only members who may edit can change them. Nothing here sends anything or interprets anything.
 */

const terms = {
  date: v.string(),
  time: v.string(),
  showingAgent: v.optional(v.string()),
  brokerage: v.optional(v.string()),
  interest: v.optional(v.union(v.literal("interested"), v.literal("notInterested"))),
  priceCameUp: v.boolean(),
  conditionCameUp: v.boolean(),
  feedback: v.optional(v.string()),
  followUp: v.boolean(),
};

async function propertyIn(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">) {
  const property = await ctx.db.get(propertyId);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

async function showingIn(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"propertyShowings">) {
  const showing = await ctx.db.get(id);
  if (!showing || showing.organizationId !== organizationId) throw new Error("Showing not found");
  return showing;
}

async function showingsOf(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("propertyShowings")
    .withIndex("by_propertyId_and_date_and_time", (q) => q.eq("propertyId", propertyId))
    .take(SHOWINGS_MAX + 1);
}

function checked(input: ShowingTerms): ShowingTerms {
  const clean = cleanShowing(input);
  // The server cannot know the agent's time zone: it allows one day past its own today; the screen uses the agent's.
  const problem = showingProblem(clean, dayAfter(new Date().toISOString().slice(0, 10)));
  if (problem) throw new Error(problem);
  return clean;
}

const termsOf = ({ _id, _creationTime, organizationId, propertyId, createdAt, updatedBy, ...rest }: Doc<"propertyShowings">) => {
  void [organizationId, propertyId, createdAt, updatedBy];
  return { _id, _creationTime, ...rest };
};

export const list = query({
  args: { propertyId: v.id("properties") },
  returns: v.array(
    v.object({ _id: v.id("propertyShowings"), _creationTime: v.number(), ...terms, offSellerUpdate: v.optional(v.boolean()), updatedAt: v.number() }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const showings = await showingsOf(ctx, args.propertyId);
    return showings
      .filter((showing) => showing.organizationId === org._id)
      .map(termsOf)
      .sort(newestFirst);
  },
});

/** Only which showings there are, for the property page's link and its reopen-the-draft rule (the section reads the list). */
export const ids = query({
  args: { propertyId: v.id("properties") },
  returns: v.array(v.id("propertyShowings")),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const showings = await showingsOf(ctx, args.propertyId);
    return showings.filter((showing) => showing.organizationId === org._id).map((showing) => showing._id);
  },
});

export const add = mutation({
  args: { propertyId: v.id("properties"), terms: v.object(terms) },
  returns: v.id("propertyShowings"),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const showings = await showingsOf(ctx, args.propertyId);
    if (showings.length >= SHOWINGS_MAX) {
      throw new Error(`A property holds up to ${SHOWINGS_MAX} showings. Remove an old one to log another.`);
    }
    const now = Date.now();
    return await ctx.db.insert("propertyShowings", {
      organizationId: org._id,
      propertyId: args.propertyId,
      ...checked(args.terms),
      createdAt: now,
      updatedAt: now,
      updatedBy: identity.subject,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("propertyShowings"),
    terms: v.object(terms),
    /** The saved copy the screen last showed (its updatedAt). */
    basedOn: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const showing = await showingIn(ctx, org._id, args.id);
    // Someone else saved since this screen last showed it: never write over details nobody here has seen.
    if (showing.updatedAt !== args.basedOn) {
      throw new Error("This showing was just saved somewhere else. Your details are still on the screen: check them and save again.");
    }
    const clean = checked(args.terms);
    // Every detail is replaced, so one cleared on the screen is cleared here too; being left off the seller update is
    // not one of the details, and stays as it was.
    await ctx.db.replace(showing._id, {
      organizationId: showing.organizationId,
      propertyId: showing.propertyId,
      createdAt: showing.createdAt,
      ...(showing.offSellerUpdate ? { offSellerUpdate: true } : {}),
      ...clean,
      updatedAt: Math.max(Date.now(), showing.updatedAt + 1),
      updatedBy: identity.subject,
    });
    return null;
  },
});

/** Leave a showing off the seller update, or put it back. One tick: nothing else about the showing changes. */
export const setOffSellerUpdate = mutation({
  args: { id: v.id("propertyShowings"), off: v.boolean(), basedOn: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const showing = await showingIn(ctx, org._id, args.id);
    if (showing.updatedAt !== args.basedOn) {
      throw new Error("This showing was just saved somewhere else. Your details are still on the screen: check them and save again.");
    }
    await ctx.db.patch(showing._id, {
      offSellerUpdate: args.off ? true : undefined,
      updatedAt: Math.max(Date.now(), showing.updatedAt + 1),
      updatedBy: identity.subject,
    });
    return null;
  },
});

/**
 * Tick or untick "I still need to get back to this agent", alone (Today's Done and its Undo, A13). The same fact as
 * the tick on the showing, so the showings list changes with it. Never over a copy saved elsewhere since, or one that
 * is gone: that is an answer (`ok: false`), not an error, because a live site hides an error's words and Today says
 * why. Returns the showing's new updatedAt, for an Undo.
 */
export const setFollowUp = mutation({
  args: { id: v.id("propertyShowings"), followUp: v.boolean(), basedOn: v.number() },
  returns: v.union(v.object({ ok: v.literal(true), updatedAt: v.number() }), v.object({ ok: v.literal(false) })),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const showing = await ctx.db.get(args.id);
    // Another workspace's showing answers exactly as one that is gone.
    if (!showing || showing.organizationId !== org._id || showing.updatedAt !== args.basedOn) return { ok: false as const };
    const updatedAt = Math.max(Date.now(), showing.updatedAt + 1);
    await ctx.db.patch(showing._id, { followUp: args.followUp, updatedAt, updatedBy: identity.subject });
    return { ok: true as const, updatedAt };
  },
});

export const remove = mutation({
  args: { id: v.id("propertyShowings") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const showing = await showingIn(ctx, org._id, args.id);
    await ctx.db.delete(showing._id);
    return null;
  },
});
