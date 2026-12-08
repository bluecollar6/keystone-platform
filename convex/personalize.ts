import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser } from "./auth";
import { descriptionLength, fontStyle, photoGroup, postLayout, teamPerson, writingStyle } from "./schema";
import { savedPhotoOrder, usualPhotoOrder } from "./lib/photoOrder";
import { TEAM_MAX, cleanTeamPeople } from "./lib/agentTeam";
import { USUAL_MAX } from "./lib/usualProperty";
import {
  DEFAULT_ACCENT,
  LOOK_ESTIMATE_USD,
  LOOK_MAX_POSTS,
  LOOK_MIN_POSTS,
  LOOKS_PER_HOUR,
  MAX_DESIGN_IMAGE_BYTES,
  isHex,
  lookOf,
} from "./lib/look";
import { cleanFlyerDetails } from "./lib/flyerCopy";

/**
 * Personalize: the choices an agent makes once so that everything Estate
 * Vision produces for them (flyers, descriptions, social posts) comes out
 * their way on every new listing.
 *
 * One row per person per workspace, keyed by the sign-in itself, so it works
 * whether or not a profile row has been created for them.
 */

export async function styleOf(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  clerkUserId: string,
): Promise<Doc<"agentStyles"> | null> {
  return await ctx.db
    .query("agentStyles")
    .withIndex("by_organizationId_and_clerkUserId", (q) =>
      q.eq("organizationId", organizationId).eq("clerkUserId", clerkUserId),
    )
    .unique();
}

/** The contact line and look for anything made in this person's name. */
export async function agentCard(
  ctx: QueryCtx | MutationCtx,
  org: Doc<"organizations">,
  identity: { subject: string; name?: string; email?: string },
) {
  const style = await styleOf(ctx, org._id, identity.subject);
  const me = await getOrgUser(ctx, org._id, identity.subject);
  const look = lookOf(style);
  return {
    name: style?.name ?? me?.name ?? identity.name,
    phone: style?.phone ?? me?.phone,
    email: style?.email ?? me?.email ?? identity.email,
    brokerageName: style?.brokerageName ?? me?.brokerageName ?? org.name,
    licenseNumber: style?.licenseNumber ?? me?.licenseNumber,
    website: style?.website,
    title: style?.title,
    officePhone: style?.officePhone,
    officeAddress: style?.officeAddress,
    accentColor: look.accentColor,
    secondColor: look.secondColor,
    fontStyle: look.fontStyle,
    postLayout: look.postLayout,
    flyerLayout: style?.flyerLayout ?? ("classic" as const),
    flyerShowDefaults: style?.flyerShowDefaults ?? {},
    // The layout copied from their own past flyer, when they have one.
    flyerCopy: style?.flyerCopy ?? null,
    flyerTextSize: style?.flyerTextSize ?? ("medium" as const),
    flyerPhotoSize: style?.flyerPhotoSize ?? ("medium" as const),
    logoUrl: style?.logoStorageId ? await ctx.storage.getUrl(style.logoStorageId) : null,
    headshotUrl: style?.headshotStorageId ? await ctx.storage.getUrl(style.headshotStorageId) : null,
    flyerShowPrice: style?.flyerShowPrice ?? true,
    flyerSmallPrint: style?.flyerSmallPrint,
  };
}

/** The agent's writing preferences as plain lines for the assistant. Empty when none are set. */
export function writingLines(style: Doc<"agentStyles"> | null): string[] {
  if (!style) return [];
  const tone = {
    plain: "Plain and factual. Short sentences, no flourish.",
    warm: "Warm and welcoming, still factual. Conversational, never gushing.",
    luxury: "Polished and elevated, still factual. Measured, never boastful.",
  } as const;
  const length = {
    short: "Short: the description about 80 to 110 words.",
    medium: "",
    long: "Longer: the description about 200 to 260 words.",
  } as const;
  return [
    style.writingStyle ? `Tone: ${tone[style.writingStyle]}` : "",
    style.descriptionLength ? length[style.descriptionLength] : "",
    style.avoidWords?.length ? `Never use these words or phrases: ${style.avoidWords.join("; ")}` : "",
    style.closingLine ? `End with this closing line, word for word: ${style.closingLine}` : "",
  ].filter(Boolean);
}

