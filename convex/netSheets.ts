import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { netSheetProblem } from "./lib/netSheet";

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
    v.object({ salePriceCents: v.union(v.number(), v.null()), lines: v.array(line), updatedAt: v.number() }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const sheet = await sheetFor(ctx, args.propertyId);
    if (!sheet || sheet.organizationId !== org._id) return null;
    return { salePriceCents: sheet.salePriceCents ?? null, lines: sheet.lines, updatedAt: sheet.updatedAt };
  },
});

export const save = mutation({
  args: {
    propertyId: v.id("properties"),
    salePriceCents: v.union(v.number(), v.null()),
    lines: v.array(line),
    /** The saved copy the screen last showed (its updatedAt), or null when it showed none. */
    basedOn: v.union(v.number(), v.null()),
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
    const fields = {
      salePriceCents: args.salePriceCents ?? undefined,
      lines,
      updatedAt: Date.now(),
      updatedBy: identity.subject,
    };
    const existing = await sheetFor(ctx, args.propertyId);
    // Someone else saved since this screen last showed the sheet: never write over figures nobody here has seen.
    if ((existing?.updatedAt ?? null) !== args.basedOn) {
      throw new Error("This net sheet was just saved somewhere else. Your figures are still on the screen: check them and save again.");
    }
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("sellerNetSheets", { organizationId: org._id, propertyId: args.propertyId, ...fields });
    return null;
  },
});
