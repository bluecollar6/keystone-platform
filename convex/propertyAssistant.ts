import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { addSpend } from "./assistantSpend";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { photoReading } from "./schema";
import { styleOf, writingLines } from "./personalize";
import {
  AI_BUDGET_PER_PROPERTY_USD,
  DESCRIPTION_ESTIMATE_USD,
  LISTING_IMPORTS_PER_HOUR,
  MAX_PHOTOS_PER_PROPERTY,
  MAX_READABLE_PHOTO_BYTES,
  PHOTO_READING_ESTIMATE_USD,
} from "./lib/propertyStages";

/**
 * The database side of the property assistant. The actions in
 * propertyAssistantActions.ts call these: a query that checks the caller may
 * spend on this property and gathers what the model needs, and a mutation that
 * stores the result and adds what it cost to the property's running total.
 *
 * Refusals come back as `{ ok: false, message }` rather than thrown errors, so
 * the agent sees the reason in production too.
 */

const refusal = v.object({ ok: v.literal(false), message: v.string() });

function overBudget(spent: number | undefined, next: number): string | null {
  if ((spent ?? 0) + next <= AI_BUDGET_PER_PROPERTY_USD) return null;
  return `This property has reached its assistant budget of $${AI_BUDGET_PER_PROPERTY_USD}. Nothing more was spent.`;
}

/**
 * The property was deleted while the assistant was working on it. The money is spent, so it joins what deleted
 * properties cost (A25), in the workspace of the person who asked, as the sign-in says.
 */
async function addSpendOfDeleted(ctx: MutationCtx, costUsd: number) {
  const { org } = await getAuthenticatedOrg(ctx);
  await addSpend(ctx, org._id, "deleted_property", costUsd);
}

export const photoToRead = internalQuery({
  args: { photoId: v.id("propertyPhotos"), again: v.boolean() },
  returns: v.union(
    refusal,
    v.object({
      ok: v.literal(true),
      propertyId: v.id("properties"),
      storageId: v.id("_storage"),
      contentType: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const photo = await ctx.db.get(args.photoId);
    if (!photo || photo.organizationId !== org._id) return { ok: false as const, message: "Photo not found." };
    const property = await ctx.db.get(photo.propertyId);
    if (!property || property.organizationId !== org._id) {
      return { ok: false as const, message: "Photo not found." };
    }
    if (photo.reading && !args.again) {
      return { ok: false as const, message: "This photo has already been read." };
    }
    const blocked = overBudget(property.aiSpendUsd, PHOTO_READING_ESTIMATE_USD);
    if (blocked) return { ok: false as const, message: blocked };

    const storageId = photo.smallStorageId ?? photo.storageId;
    const file = await ctx.db.system.get("_storage", storageId);
    if (!file) return { ok: false as const, message: "The photo file is missing. Remove it and upload it again." };
    if (file.size > MAX_READABLE_PHOTO_BYTES) {
      return {
        ok: false as const,
        message: "This photo is too large for the assistant to read. Remove it and upload it again.",
      };
    }
    return {
      ok: true as const,
      propertyId: property._id,
      storageId,
      contentType: file.contentType ?? "image/jpeg",
    };
  },
});

export const saveReading = internalMutation({
  args: { photoId: v.id("propertyPhotos"), propertyId: v.id("properties"), reading: photoReading },
  returns: v.null(),
  handler: async (ctx, args) => {
    // The photo can be removed while the model is looking at it. The money is
    // spent either way, so the property's total is updated regardless.
    const photo = await ctx.db.get(args.photoId);
    const property = await ctx.db.get(args.propertyId);
    if (photo) {
      await ctx.db.patch(photo._id, { reading: args.reading, readingEditedAt: undefined });
    }
    if (property) {
      await ctx.db.patch(property._id, {
        photosReadCount: property.photosReadCount + (photo && !photo.reading ? 1 : 0),
        aiSpendUsd: roundUsd((property.aiSpendUsd ?? 0) + args.reading.costUsd),
      });
    } else {
      await addSpendOfDeleted(ctx, args.reading.costUsd);
    }
    return null;
  },
});

export const descriptionContext = internalQuery({
  args: { propertyId: v.id("properties") },
  returns: v.union(refusal, v.object({ ok: v.literal(true), brief: v.string() })),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) {
      return { ok: false as const, message: "Property not found." };
    }
    const blocked = overBudget(property.aiSpendUsd, DESCRIPTION_ESTIMATE_USD);
    if (blocked) return { ok: false as const, message: blocked };

    const photos = await ctx.db
      .query("propertyPhotos")
      .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", property._id))
      .take(MAX_PHOTOS_PER_PROPERTY);
    const read = photos.filter((photo) => photo.reading);

    const facts = [
      ["Address", [property.address, property.city, property.state, property.zip].filter(Boolean).join(", ")],
      ["Property type", property.propertyType],
      ["Asking price", property.listPrice ? `$${property.listPrice.toLocaleString("en-US")}` : undefined],
      ["Bedrooms", property.beds],
      ["Bathrooms", property.baths],
      ["Square feet", property.sqft?.toLocaleString("en-US")],
      ["Year built", property.yearBuilt],
    ].filter(([, value]) => value !== undefined && value !== "");
    if (facts.length <= 1 && read.length === 0 && !property.extraFacts?.length) {
      return {
        ok: false as const,
        message: "Fill in the details or have the photos read first, so the draft has facts to work from.",
      };
    }

    const lines = [
      "FACTS ENTERED BY THE AGENT",
      ...facts.map(([label, value]) => `${label}: ${value}`),
      ...(property.extraFacts ?? []).map((fact) => `${fact.label}: ${fact.value}`),
      "",
      read.length
        ? `WHAT IS VISIBLE IN THE PHOTOS (${read.length} of ${photos.length} read)`
        : "NO PHOTOS HAVE BEEN READ. Write from the facts alone.",
      ...read.flatMap((photo, index) => {
        const r = photo.reading;
        if (!r) return [];
        const block = [
          `Photo ${index + 1}: ${r.roomType} (${r.isExterior ? "exterior" : "interior"}, ${r.appeal})`,
          r.sceneDescription,
          r.fixedFeatures.length ? `Fixed features: ${r.fixedFeatures.join("; ")}` : "",
          r.materials.length ? `Materials: ${r.materials.join("; ")}` : "",
        ].filter(Boolean).join("\n");
        return [block];
      }),
    ];
    const preferences = writingLines(await styleOf(ctx, org._id, identity.subject));
    if (preferences.length) lines.push("", "THE AGENT'S WRITING PREFERENCES (follow them, but never at the cost of accuracy or fair housing)", ...preferences);
    return { ok: true as const, brief: lines.join("\n") };
  },
});