/**
 * True when the stored colours are the agent's own: they picked them (a swatch,
 * their own colour, or a suggestion they accepted), or they differ from the
 * starting green with no second colour. A Save that only wrote the starting
 * green does not count.
 */
export function colorsAreOwn(style: Doc<"agentStyles"> | null): boolean {
  if (!style) return false;
  return Boolean(style.colorsChosen || style.secondColor || (style.accentColor && style.accentColor.toLowerCase() !== DEFAULT_ACCENT));
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const style = await styleOf(ctx, org._id, identity.subject);
    const card = await agentCard(ctx, org, identity);
    return {
      name: card.name ?? "",
      phone: card.phone ?? "",
      email: card.email ?? "",
      brokerageName: card.brokerageName ?? "",
      licenseNumber: card.licenseNumber ?? "",
      website: card.website ?? "",
      title: card.title ?? "",
      officePhone: card.officePhone ?? "",
      officeAddress: card.officeAddress ?? "",
      accentColor: card.accentColor,
      // Null until the agent picks a second colour; everything then uses the main one.
      secondColor: style?.secondColor ?? null,
      fontStyle: card.fontStyle,
      postLayout: card.postLayout,
      logoUrl: card.logoUrl,
      headshotUrl: card.headshotUrl,
      lookSummary: style?.lookSummary ?? "",
      // Whether the colours are the agent's own choice, as opposed to the starting green a Save wrote.
      colorsChosen: colorsAreOwn(style),
      look: {
        // Whether the server has a key. Never the key itself.
        configured: Boolean(process.env.ANTHROPIC_API_KEY),
        estimateUsd: LOOK_ESTIMATE_USD,
        minPosts: LOOK_MIN_POSTS,
        maxPosts: LOOK_MAX_POSTS,
      },
      flyerShowPrice: card.flyerShowPrice,
      flyerSmallPrint: card.flyerSmallPrint ?? "",
      writingStyle: style?.writingStyle ?? null,
      descriptionLength: style?.descriptionLength ?? ("medium" as const),
      closingLine: style?.closingLine ?? "",
      avoidWords: style?.avoidWords ?? [],
      hashtags: style?.hashtags ?? "",
      // The agent's own team: kept for them, never printed.
      teamName: style?.teamName ?? "",
      teamMembers: style?.teamMembers ?? [],
      // What Add property starts each new house with.
      usualCity: style?.usualCity ?? "",
      usualState: style?.usualState ?? "",
      usualPropertyType: style?.usualPropertyType ?? "",
      // The agent's usual photo order, always all ten groups.
      photoOrder: usualPhotoOrder(style?.photoOrder),
      saved: style !== null,
    };
  },
});

/**
 * The caller's own usual city, state and property type, for Add property to
 * start a new house with. Null when none is set. Reads only the caller's row.
 */
export const newPropertyDefaults = query({
  args: {},
  returns: v.union(v.null(), v.object({ city: v.string(), state: v.string(), propertyType: v.string() })),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const style = await styleOf(ctx, org._id, identity.subject);
    const usual = { city: style?.usualCity ?? "", state: style?.usualState ?? "", propertyType: style?.usualPropertyType ?? "" };
    return usual.city || usual.state || usual.propertyType ? usual : null;
  },
});

/**
 * The caller's own usual photo order, for "Put in walkthrough order". Always all
 * ten groups; `own` says whether the agent saved one. Reads only the caller's row.
 */
export const photoOrder = query({
  args: {},
  returns: v.object({ order: v.array(photoGroup), own: v.boolean() }),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const style = await styleOf(ctx, org._id, identity.subject);
    return { order: usualPhotoOrder(style?.photoOrder), own: Boolean(style?.photoOrder?.length) };
  },
});

const text = (value: string | undefined, max: number) => {
  const clean = value?.trim().slice(0, max);
  return clean ? clean : undefined;
};

