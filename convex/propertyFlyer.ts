import { v } from "convex/values";
import { mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { flyerEdits, flyerLayout, flyerShow, flyerSize } from "./schema";
import { styleOf } from "./personalize";
import { FLYER_SHOW_KEYS, cleanFlyerEdits } from "./lib/flyer";

/**
 * The flyer editor's saves. A property keeps its own flyer (layout, photos,
 * wording, what is switched on), separate from the approved listing text, so
 * shortening a flyer never changes the listing.
 */

async function ownedProperty(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"properties">) {
  const property = await ctx.db.get(id);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

/** Keep this property's flyer as edited. `flyer: null` puts it back to the listing and the agent's usual flyer. */
export const save = mutation({
  args: { id: v.id("properties"), flyer: v.union(flyerEdits, v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.id);
    if (args.flyer === null) {
      await ctx.db.patch(property._id, { flyer: undefined });
      return null;
    }
    const edits = cleanFlyerEdits(args.flyer);
    // Only this property's own photos may go on its flyer.
    const photoIds: Id<"propertyPhotos">[] = [];
    for (const photoId of edits.photoIds ?? []) {
      const photo = await ctx.db.get(photoId);
      if (photo && photo.propertyId === property._id && photo.organizationId === org._id) photoIds.push(photoId);
    }
    await ctx.db.patch(property._id, {
      flyer: {
        ...edits,
        photoIds: photoIds.length ? photoIds : undefined,
        updatedAt: Date.now(),
        // The words may have changed, so an earlier "I have read this" no longer stands.
        accepted: undefined,
      },
    });
    return null;
  },
});

/**
 * Record that the agent read what the wording check found and chose to make
 * the flyer anyway. The check itself runs in the browser as they type; this
 * is the record of their decision.
 */
export const acceptCheck = mutation({
  args: { id: v.id("properties"), flags: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.id);
    await ctx.db.patch(property._id, {
      flyer: {
        ...(property.flyer ?? { updatedAt: Date.now() }),
        accepted: {
          at: Date.now(),
          clerkUserId: identity.subject,
          flags: args.flags.slice(0, 20).map((flag) => flag.slice(0, 200)),
        },
      },
    });
    return null;
  },
});

/** Make a design, its sizes and its on/off choices the caller's usual flyer, so every new listing starts that way. */
export const setUsual = mutation({
  args: { layout: flyerLayout, show: v.optional(flyerShow), textSize: v.optional(flyerSize), photoSize: v.optional(flyerSize) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const show = Object.fromEntries(
      FLYER_SHOW_KEYS.flatMap((key) => (typeof args.show?.[key] === "boolean" ? [[key, args.show[key]]] : [])),
    );
    const values = {
      flyerLayout: args.layout,
      flyerShowDefaults: Object.keys(show).length ? show : undefined,
      flyerTextSize: args.textSize,
      flyerPhotoSize: args.photoSize,
      updatedAt: Date.now(),
    };
    const existing = await styleOf(ctx, org._id, identity.subject);
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values });
    return null;
  },
});
