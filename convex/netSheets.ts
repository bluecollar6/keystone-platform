import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { concessionsFromLeftOut, netSheetProblem, recordConcessionsFrom, recordPriceFrom } from "./lib/netSheet";

/**
 * The seller net sheet on a property: the agent's sale price and costs, saved as they typed them. Anyone in the
 * workspace may read and print it; only members who may edit can change it.
 */

const line = v.object({
  key: v.string(),
  label: v.string(),
  credit: v.boolean(),
  amountCents: v.optional(v.number()),
  percentHundredths: v.optional(v.number()),
  showUnknown: v.optional(v.boolean()),
});

const priceFrom = v.object({
  offerId: v.id("propertyOffers"),
  label: v.string(),
  priceCents: v.number(),
  concessionsCents: v.optional(v.number()),
  termsAt: v.number(),
  kept: v.optional(v.object({ priceCents: v.number(), concessionsCents: v.optional(v.number()), at: v.number() })),
});
const concessionsFrom = v.object({
  offerId: v.id("propertyOffers"),
  label: v.string(),
  cents: v.number(),
  termsAt: v.number(),
  kept: v.optional(v.literal(true)),
});

async function propertyIn(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">) {
  const property = await ctx.db.get(propertyId);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

async function sheetFor(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("sellerNetSheets")
    .withIndex("by_propertyId", (q) => q.eq("propertyId", propertyId))
    .unique();
}

export const get = query({
  args: { propertyId: v.id("properties") },
  returns: v.union(
    v.null(),
    v.object({
      salePriceCents: v.union(v.number(), v.null()),
      lines: v.array(line),
      /** The offer the price was taken from, as it said then; null when the price was typed. */
      priceFrom: v.union(priceFrom, v.null()),
      /** Where the Seller concessions figure came from; null: typed or none; absent: saved before this was kept. */
      concessionsFrom: v.optional(v.union(concessionsFrom, v.null())),
      updatedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const sheet = await sheetFor(ctx, args.propertyId);
    if (!sheet || sheet.organizationId !== org._id) return null;
    return {
      salePriceCents: sheet.salePriceCents ?? null,
      lines: sheet.lines,
      priceFrom: sheet.priceFrom ?? null,
      ...(sheet.concessionsFrom !== undefined ? { concessionsFrom: sheet.concessionsFrom } : {}),
      updatedAt: sheet.updatedAt,
    };
  },
});

export const save = mutation({
  args: {
    propertyId: v.id("properties"),
    salePriceCents: v.union(v.number(), v.null()),
    lines: v.array(line),
    /** The saved copy the screen last showed (its updatedAt), or null when it showed none. */
    basedOn: v.union(v.number(), v.null()),
    /**
     * The offer the sale price came from, or null for a typed price. `take`: the offer's updatedAt when the screen
     * took its figures (the offer's own figures are recorded, never the screen's); `keep`: the agent keeps this
     * sheet's figures after the offer changed, with the offer's updatedAt they saw (refused if it changed again);
     * neither: saved again as it was.
     */
    priceFrom: v.optional(
      v.union(
        v.object({
          offerId: v.id("propertyOffers"),
          take: v.optional(v.object({ termsAt: v.number() })),
          keep: v.optional(v.object({ termsAt: v.number() })),
        }),
        v.null(),
      ),
    ),
    /**
     * Where the Seller concessions figure came from, apart from the price: `take`, an offer's concessions as the
     * screen took them (at the offer's updatedAt then); no take, the saved source kept; `keep`, the saved source's
     * figure kept by the agent after the offer changed it (the record is marked kept); null, typed or none;
     * "unknown", not known (a figure from an offer since removed and never saved, or a sheet that never knew).
     * Left out: the sheet's record stays while the line still holds its figure, and is cleared when it does not.
     */
    concessionsFrom: v.optional(
      v.union(
        v.object({
          offerId: v.id("propertyOffers"),
          take: v.optional(v.object({ termsAt: v.number() })),
          keep: v.optional(v.literal(true)),
        }),
        v.null(),
        v.literal("unknown"),
      ),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    // "Not yet known" belongs only to a blank line, and only when ticked: dropped otherwise, never stored as false.
    const lines = args.lines.map(({ showUnknown, ...entry }) => ({
      ...entry,
      label: entry.label.trim(),
      ...(showUnknown && entry.amountCents === undefined && entry.percentHundredths === undefined ? { showUnknown: true } : {}),
    }));
    const problem = netSheetProblem(args.salePriceCents, lines);
    if (problem) throw new Error(problem);
    const existing = await sheetFor(ctx, args.propertyId);
    // The rules are lib/netSheet recordPriceFrom / recordConcessionsFrom (the screen's tests use the same ones).
    const from = args.priceFrom
      ? (recordPriceFrom(args.priceFrom, args.salePriceCents, existing, await offerOn(ctx, org._id, args.propertyId, args.priceFrom.offerId), Date.now()) as
          | Doc<"sellerNetSheets">["priceFrom"])
      : undefined;
    const source =
      args.concessionsFrom === undefined
        ? { concessionsFrom: concessionsFromLeftOut(existing, lines) as Doc<"sellerNetSheets">["concessionsFrom"] }
        : {
            concessionsFrom: recordConcessionsFrom(
              args.concessionsFrom,
              lines,
              existing,
              args.concessionsFrom && args.concessionsFrom !== "unknown" ? await offerOn(ctx, org._id, args.propertyId, args.concessionsFrom.offerId) : null,
            ) as Doc<"sellerNetSheets">["concessionsFrom"],
          };
    const fields = {
      salePriceCents: args.salePriceCents ?? undefined,
      lines,
      priceFrom: from,
      ...source,
      updatedAt: Date.now(),
      updatedBy: identity.subject,
    };
    // Someone else saved since this screen last showed the sheet: never write over figures nobody here has seen.
    if ((existing?.updatedAt ?? null) !== args.basedOn) {
      throw new Error("This net sheet was just saved somewhere else. Your figures are still on the screen: check them and save again.");
    }
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("sellerNetSheets", { organizationId: org._id, propertyId: args.propertyId, ...fields });
    return null;
  },
});

/** The offer, when it is still on this property; never one from elsewhere. */
async function offerOn(ctx: MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">, offerId: Id<"propertyOffers">) {
  const offer = await ctx.db.get(offerId);
  return offer && offer.organizationId === organizationId && offer.propertyId === propertyId ? offer : null;
}