export const save = mutation({
  args: {
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    brokerageName: v.optional(v.string()),
    licenseNumber: v.optional(v.string()),
    website: v.optional(v.string()),
    title: v.optional(v.string()),
    officePhone: v.optional(v.string()),
    officeAddress: v.optional(v.string()),
    accentColor: v.optional(v.string()),
    secondColor: v.optional(v.union(v.string(), v.null())),
    fontStyle: v.optional(fontStyle),
    postLayout: v.optional(postLayout),
    flyerShowPrice: v.optional(v.boolean()),
    flyerSmallPrint: v.optional(v.string()),
    writingStyle: v.optional(v.union(writingStyle, v.null())),
    descriptionLength: v.optional(descriptionLength),
    closingLine: v.optional(v.string()),
    avoidWords: v.optional(v.array(v.string())),
    hashtags: v.optional(v.string()),
    /** True when the agent picked a colour on the form. Only ever turns the mark on; leaving it out changes nothing. */
    colorsChosen: v.optional(v.boolean()),
    /** The agent's own team. Touched only when given; the form always sends them, so blank clears. */
    teamName: v.optional(v.string()),
    teamMembers: v.optional(v.array(teamPerson)),
    /** What Add property starts each new house with. Touched only when given, like the team. */
    usualCity: v.optional(v.string()),
    usualState: v.optional(v.string()),
    usualPropertyType: v.optional(v.string()),
    /** The agent's usual photo order. Touched only when given; the standard order clears it. */
    photoOrder: v.optional(v.array(photoGroup)),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // A person's own preferences: any member of the workspace may save theirs.
    const { org, identity } = await getAuthenticatedOrg(ctx);
    if (args.accentColor !== undefined && !isHex(args.accentColor)) throw new Error("Choose a colour");
    if (args.secondColor !== undefined && args.secondColor !== null && !isHex(args.secondColor)) throw new Error("Choose a colour");
    const website = text(args.website, 200);
    if (website && !/^https?:\/\//i.test(website) && !/^[\w-]+(\.[\w-]+)+/.test(website)) {
      throw new Error("That website address does not look right");
    }
    const avoid = [...new Set((args.avoidWords ?? []).map((word) => word.trim().slice(0, 60)).filter(Boolean))].slice(0, 30);
    // The whole form is saved each time, so a field left blank is cleared.
    // The team and the usual new-property values are the exception: touched only
    // when given (given but blank clears them), so callers that leave them out
    // never change them.
    const values = {
      name: text(args.name, 120),
      phone: text(args.phone, 40),
      email: text(args.email, 200),
      brokerageName: text(args.brokerageName, 120),
      licenseNumber: text(args.licenseNumber, 60),
      website,
      title: text(args.title, 60),
      officePhone: text(args.officePhone, 40),
      officeAddress: text(args.officeAddress, 200),
      accentColor: args.accentColor?.toLowerCase(),
      secondColor: args.secondColor?.toLowerCase(),
      fontStyle: args.fontStyle,
      postLayout: args.postLayout,
      flyerShowPrice: args.flyerShowPrice,
      flyerSmallPrint: text(args.flyerSmallPrint, 300),
      writingStyle: args.writingStyle ?? undefined,
      descriptionLength: args.descriptionLength,
      closingLine: text(args.closingLine, 160),
      avoidWords: avoid.length ? avoid : undefined,
      hashtags: text(args.hashtags, 300),
      ...(args.colorsChosen ? { colorsChosen: true } : {}),
      ...(args.teamName !== undefined ? { teamName: text(args.teamName, TEAM_MAX.teamName) } : {}),
      ...(args.teamMembers !== undefined ? { teamMembers: cleanTeamPeople(args.teamMembers) } : {}),
      // The same caps properties.create enforces, so a usual value can never make Add property refuse.
      ...(args.usualCity !== undefined ? { usualCity: text(args.usualCity, USUAL_MAX.city) } : {}),
      ...(args.usualState !== undefined ? { usualState: text(args.usualState, USUAL_MAX.state) } : {}),
      ...(args.usualPropertyType !== undefined ? { usualPropertyType: text(args.usualPropertyType, USUAL_MAX.propertyType) } : {}),
      ...(args.photoOrder !== undefined ? { photoOrder: savedPhotoOrder(args.photoOrder) } : {}),
      updatedAt: Date.now(),
    };
    const existing = await styleOf(ctx, org._id, identity.subject);
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values });
    return null;
  },
});