export const saveDescriptionDraft = internalMutation({
  args: {
    propertyId: v.id("properties"),
    headline: v.string(),
    description: v.string(),
    sellingPoints: v.array(v.string()),
    model: v.string(),
    costUsd: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const property = await ctx.db.get(args.propertyId);
    if (!property) {
      await addSpendOfDeleted(ctx, args.costUsd);
      return null;
    }
    await ctx.db.patch(property._id, {
      // A draft only. The approved description is untouched until the agent saves it.
      descriptionDraft: {
        headline: args.headline.slice(0, 200),
        description: args.description.slice(0, 10_000),
        sellingPoints: args.sellingPoints.map((point) => point.slice(0, 200)).slice(0, 12),
        generatedAt: Date.now(),
        model: args.model,
      },
      aiSpendUsd: roundUsd((property.aiSpendUsd ?? 0) + args.costUsd),
    });
    return null;
  },
});

const assistantLimits = new RateLimiter(components.rateLimiter, {
  listingImport: { kind: "fixed window", rate: LISTING_IMPORTS_PER_HOUR, period: 60 * MINUTE },
});

/**
 * Check the caller may run a listing import, and count it. An import has no
 * property yet to hold a budget, so the limit is per workspace per hour.
 */
export const startListingImport = internalMutation({
  args: {},
  returns: v.union(refusal, v.object({ ok: v.literal(true) })),
  handler: async (ctx) => {
    const { org } = await getWritableOrg(ctx);
    const allowed = await assistantLimits.limit(ctx, "listingImport", { key: org._id });
    if (!allowed.ok) {
      return {
        ok: false as const,
        message: `You have reached ${LISTING_IMPORTS_PER_HOUR} imports this hour. Try again later, or type the details in.`,
      };
    }
    return { ok: true as const };
  },
});

/** A failure the agent cannot fix by retrying, such as a rejected API key. */
export const recordAssistantFailure = internalMutation({
  args: { message: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await ctx.db.insert("alerts", {
      organizationId: org._id,
      type: "system",
      message: args.message.slice(0, 500),
      isRead: false,
      createdAt: Date.now(),
    });
    return null;
  },
});

function roundUsd(value: number): number {
  return Number(value.toFixed(5));
}
