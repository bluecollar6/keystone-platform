import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { OFFERS_MAX, WITHDRAWN_BY_MISTAKE_MS, cleanOffer, offerProblem, type OfferTerms } from "./lib/offers";

/**
 * The offers on a property, kept in the agent's own order. Anyone in the workspace may read and print them; only
 * members who may edit can change them. Nothing here ranks, sorts by price or works anything out.
 */

const terms = {
  label: v.string(),
  priceCents: v.number(),
  financing: v.optional(
    v.union(v.literal("cash"), v.literal("conventional"), v.literal("fha"), v.literal("va"), v.literal("usda"), v.literal("other")),
  ),
  financingOther: v.optional(v.string()),
  downPaymentCents: v.optional(v.number()),
  downPaymentPercentHundredths: v.optional(v.number()),
  earnestMoneyCents: v.optional(v.number()),
  closingDate: v.optional(v.string()),
  contingencies: v.object({
    inspection: v.boolean(),
    financing: v.boolean(),
    appraisal: v.boolean(),
    saleOfBuyersHome: v.boolean(),
  }),
  noContingencies: v.optional(v.boolean()),
  otherContingencies: v.optional(v.string()),
  contingencyNotes: v.optional(v.string()),
  concessionsCents: v.optional(v.number()),
  escalationUpToCents: v.optional(v.number()),
  escalationByCents: v.optional(v.number()),
  escalationNotes: v.optional(v.string()),
  notes: v.optional(v.string()),
};

async function propertyIn(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">) {
  const property = await ctx.db.get(propertyId);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

async function offerIn(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"propertyOffers">) {
  const offer = await ctx.db.get(id);
  if (!offer || offer.organizationId !== organizationId) throw new Error("Offer not found");
  return offer;
}

async function offersOf(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("propertyOffers")
    .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId))
    .take(OFFERS_MAX + 1);
}

function checked(input: OfferTerms): OfferTerms {
  const clean = cleanOffer(input);
  const problem = offerProblem(clean);
  if (problem) throw new Error(problem);
  return clean;
}

const termsOf = ({ _id, _creationTime, organizationId, propertyId, position, createdAt, updatedBy, ...rest }: Doc<"propertyOffers">) => {
  void [_creationTime, organizationId, propertyId, position, createdAt, updatedBy];
  return { _id, ...rest };
};