/**
 * Fill some of the caller's contact details, for example the ones read off
 * their own flyer. Only the lines given are changed; everything else in
 * Personalize is left as it is. A value that is not the right kind of thing
 * (an email with no @) is ignored.
 */
export const fillDetails = mutation({
  args: {
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    brokerageName: v.optional(v.string()),
    licenseNumber: v.optional(v.string()),
    website: v.optional(v.string()),
    title: v.optional(v.string()),
    officePhone: v.optional(v.string()),
    officeAddress: v.optional(v.string()),
  },
  returns: v.object({ saved: v.array(v.string()) }),
  handler: async (ctx, args) => {
    // A person's own preferences: any member of the workspace may save theirs.
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const values = cleanFlyerDetails(args);
    const saved = Object.keys(values);
    if (!saved.length) return { saved };
    const existing = await styleOf(ctx, org._id, identity.subject);
    if (existing) await ctx.db.patch(existing._id, { ...values, updatedAt: Date.now() });
    else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values, updatedAt: Date.now() });
    return { saved };
  },
});

/**
 * Fill Personalize from the agent's own website, after they said yes. Unlike
 * fillDetails, this checks the stored values at the moment of saving and
 * fills only what is still empty, so something the agent filled in meanwhile
 * (in another tab, or while the website was being read) is never replaced.
 *
 * - Details: only lines that are still empty.
 * - Logo: only when there is no logo yet. A file it does not use is left alone.
 * - Colours: only when the stored ones are not the agent's own (see colorsAreOwn).
 *
 * Returns what was saved and what was left alone because it was already filled.
 */
export const fillFromWebsite = mutation({
  args: {
    details: v.object({
      phone: v.optional(v.string()),
      email: v.optional(v.string()),
      brokerageName: v.optional(v.string()),
      website: v.optional(v.string()),
    }),
    logoStorageId: v.optional(v.id("_storage")),
    colors: v.optional(v.object({ accentColor: v.string(), secondColor: v.union(v.string(), v.null()) })),
  },
  returns: v.object({ saved: v.array(v.string()), kept: v.array(v.string()), problem: v.optional(v.string()) }),
  handler: async (ctx, args) => {
    // A person's own preferences: any member of the workspace may save theirs.
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const existing = await styleOf(ctx, org._id, identity.subject);
    // What Personalize shows now, including the name and brokerage it falls back to.
    const card = await agentCard(ctx, org, identity);
    const saved: string[] = [];
    const kept: string[] = [];
    let problem: string | undefined;
    const values: Partial<Doc<"agentStyles">> = {};

    const details = cleanFlyerDetails(args.details);
    for (const field of ["brokerageName", "phone", "email", "website"] as const) {
      const value = details[field];
      if (!value) continue;
      if (card[field]?.trim()) kept.push(field);
      else {
        values[field] = value;
        saved.push(field);
      }
    }

    if (args.logoStorageId) {
      if (existing?.logoStorageId) {
        // Never deleted here: the id comes from the browser and may be anyone's file. A rare
        // upload left over from a two-tab race is harmless.
        kept.push("logo");
      } else {
        problem = (await designUploadProblem(ctx, args.logoStorageId)) ?? undefined;
        if (!problem) {
          values.logoStorageId = args.logoStorageId;
          saved.push("logo");
        }
      }
    }

    if (args.colors) {
      const { accentColor, secondColor } = args.colors;
      if (!isHex(accentColor) || (secondColor !== null && !isHex(secondColor))) throw new Error("Choose a colour");
      if (!colorsAreOwn(existing)) {
        const main = accentColor.toLowerCase();
        const second = secondColor?.toLowerCase();
        values.accentColor = main;
        values.secondColor = second === main ? undefined : second;
        values.colorsChosen = true;
        saved.push("colours");
      } else kept.push("colours");
    }

    if (saved.length) {
      if (existing) await ctx.db.patch(existing._id, { ...values, updatedAt: Date.now() });
      else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values, updatedAt: Date.now() });
    }
    return { saved, kept, ...(problem ? { problem } : {}) };
  },
});

