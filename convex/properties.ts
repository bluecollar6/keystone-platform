import { videoMakerConnected } from "./propertyVideo";
import { VIDEO_MIN_PHOTOS, VIDEO_PLAN_ESTIMATE_USD } from "./lib/propertyVideo";
import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { ConvexError, v } from "convex/values";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { agentCard, alreadyAttached } from "./personalize";
import { recordPriceChange } from "./propertyPrices";
import { cleanPhotoSource } from "./lib/photoRights";
import { propertyStage } from "./schema";
import { OFFERS_MAX } from "./lib/offers";
import { canBeOnWebsite, HOMES_MAX, leavesWebsite } from "./lib/website";
import {
  AI_BUDGET_PER_PROPERTY_USD,
  DESCRIPTION_ESTIMATE_USD,
  LISTING_IMPORT_ESTIMATE_USD,
  SOCIAL_POSTS_ESTIMATE_USD,
  cleanExtraFacts,
  MAX_READABLE_PHOTO_BYTES,
  MAX_PHOTOS_PER_PROPERTY,
  MAX_PHOTO_BYTES,
  PHOTO_READING_ESTIMATE_USD,
  PHOTO_STRIP_MAX,
  STAGE_LABELS,
  STAGE_UNDO_MS,
  isManualStep,
  nextStep,
  stageProgress,
  stepsFor,
} from "./lib/propertyStages";

/**
 * Properties: the agent's own listings, and the spine of the workspace.
 *
 * Every function here resolves the caller's organization first and refuses a
 * property, photo or contact that belongs to a different one.
 */

const MAX_PROPERTIES_LISTED = 200;
const MAX_TEXT = 10_000;

async function ownedProperty(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  id: Id<"properties">,
): Promise<Doc<"properties">> {
  const property = await ctx.db.get(id);
  if (!property || property.organizationId !== organizationId) {
    throw new Error("Property not found");
  }
  return property;
}

async function assertOwnedContact(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  contactId: Id<"contacts"> | undefined,
) {
  if (!contactId) return;
  const contact = await ctx.db.get(contactId);
  if (!contact || contact.deletedAt || contact.organizationId !== organizationId) {
    throw new Error("Contact not found");
  }
}

function cleanText(value: string | undefined, label: string, max = 300): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed.length > max) throw new Error(`${label} is too long`);
  return trimmed || undefined;
}