export const list = query({
  args: { propertyId: v.id("properties") },
  returns: v.array(
    v.object({
      _id: v.id("propertyOffers"),
      ...terms,
      withdrawnAt: v.optional(v.number()),
      onSellerPage: v.optional(v.boolean()),
      backIn: v.optional(v.object({ withdrawnAt: v.number(), backAt: v.number(), onSellerPage: v.optional(v.boolean()) })),
      updatedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const offers = await offersOf(ctx, args.propertyId);
    return offers.filter((offer) => offer.organizationId === org._id).map(termsOf);
  },
});

export const add = mutation({
  args: { propertyId: v.id("properties"), terms: v.object(terms) },
  returns: v.id("propertyOffers"),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const offers = await offersOf(ctx, args.propertyId);
    if (offers.length >= OFFERS_MAX) throw new Error(`A property holds up to ${OFFERS_MAX} offers. Remove one to add another.`);
    const now = Date.now();
    return await ctx.db.insert("propertyOffers", {
      organizationId: org._id,
      propertyId: args.propertyId,
      position: (offers[offers.length - 1]?.position ?? 0) + 1,
      ...checked(args.terms),
      createdAt: now,
      updatedAt: now,
      updatedBy: identity.subject,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("propertyOffers"),
    terms: v.object(terms),
    /** The saved copy the screen last showed (its updatedAt). */
    basedOn: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const offer = await offerIn(ctx, org._id, args.id);
    // Someone else saved since this screen last showed the offer: never write over terms nobody here has seen.
    if (offer.updatedAt !== args.basedOn) {
      throw new Error("This offer was just saved somewhere else. Your terms are still on the screen: check them and save again.");
    }
    const clean = checked(args.terms);
    // Every term is replaced, so a term cleared on the screen is cleared here too.
    await ctx.db.replace(offer._id, {
      organizationId: offer.organizationId,
      propertyId: offer.propertyId,
      position: offer.position,
      createdAt: offer.createdAt,
      // Withdrawn is not a term: saving the terms of a withdrawn offer keeps it withdrawn (and on the page or not).
      ...(offer.withdrawnAt !== undefined ? { withdrawnAt: offer.withdrawnAt } : {}),
      ...(offer.onSellerPage ? { onSellerPage: true } : {}),
      ...(offer.backIn ? { backIn: offer.backIn } : {}),
      ...clean,
      updatedAt: Math.max(Date.now(), offer.updatedAt + 1),
      updatedBy: identity.subject,
    });
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("propertyOffers") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const offer = await offerIn(ctx, org._id, args.id);
    await ctx.db.delete(offer._id);
    return null;
  },
});

/**
 * Marks an offer withdrawn, or not: it stays on file and on the screen. Not a change to its terms, so updatedAt
 * stays (an editor open elsewhere is not told the terms were saved). Un-withdrawing forgets the seller's-page tick.
 * Either press taken back within ten minutes was a slip, and leaves the offer as it was before it.
 */
export const withdraw = mutation({
  args: { id: v.id("propertyOffers"), withdrawn: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const offer = await offerIn(ctx, org._id, args.id);
    if (args.withdrawn) {
      if (offer.withdrawnAt !== undefined) return null;
      const now = Date.now();
      const { backIn } = offer;
      // Put back in by mistake and marked withdrawn again within minutes: it never came back, so it is withdrawn from
      // the day it was, with its seller's-page tick, and there is nothing to note.
      const slip = backIn !== undefined && now - backIn.backAt <= WITHDRAWN_BY_MISTAKE_MS;
      await ctx.db.patch(
        offer._id,
        slip ? { withdrawnAt: backIn.withdrawnAt, onSellerPage: backIn.onSellerPage ? true : undefined, backIn: undefined } : { withdrawnAt: now },
      );
    } else if (offer.withdrawnAt !== undefined) {
      const backAt = Date.now();
      // When it was withdrawn and when it came back are kept, for the agent's screen only. Taken back within minutes,
      // it was a slip and the buyer never withdrew: nothing is noted, and an earlier note stays.
      const note =
        backAt - offer.withdrawnAt > WITHDRAWN_BY_MISTAKE_MS
          ? { backIn: { withdrawnAt: offer.withdrawnAt, backAt, ...(offer.onSellerPage ? { onSellerPage: true } : {}) } }
          : {};
      await ctx.db.patch(offer._id, { withdrawnAt: undefined, onSellerPage: undefined, ...note });
    }
    return null;
  },
});

/** Puts a withdrawn offer back on the seller's page, headed "(withdrawn)", or takes it off again. */
export const showOnSellerPage = mutation({
  args: { id: v.id("propertyOffers"), on: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const offer = await offerIn(ctx, org._id, args.id);
    if (offer.withdrawnAt === undefined) throw new Error("Only a withdrawn offer can be ticked on or off the seller's page.");
    await ctx.db.patch(offer._id, { onSellerPage: args.on ? true : undefined });
    return null;
  },
});

/** One place earlier or later in the agent's own order. Positions only change here, never by price. */
export const move = mutation({
  args: { id: v.id("propertyOffers"), direction: v.union(v.literal("earlier"), v.literal("later")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const offer = await offerIn(ctx, org._id, args.id);
    const offers = await offersOf(ctx, offer.propertyId);
    const at = offers.findIndex((other) => other._id === offer._id);
    const neighbour = offers[args.direction === "earlier" ? at - 1 : at + 1];
    if (!neighbour) return null;
    await ctx.db.patch(offer._id, { position: neighbour.position });
    await ctx.db.patch(neighbour._id, { position: offer.position });
    return null;
  },
});