// ─── Design: logo and headshot ──────────────────────────────────────

const refusal = v.object({ ok: v.literal(false), message: v.string() });

export const generateDesignUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await getAuthenticatedOrg(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * True when a stored file already belongs to something, so it cannot be claimed
 * as someone's logo, nor deleted as a refused upload. Every stored-file field in
 * the schema is looked up here, except two that cannot be: a property's phone
 * reels (an array, which has no index) and the video editor's short-lived
 * download copies (recorded only in a scheduled clean-up). Both are video or PDF
 * files, so they are never adopted (only PNG and JPEG are), and video files are
 * never deleted by designUploadProblem; the editor copies' ids are never sent to
 * a browser.
 */
export async function alreadyAttached(ctx: MutationCtx, storageId: Id<"_storage">): Promise<boolean> {
  const found = await Promise.all([
    ctx.db.query("propertyPhotos").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).first(),
    ctx.db.query("propertyPhotos").withIndex("by_smallStorageId", (q) => q.eq("smallStorageId", storageId)).first(),
    ctx.db.query("agentStyles").withIndex("by_logoStorageId", (q) => q.eq("logoStorageId", storageId)).first(),
    ctx.db.query("agentStyles").withIndex("by_headshotStorageId", (q) => q.eq("headshotStorageId", storageId)).first(),
    ctx.db.query("properties").withIndex("by_video_filmStorageId", (q) => q.eq("video.filmStorageId", storageId)).first(),
    ctx.db.query("properties").withIndex("by_video_posterStorageId", (q) => q.eq("video.posterStorageId", storageId)).first(),
    ctx.db.query("transactionDocuments").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).first(),
  ]);
  return found.some(Boolean);
}

/**
 * What is wrong with an uploaded file as a logo or headshot, or null when it
 * can be used. A file of the wrong type or size is deleted; one that already
 * belongs to something else is left alone.
 */
async function designUploadProblem(ctx: MutationCtx, storageId: Id<"_storage">): Promise<string | null> {
  if (await alreadyAttached(ctx, storageId)) return "That file is already in use. Choose the picture again.";
  const file = await ctx.db.system.get("_storage", storageId);
  if (!file) return "The picture did not finish uploading. Try again.";
  const problem = !/^image\/(png|jpeg)$/.test(file.contentType ?? "")
    ? "Use a PNG or JPG picture."
    : file.size > MAX_DESIGN_IMAGE_BYTES
      ? "That picture is larger than 5 MB. Use a smaller one."
      : null;
  // A video may be a property's phone reel, which cannot be looked up (see alreadyAttached): refused, never deleted.
  if (problem && !/^video\//.test(file.contentType ?? "")) await ctx.storage.delete(storageId);
  return problem;
}

/**
 * Keep an uploaded picture as the caller's logo or headshot, or remove the one
 * they have (`storageId: null`). The file must be a PNG or JPEG, which is what
 * flyers can print, within the size limit, and not attached to anything else.
 */
export const setDesignImage = mutation({
  args: {
    kind: v.union(v.literal("logo"), v.literal("headshot")),
    storageId: v.union(v.id("_storage"), v.null()),
  },
  returns: v.union(refusal, v.object({ ok: v.literal(true) })),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const field = args.kind === "logo" ? "logoStorageId" : "headshotStorageId";
    const { storageId } = args;
    if (storageId) {
      const problem = await designUploadProblem(ctx, storageId);
      if (problem) return { ok: false as const, message: problem };
    }
    const existing = await styleOf(ctx, org._id, identity.subject);
    const previous = existing?.[field];
    if (existing) await ctx.db.patch(existing._id, { [field]: storageId ?? undefined, updatedAt: Date.now() });
    else if (storageId) {
      await ctx.db.insert("agentStyles", {
        organizationId: org._id,
        clerkUserId: identity.subject,
        [field]: storageId,
        updatedAt: Date.now(),
      });
    }
    if (previous && previous !== storageId) await ctx.storage.delete(previous);
    return { ok: true as const };
  },
});