function cleanNumber(value: number | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be a positive number`);
  return value;
}

async function photosOf(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("propertyPhotos")
    .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId))
    .take(MAX_PHOTOS_PER_PROPERTY);
}

async function coverUrl(ctx: QueryCtx, propertyId: Id<"properties">): Promise<string | null> {
  const first = await ctx.db
    .query("propertyPhotos")
    .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId))
    .first();
  return first ? await ctx.storage.getUrl(first.storageId) : null;
}

async function openOffersOn(ctx: QueryCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">): Promise<number> {
  const offers = await ctx.db
    .query("propertyOffers")
    .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", propertyId))
    .take(OFFERS_MAX + 1);
  return offers.filter((offer) => offer.organizationId === organizationId && offer.withdrawnAt === undefined).length;
}

// ─── Queries ────────────────────────────────────────────────────────

/** The agent's properties, newest first, each with its cover photo and next step. */
export const list = query({
  args: { includeArchived: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const rows = await ctx.db
      .query("properties")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(MAX_PROPERTIES_LISTED);
    const visible = rows.filter((p) => args.includeArchived || !p.archivedAt);
    return await Promise.all(
      visible.map(async (p) => ({
        _id: p._id,
        address: p.address,
        city: p.city,
        state: p.state,
        // With the street, how the add form notices a house that is already here.
        zip: p.zip,
        stage: p.stage,
        listPrice: p.listPrice,
        beds: p.beds,
        baths: p.baths,
        sqft: p.sqft,
        photoCount: p.photoCount,
        archivedAt: p.archivedAt,
        coverUrl: await coverUrl(ctx, p._id),
        progress: stageProgress(p),
        nextStep: nextStep(p),
        // Live houses only: the offers still standing (a withdrawn one is not counted). Bounded by the per-house cap.
        openOffers: p.stage === "live" ? await openOffersOn(ctx, org._id, p._id) : null,
      })),
    );
  },
});

/** One property with its photos, the checklist for its stage, and AI cost estimates. */
export const get = query({
  // Any string: a mistyped or stale link is not found, as a missing house is, and the page says so.
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const id = ctx.db.normalizeId("properties", args.id);
    const property = id ? await ctx.db.get(id) : null;
    if (!property || property.organizationId !== org._id) return null;

    const photoRows = await photosOf(ctx, property._id);
    const photos = await Promise.all(
      photoRows.map(async (photo, index) => ({
        _id: photo._id,
        position: photo.position,
        caption: photo.caption,
        reading: photo.reading,
        readingEditedAt: photo.readingEditedAt,
        url: await ctx.storage.getUrl(photo.storageId),
        // The small copy, for the first few only: the strip past Prep draws them tiny and should not fetch originals.
        smallUrl:
          index < PHOTO_STRIP_MAX && photo.smallStorageId ? await ctx.storage.getUrl(photo.smallStorageId) : null,
      })),
    );

    let seller: { _id: Id<"contacts">; name: string } | null = null;
    if (property.sellerContactId) {
      const contact = await ctx.db.get(property.sellerContactId);
      if (contact && !contact.deletedAt && contact.organizationId === org._id) {
        seller = { _id: contact._id, name: contact.primaryName };
      }
    }

    const unread = photoRows.filter((photo) => !photo.reading).length;
    // The agent's word about the copied photos goes out without the sign-in id: as "you", or by name.
    const { photoRights: rights, ...shown } = property;
    let photoRights: { at: number; source: string; byYou: boolean; by: string } | null = null;
    if (rights) {
      const byYou = rights.clerkUserId === identity.subject;
      const confirmer = byYou ? null : await getOrgUser(ctx, org._id, rights.clerkUserId);
      photoRights = { at: rights.at, source: rights.source, byYou, by: byYou ? "You" : confirmer?.name.trim() || "A teammate" };
    }
    return {
      property: shown,
      photoRights,
      photos,
      seller,
      video: {
        // Whether the server knows where the video maker is. Never its password.
        connected: videoMakerConnected(),
        planEstimateUsd: VIDEO_PLAN_ESTIMATE_USD,
        minPhotos: VIDEO_MIN_PHOTOS,
        filmUrl: property.video?.filmStorageId ? await ctx.storage.getUrl(property.video.filmStorageId) : null,
        posterUrl: property.video?.posterStorageId ? await ctx.storage.getUrl(property.video.posterStorageId) : null,
        reels: await Promise.all(
          (property.video?.reels ?? []).map(async (reel) => ({
            label: reel.label,
            seconds: reel.seconds,
            url: await ctx.storage.getUrl(reel.storageId),
          })),
        ),
      },
      // The signed-in agent's contact line and look, from Personalize.
      agent: await agentCard(ctx, org, identity),
      steps: stepsFor(property),
      progress: stageProgress(property),
      assistant: {
        // Whether the server has a key. Never the key itself.
        configured: Boolean(process.env.ANTHROPIC_API_KEY),
        unreadPhotos: unread,
        readEstimateUsd: Number((unread * PHOTO_READING_ESTIMATE_USD).toFixed(2)),
        descriptionEstimateUsd: DESCRIPTION_ESTIMATE_USD,
        socialEstimateUsd: SOCIAL_POSTS_ESTIMATE_USD,
        spentUsd: property.aiSpendUsd ?? 0,
        budgetUsd: AI_BUDGET_PER_PROPERTY_USD,
      },
    };
  },
});

/** Whether the assistant can be used from the add-property form, and what an import costs. */
export const assistantStatus = query({
  args: {},
  returns: v.object({ configured: v.boolean(), importEstimateUsd: v.number() }),
  handler: async (ctx) => {
    await getAuthenticatedOrg(ctx);
    return {
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      importEstimateUsd: LISTING_IMPORT_ESTIMATE_USD,
    };
  },
});

/**
 * The Today list: what is due, and the single next step on each open property.
 * `now` comes from the browser so the query stays cacheable.
 */
export const today = query({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const weekAhead = args.now + 7 * 24 * 60 * 60 * 1000;

    // Unfinished tasks only, soonest due first, so however many tasks there are the ones due are always found.
    const unfinished = await Promise.all(
      (["pending", "in_progress"] as const).map((status) =>
        ctx.db
          .query("tasks")
          .withIndex("by_organizationId_and_status_and_dueDate", (q) =>
            q.eq("organizationId", org._id).eq("status", status).gt("dueDate", undefined).lte("dueDate", weekAhead),
          )
          .take(25),
      ),
    );
    const due = unfinished
      .flat()
      .sort((a, b) => (a.dueDate ?? 0) - (b.dueDate ?? 0) || a._creationTime - b._creationTime)
      .slice(0, 25);
    const tasks = await Promise.all(
      due.map(async (t) => {
        let propertyAddress: string | undefined;
        if (t.linkedPropertyId) {
          const property = await ctx.db.get(t.linkedPropertyId);
          if (property?.organizationId === org._id) propertyAddress = property.address;
        }
        let contactName: string | undefined;
        if (t.linkedContactId) {
          const contact = await ctx.db.get(t.linkedContactId);
          if (contact?.organizationId === org._id && !contact.deletedAt) contactName = contact.primaryName;
        }
        return {
          _id: t._id,
          title: t.title,
          dueDate: t.dueDate as number,
          overdue: (t.dueDate as number) < args.now,
          priority: t.priority ?? "medium",
          linkedPropertyId: propertyAddress ? t.linkedPropertyId : undefined,
          propertyAddress,
          linkedContactId: contactName ? t.linkedContactId : undefined,
          contactName,
        };
      }),
    );

    const propertyRows = await ctx.db
      .query("properties")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(MAX_PROPERTIES_LISTED);
    const open = propertyRows.filter((p) => !p.archivedAt);
    const propertySteps = open.flatMap((p) => {
      const step = nextStep(p);
      if (!step) return [];
      return [{
        propertyId: p._id,
        address: p.address,
        stage: p.stage,
        stageLabel: STAGE_LABELS[p.stage],
        step,
      }];
    });

    return { tasks, propertySteps, propertyCount: open.length };
  },
});

// ─── Property mutations ─────────────────────────────────────────────

const editableFields = {
  address: v.optional(v.string()),
  city: v.optional(v.string()),
  state: v.optional(v.string()),
  zip: v.optional(v.string()),
  sellerContactId: v.optional(v.id("contacts")),
  listPrice: v.optional(v.number()),
  beds: v.optional(v.number()),
  baths: v.optional(v.number()),
  sqft: v.optional(v.number()),
  yearBuilt: v.optional(v.number()),
  propertyType: v.optional(v.string()),
  extraFacts: v.optional(v.array(v.object({ label: v.string(), value: v.string() }))),
};

function cleanFields(args: {
  address?: string; city?: string; state?: string; zip?: string; propertyType?: string;
  listPrice?: number; beds?: number; baths?: number; sqft?: number; yearBuilt?: number;
}) {
  return {
    address: cleanText(args.address, "Address"),
    city: cleanText(args.city, "City", 120),
    state: cleanText(args.state, "State", 60),
    zip: cleanText(args.zip, "ZIP", 20),
    propertyType: cleanText(args.propertyType, "Property type", 80),
    listPrice: cleanNumber(args.listPrice, "Price"),
    beds: cleanNumber(args.beds, "Beds"),
    baths: cleanNumber(args.baths, "Baths"),
    sqft: cleanNumber(args.sqft, "Square feet"),
    yearBuilt: cleanNumber(args.yearBuilt, "Year built"),
  };
}

export const create = mutation({
  args: {
    ...editableFields,
    address: v.string(),
    stage: v.optional(propertyStage),
    // Sent only when photos copied from a listing come with the agent's tick that they may use them.
    photoRights: v.optional(v.object({ source: v.string() })),
  },
  returns: v.id("properties"),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const fields = cleanFields(args);
    if (!fields.address) throw new Error("Enter the property address");
    if (/^https?:\/\//i.test(fields.address)) throw new Error("That is a link, not an address");
    await assertOwnedContact(ctx, org._id, args.sellerContactId);
    let photoSource: string | null = null;
    if (args.photoRights) {
      photoSource = cleanPhotoSource(args.photoRights.source);
      if (!photoSource) throw new Error("Where the photos came from is not a page that can be kept");
    }
    const now = Date.now();
    return await ctx.db.insert("properties", {
      organizationId: org._id,
      ...fields,
      address: fields.address,
      sellerContactId: args.sellerContactId,
      extraFacts: cleanExtraFacts(args.extraFacts).length ? cleanExtraFacts(args.extraFacts) : undefined,
      photoRights: photoSource ? { at: now, clerkUserId: identity.subject, source: photoSource } : undefined,
      stage: args.stage ?? "prospect",
      stageChangedAt: now,
      photoCount: 0,
      photosReadCount: 0,
      createdAt: now,
    });
  },
});

const clearable = v.union(
  v.literal("city"), v.literal("state"), v.literal("zip"), v.literal("sellerContactId"),
  v.literal("listPrice"), v.literal("beds"), v.literal("baths"), v.literal("sqft"),
  v.literal("yearBuilt"), v.literal("propertyType"),
);

export const update = mutation({
  args: { id: v.id("properties"), ...editableFields, clearFields: v.optional(v.array(clearable)) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const before = await ownedProperty(ctx, org._id, args.id);
    await assertOwnedContact(ctx, org._id, args.sellerContactId);
    if (args.address !== undefined && !args.address.trim()) throw new Error("Enter the property address");
    if (args.address !== undefined && /^https?:\/\//i.test(args.address.trim())) {
      throw new Error("That is a link, not an address");
    }

    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries({ ...cleanFields(args), sellerContactId: args.sellerContactId })) {
      if (value !== undefined) patch[key] = value;
    }
    if (args.extraFacts !== undefined) {
      // The whole list is replaced; an empty list clears it.
      const facts = cleanExtraFacts(args.extraFacts);
      patch.extraFacts = facts.length ? facts : undefined;
    }
    for (const field of args.clearFields ?? []) {
      if (args[field] !== undefined) throw new Error("Cannot set and clear the same field");
      patch[field] = undefined;
    }
    await ctx.db.patch(args.id, patch);
    // A new asking price on a Live property goes in its price history, as the New price tool writes it.
    await recordPriceChange(ctx, before, patch.listPrice as number | undefined, identity.subject);
    return null;
  },
});

/** Move a house to a stage. Says when, for the Undo in the toast (undoStage); nothing when it was there already. */
export const setStage = mutation({
  args: { id: v.id("properties"), stage: propertyStage },
  returns: v.union(v.null(), v.object({ movedAt: v.number() })),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.id);
    if (property.stage === args.stage) return null;
    const movedAt = Date.now();
    const leaves = leavesWebsite({ ...property, stage: args.stage });
    // What the move takes away is kept, so its Undo can give it back.
    const taken =
      "onWebsiteAt" in leaves
        ? {
            ...(property.onWebsiteAt === undefined ? {} : { onWebsiteAt: property.onWebsiteAt }),
            ...(property.websitePhotosOk === undefined ? {} : { websitePhotosOk: property.websitePhotosOk }),
          }
        : {};
    await ctx.db.patch(args.id, {
      stage: args.stage,
      stageChangedAt: movedAt,
      ...leaves,
      stageUndo: { movedAt, from: property.stage, fromChangedAt: property.stageChangedAt, ...taken },
    });
    return { movedAt };
  },
});

/**
 * The Undo of a stage move: the house goes back to the stage it came from, as it was there, with the website place and
 * photo tick the move took (the place only while the website has room). Only the newest move, only within
 * STAGE_UNDO_MS of it, and only while nobody has moved, archived or restored the house since: `from`, `to` and
 * `movedAt` name the move.
 */
export const undoStage = mutation({
  args: { id: v.id("properties"), movedAt: v.number(), from: propertyStage, to: propertyStage },
  returns: v.union(
    v.object({ ok: v.literal(true), websiteFull: v.optional(v.literal(true)) }),
    v.object({ ok: v.literal(false), reason: v.union(v.literal("moved"), v.literal("archived"), v.literal("late")) }),
  ),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.id);
    if (property.archivedAt !== undefined) return { ok: false as const, reason: "archived" as const };
    const undo = property.stageUndo;
    if (
      !undo ||
      undo.movedAt !== args.movedAt ||
      property.stageChangedAt !== args.movedAt ||
      undo.from !== args.from ||
      property.stage !== args.to
    ) {
      return { ok: false as const, reason: "moved" as const };
    }
    if (Date.now() - undo.movedAt > STAGE_UNDO_MS) return { ok: false as const, reason: "late" as const };
    const back = { ...property, stage: undo.from };
    let website: Partial<Doc<"properties">> = leavesWebsite(back);
    let websiteFull = false;
    if (canBeOnWebsite(back)) {
      if (undo.websitePhotosOk !== undefined) website = { ...website, websitePhotosOk: undo.websitePhotosOk };
      if (undo.onWebsiteAt !== undefined) {
        // Room as showHome counts it: the ones still standing there, and a sold one's place cleared first.
        const chosen = await ctx.db
          .query("properties")
          .withIndex("by_organizationId_and_onWebsiteAt", (q) => q.eq("organizationId", org._id).gt("onWebsiteAt", 0))
          .take(HOMES_MAX);
        const others = chosen.filter((one) => one._id !== property._id);
        const gone = others.filter((one) => !canBeOnWebsite(one));
        if (others.length - gone.length >= HOMES_MAX) websiteFull = true;
        else {
          for (const one of gone) await ctx.db.patch(one._id, leavesWebsite(one));
          website = { ...website, onWebsiteAt: undo.onWebsiteAt };
        }
      }
    }
    await ctx.db.patch(args.id, { stage: undo.from, stageChangedAt: undo.fromChangedAt, stageUndo: undefined, ...website });
    return websiteFull ? { ok: true as const, websiteFull: true as const } : { ok: true as const };
  },
});

/** Tick or untick a manual checklist step. Automatic steps follow the data and cannot be ticked. */
export const setStepDone = mutation({
  args: { id: v.id("properties"), key: v.string(), done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.id);
    if (!isManualStep(args.key)) throw new Error("That step updates on its own");
    const ticked = new Set(property.completedSteps ?? []);
    if (args.done) ticked.add(args.key);
    else ticked.delete(args.key);
    await ctx.db.patch(args.id, { completedSteps: [...ticked] });
    return null;
  },
});

export const setArchived = mutation({
  args: { id: v.id("properties"), archived: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.id);
    const archivedAt = args.archived ? Date.now() : undefined;
    // Archived or restored, the house's last stage move can no longer be undone.
    await ctx.db.patch(args.id, { archivedAt, ...leavesWebsite({ ...property, archivedAt }), stageUndo: undefined });
    return null;
  },
});

// ─── Description: a person approves, the assistant only drafts ──────

export const saveDescription = mutation({
  args: {
    id: v.id("properties"),
    headline: v.optional(v.string()),
    description: v.string(),
    sellingPoints: v.optional(v.array(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await ownedProperty(ctx, org._id, args.id);
    const description = cleanText(args.description, "Description", MAX_TEXT);
    const points = (args.sellingPoints ?? [])
      .map((point) => point.trim())
      .filter(Boolean)
      .slice(0, 12);
    if (points.some((point) => point.length > 200)) throw new Error("A selling point is too long");
    await ctx.db.patch(args.id, {
      headline: cleanText(args.headline, "Headline", 200),
      description,
      sellingPoints: points.length ? points : undefined,
      // Approving (or rewriting) settles the draft either way.
      descriptionDraft: undefined,
    });
    return null;
  },
});

export const discardDescriptionDraft = mutation({
  args: { id: v.id("properties") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await ownedProperty(ctx, org._id, args.id);
    await ctx.db.patch(args.id, { descriptionDraft: undefined });
    return null;
  },
});

// ─── Photos ─────────────────────────────────────────────────────────

export const generatePhotoUploadUrl = mutation({
  args: { propertyId: v.id("properties") },
  returns: v.string(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    if (property.photoCount >= MAX_PHOTOS_PER_PROPERTY) {
      throw new ConvexError(`A property holds up to ${MAX_PHOTOS_PER_PROPERTY} photos`);
    }
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Attach uploaded files to a property. Each file must be an image, within the
 * size limit, and not already attached anywhere (which stops one organization
 * claiming another's upload by guessing its storage id). "Anywhere" is every
 * place alreadyAttached looks: photos and their reduced copies, logos,
 * headshots, a property's film and poster, and deal documents. A file that
 * belongs to something is refused and never deleted, and neither is a video
 * (it may be a property's phone reel, which cannot be looked up).
 */
export const addPhotos = mutation({
  args: {
    propertyId: v.id("properties"),
    storageIds: v.array(v.id("_storage")),
    // Optional reduced copies for the assistant, in the same order as storageIds.
    smallStorageIds: v.optional(v.array(v.union(v.id("_storage"), v.null()))),
  },
  returns: v.object({ added: v.number(), rejected: v.array(v.string()) }),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    if (args.storageIds.length > MAX_PHOTOS_PER_PROPERTY) throw new Error("Too many photos at once");
    if (args.smallStorageIds && args.smallStorageIds.length !== args.storageIds.length) {
      throw new Error("The reduced copies do not match the photos");
    }
    const smallFor = new Map(args.storageIds.map((id, index) => [id, args.smallStorageIds?.[index] ?? null]));
    const originals = new Set(args.storageIds);
    const isVideo = (contentType: string | undefined) => /^video\//.test(contentType ?? "");

    const last = await ctx.db
      .query("propertyPhotos")
      .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", property._id))
      .order("desc")
      .first();
    let position = last ? last.position + 1 : 0;
    let count = property.photoCount;
    const rejected: string[] = [];
    let added = 0;

    for (const storageId of new Set(args.storageIds)) {
      const claimed = await ctx.db
        .query("propertyPhotos")
        .withIndex("by_storageId", (q) => q.eq("storageId", storageId))
        .first();
      if (claimed) {
        rejected.push("A file was already attached to a property");
        continue;
      }
      if (await alreadyAttached(ctx, storageId)) {
        rejected.push("A file is already in use");
        continue;
      }
      const file = await ctx.db.system.get("_storage", storageId);
      let reason: string | null = null;
      if (!file) reason = "A file did not finish uploading";
      else if (!file.contentType?.startsWith("image/")) reason = "Only image files can be added";
      else if (file.size > MAX_PHOTO_BYTES) reason = "A photo is larger than 25 MB";
      else if (count >= MAX_PHOTOS_PER_PROPERTY) reason = `Only ${MAX_PHOTOS_PER_PROPERTY} photos fit on one property`;
      // The reduced copy is a convenience: a bad one is dropped, not a reason to refuse the photo.
      let smallStorageId = smallFor.get(storageId) ?? undefined;
      if (smallStorageId) {
        const small = await ctx.db.system.get("_storage", smallStorageId);
        // Not one of this call's own photos, and not a file that already belongs to something.
        const free = !originals.has(smallStorageId) && !(await alreadyAttached(ctx, smallStorageId));
        const usable = small && free && small.contentType?.startsWith("image/") && small.size <= MAX_READABLE_PHOTO_BYTES;
        if (!usable) {
          if (small && free && !isVideo(small.contentType)) await ctx.storage.delete(smallStorageId);
          smallStorageId = undefined;
        }
      }
      if (reason) {
        rejected.push(reason);
        if (file && !isVideo(file.contentType)) await ctx.storage.delete(storageId);
        if (smallStorageId) await ctx.storage.delete(smallStorageId);
        continue;
      }
      await ctx.db.insert("propertyPhotos", {
        organizationId: org._id,
        propertyId: property._id,
        storageId,
        smallStorageId,
        position: position++,
        createdAt: Date.now(),
      });
      count++;
      added++;
    }

    await ctx.db.patch(property._id, { photoCount: count });
    return { added, rejected };
  },
});

async function ownedPhoto(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"propertyPhotos">) {
  const photo = await ctx.db.get(id);
  if (!photo || photo.organizationId !== organizationId) throw new Error("Photo not found");
  return photo;
}

export const removePhoto = mutation({
  args: { id: v.id("propertyPhotos") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const photo = await ownedPhoto(ctx, org._id, args.id);
    const property = await ownedProperty(ctx, org._id, photo.propertyId);
    await ctx.db.delete(photo._id);
    await ctx.storage.delete(photo.storageId);
    if (photo.smallStorageId) await ctx.storage.delete(photo.smallStorageId);
    await ctx.db.patch(property._id, {
      photoCount: Math.max(0, property.photoCount - 1),
      photosReadCount: Math.max(0, property.photosReadCount - (photo.reading ? 1 : 0)),
    });
    return null;
  },
});

/** Put the photos in a new order. The first photo is the cover. */
export const reorderPhotos = mutation({
  args: { propertyId: v.id("properties"), orderedIds: v.array(v.id("propertyPhotos")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ownedProperty(ctx, org._id, args.propertyId);
    const photos = await photosOf(ctx, property._id);
    const known = new Set(photos.map((photo) => photo._id));
    const unique = new Set(args.orderedIds);
    if (unique.size !== photos.length || args.orderedIds.some((id) => !known.has(id))) {
      throw new Error("The photo order is out of date. Reload and try again.");
    }
    for (const [position, id] of args.orderedIds.entries()) {
      await ctx.db.patch(id, { position });
    }
    return null;
  },
});

/**
 * Correct what the assistant saw. Free and instant, and more reliable than
 * paying to read the photo again and hoping for a different answer.
 */
export const editPhotoReading = mutation({
  args: {
    id: v.id("propertyPhotos"),
    caption: v.optional(v.string()),
    roomType: v.optional(v.string()),
    sceneDescription: v.optional(v.string()),
    fixedFeatures: v.optional(v.array(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const photo = await ownedPhoto(ctx, org._id, args.id);
    const patch: Partial<Doc<"propertyPhotos">> = {};
    if (args.caption !== undefined) patch.caption = cleanText(args.caption, "Caption", 200);
    const editsReading =
      args.roomType !== undefined || args.sceneDescription !== undefined || args.fixedFeatures !== undefined;
    if (editsReading) {
      if (!photo.reading) throw new Error("This photo has not been read yet");
      patch.reading = {
        ...photo.reading,
        roomType: cleanText(args.roomType, "Room", 120) ?? photo.reading.roomType,
        sceneDescription:
          cleanText(args.sceneDescription, "Scene", 2000) ?? photo.reading.sceneDescription,
        fixedFeatures: args.fixedFeatures
          ? args.fixedFeatures.map((item) => item.trim()).filter(Boolean).slice(0, 40)
          : photo.reading.fixedFeatures,
      };
      patch.readingEditedAt = Date.now();
    }
    await ctx.db.patch(photo._id, patch);
    return null;
  },
});

/** The properties a contact is the seller of, for the contact's own page. */
export const forContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const rows = await ctx.db
      .query("properties")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(500);
    return rows
      .filter((p) => p.sellerContactId === args.contactId)
      .map((p) => ({ _id: p._id, address: p.address, city: p.city, stage: p.stage, listPrice: p.listPrice, archivedAt: p.archivedAt }));
  },
});