// ─── Design: learning the look from past posts ──────────────────────

const lookLimits = new RateLimiter(components.rateLimiter, {
  learnLook: { kind: "fixed window", rate: LOOKS_PER_HOUR, period: 60 * MINUTE },
});

/** Check the caller may have their old posts looked at, and count it. The limit is per person per hour. */
export const startLook = internalMutation({
  args: {},
  returns: v.union(refusal, v.object({ ok: v.literal(true) })),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const allowed = await lookLimits.limit(ctx, "learnLook", { key: `${org._id}:${identity.subject}` });
    if (!allowed.ok) {
      return {
        ok: false as const,
        message: `Your posts have been looked at ${LOOKS_PER_HOUR} times this hour. Try again later, or pick the look by hand. Nothing was charged.`,
      };
    }
    return { ok: true as const };
  },
});

/** Check the caller may have a past flyer read, and count it. Its own limit, apart from the posts. */
export const startFlyerCopy = internalMutation({
  args: {},
  returns: v.union(refusal, v.object({ ok: v.literal(true) })),
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const allowed = await lookLimits.limit(ctx, "learnLook", { key: `${org._id}:${identity.subject}:flyer` });
    if (!allowed.ok) {
      return {
        ok: false as const,
        message: `A flyer has been read ${LOOKS_PER_HOUR} times this hour. Try again later, or use one of the ready-made designs. Nothing was charged.`,
      };
    }
    return { ok: true as const };
  },
});

/** Add what a look cost to the person's running total. The money is spent whether or not they keep the look. */
export const recordLookSpend = internalMutation({
  args: { costUsd: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const existing = await styleOf(ctx, org._id, identity.subject);
    const lookSpendUsd = Number(((existing?.lookSpendUsd ?? 0) + args.costUsd).toFixed(5));
    if (existing) await ctx.db.patch(existing._id, { lookSpendUsd });
    else {
      await ctx.db.insert("agentStyles", {
        organizationId: org._id,
        clerkUserId: identity.subject,
        lookSpendUsd,
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});

/**
 * Keep two colours the agent accepted: the ones measured from their logo, or
 * the ones found on their website. Touches only the colours; the fonts,
 * layout and everything else stay as they are. `secondColor: null` means the
 * second colour is the same as the main one.
 */
export const applyColors = mutation({
  args: { accentColor: v.string(), secondColor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    // A person's own preferences: any member of the workspace may save theirs.
    const { org, identity } = await getAuthenticatedOrg(ctx);
    if (!isHex(args.accentColor) || (args.secondColor !== null && !isHex(args.secondColor))) {
      throw new Error("Choose a colour");
    }
    const accentColor = args.accentColor.toLowerCase();
    const second = args.secondColor?.toLowerCase();
    const values = { accentColor, secondColor: second === accentColor ? undefined : second, colorsChosen: true, updatedAt: Date.now() };
    const existing = await styleOf(ctx, org._id, identity.subject);
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values });
    return null;
  },
});

/** Keep a look the assistant proposed. Touches only the look, never the contact line or writing style. */
export const applyLook = mutation({
  args: {
    accentColor: v.string(),
    secondColor: v.union(v.string(), v.null()),
    fontStyle,
    postLayout,
    summary: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    if (!isHex(args.accentColor) || (args.secondColor !== null && !isHex(args.secondColor))) {
      throw new Error("Choose a colour");
    }
    const values = {
      accentColor: args.accentColor.toLowerCase(),
      secondColor: args.secondColor?.toLowerCase(),
      fontStyle: args.fontStyle,
      postLayout: args.postLayout,
      lookSummary: text(args.summary, 400),
      lookLearnedAt: Date.now(),
      colorsChosen: true,
      updatedAt: Date.now(),
    };
    const existing = await styleOf(ctx, org._id, identity.subject);
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values });
    return null;
  },
});
