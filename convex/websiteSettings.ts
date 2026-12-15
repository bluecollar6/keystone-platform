import { query, mutation, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { ConvexError, v } from "convex/values";
import { MAILING_ADDRESS_MAX } from "./lib/marketingReady";
import { lookOf } from "./lib/look";
import { hasMinRole } from "./lib/permissions";
import { MAX_PHOTOS_PER_PROPERTY } from "./lib/propertyStages";
import {
  HOMES_MAX,
  HOME_PHOTOS_MAX,
  WEBSITE_STAGES,
  bioProblem,
  canBeOnWebsite,
  cleanQuotes,
  leavesWebsite,
  quotesProblem,
  wordsThatFit,
  type Quote,
  type WebsiteHome,
  type WebsitePage,
} from "./lib/website";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { styleOf } from "./personalize";

/**
 * Get website/branding settings for the current org.
 */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return {
      name: org.name,
      logoUrl: org.logoUrl ?? null,
      primaryColor: org.primaryColor ?? "#2563eb",
      secondaryColor: org.secondaryColor ?? "#1e40af",
      agentPhoto: org.agentPhoto ?? null,
      agentBio: org.agentBio ?? null,
      agentLicense: org.agentLicense ?? null,
      agentBrokerage: org.agentBrokerage ?? null,
      heroImageUrl: org.heroImageUrl ?? null,
      heroHeadline: org.heroHeadline ?? null,
      heroSubheadline: org.heroSubheadline ?? null,
      testimonials: org.testimonials ?? [],
      blogEnabled: org.blogEnabled ?? false,
      socialLinks: org.socialLinks ?? null,
      physicalAddress: org.physicalAddress ?? null,
    };
  },
});

/** The words about the agent and the quotes as they are kept. Every save of either goes through here, so all have the same limits. */
function bioToKeep(bio: string) {
  const problem = bioProblem(bio);
  if (problem) throw new Error(problem);
  return bio.trim() || undefined;
}
function quotesToKeep(given: Quote[]) {
  const quotes = cleanQuotes(given);
  const problem = quotesProblem(quotes);
  if (problem) throw new Error(problem);
  return quotes.length > 0 ? quotes : undefined;
}

/**
 * Update branding settings (logo, colors, agent info).
 */
export const updateBranding = mutation({
  args: {
    logoUrl: v.optional(v.string()),
    primaryColor: v.optional(v.string()),
    secondaryColor: v.optional(v.string()),
    agentPhoto: v.optional(v.string()),
    agentBio: v.optional(v.string()),
    agentLicense: v.optional(v.string()),
    agentBrokerage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    const patch: Record<string, unknown> = {};
    if (args.logoUrl !== undefined) patch.logoUrl = args.logoUrl;
    if (args.primaryColor !== undefined) patch.primaryColor = args.primaryColor;
    if (args.secondaryColor !== undefined) patch.secondaryColor = args.secondaryColor;
    if (args.agentPhoto !== undefined) patch.agentPhoto = args.agentPhoto;
    if (args.agentBio !== undefined) patch.agentBio = bioToKeep(args.agentBio);
    if (args.agentLicense !== undefined) patch.agentLicense = args.agentLicense;
    if (args.agentBrokerage !== undefined) patch.agentBrokerage = args.agentBrokerage;

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(org._id, patch);
    }
  },
});

/**
 * The workspace's mailing address, printed at the bottom of every marketing
 * email (the law requires one). Marketing email is not sent while it is empty.
 */
export const updateMailingAddress = mutation({
  args: { physicalAddress: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin", "Only the owner or an admin can change the mailing address.");
    // Lines typed in the box become one line joined with ", " (as it is printed in the footer).
    const address = args.physicalAddress
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, " ").trim().replace(/,+$/, "").trim())
      .filter(Boolean)
      .join(", ");
    if (address.length > MAILING_ADDRESS_MAX) throw new ConvexError("Keep the mailing address to 300 characters.");
    await ctx.db.patch(org._id, { physicalAddress: address || undefined });
    return null;
  },
});

/**
 * Update homepage settings (hero, testimonials).
 */
export const updateHomepage = mutation({
  args: {
    heroImageUrl: v.optional(v.string()),
    heroHeadline: v.optional(v.string()),
    heroSubheadline: v.optional(v.string()),
    testimonials: v.optional(
      v.array(
        v.object({
          name: v.string(),
          text: v.string(),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    const patch: Record<string, unknown> = {};
    if (args.heroImageUrl !== undefined) patch.heroImageUrl = args.heroImageUrl;
    if (args.heroHeadline !== undefined) patch.heroHeadline = args.heroHeadline;
    if (args.heroSubheadline !== undefined) patch.heroSubheadline = args.heroSubheadline;
    if (args.testimonials !== undefined) patch.testimonials = quotesToKeep(args.testimonials);

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(org._id, patch);
    }
  },
});

/**
 * Toggle blog on/off.
 */
export const toggleBlog = mutation({
  args: {
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    await ctx.db.patch(org._id, { blogEnabled: args.enabled });
  },
});

// ─── The one-page website, seen only by people signed in to the workspace ───

const ONLY_ADMINS = "Only the owner or an admin can change the website.";
/** Homes offered to choose from, in each of the two stages. */
const HOMES_OFFERED = 100;

/**
 * The homes chosen for the website, in the order they were chosen. One that is sold or archived loses its place when it
 * moves (lib/website leavesWebsite); should one still have it, it is not shown, and showHome clears it before it adds
 * one, so there are never more than HOMES_MAX.
 */
async function chosenHomes(ctx: QueryCtx, organizationId: Id<"organizations">) {
  return await ctx.db
    .query("properties")
    .withIndex("by_organizationId_and_onWebsiteAt", (q) => q.eq("organizationId", organizationId).gt("onWebsiteAt", 0))
    .take(HOMES_MAX);
}

/** A home's photos the agent confirmed they may use there, how many were added since, and when the newest was. */
async function photosFor(ctx: QueryCtx, home: Doc<"properties">) {
  const photos = await ctx.db
    .query("propertyPhotos")
    .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", home._id))
    .take(MAX_PHOTOS_PER_PROPERTY);
  const until = home.websitePhotosOk?.at ?? 0;
  const confirmed = photos.filter((photo) => photo.createdAt <= until);
  return { confirmed, waiting: photos.length - confirmed.length, newest: Math.max(0, ...photos.map((photo) => photo.createdAt)) };
}

const textOrNull = (text: string | undefined) => text?.trim() || null;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The brokerage as typed in Personalize. Null when it is only the workspace's name, which Personalize starts with,
 * unless the owner or an admin said that is the brokerage's licensed name (confirmBrokerage).
 */
function brokerageOf(org: Doc<"organizations">, style: Doc<"agentStyles"> | null) {
  const typed = textOrNull(style?.brokerageName);
  if (!typed || !sameName(typed, org.name)) return typed;
  return org.websiteBrokerageOk && sameName(org.websiteBrokerageOk.name, typed) ? typed : null;
}

/** What the page and its settings are both made of, read once: the owner's saved details, and the homes on it with their photos. */
async function readWebsite(ctx: QueryCtx, org: Doc<"organizations">) {
  const style = await styleOf(ctx, org._id, org.ownerId);
  const chosen = (await chosenHomes(ctx, org._id)).filter(canBeOnWebsite);
  return { style, homes: await Promise.all(chosen.map(async (home) => ({ home, photos: await photosFor(ctx, home) }))) };
}

/**
 * The page itself, field by field (lib/website WebsitePage). The agent on it is the workspace's owner, with only what
 * they saved in Personalize: never a sign-in email, and never the workspace's name in place of their brokerage's. Of a
 * home: its facts, the description the agent approved and the photos they confirmed. Never the seller, an offer, a
 * showing, a note, a draft or what the assistant read in a photo.
 */
async function websitePage(ctx: QueryCtx, org: Doc<"organizations">, { style, homes }: Awaited<ReturnType<typeof readWebsite>>): Promise<WebsitePage> {
  const showPrice = style?.flyerShowPrice !== false;
  const fileUrl = async (id: Id<"_storage"> | undefined) => (id ? await ctx.storage.getUrl(id) : null);
  return {
    agent: {
      name: textOrNull(style?.name),
      title: textOrNull(style?.title),
      phone: textOrNull(style?.phone),
      email: textOrNull(style?.email),
      license: textOrNull(style?.licenseNumber),
      brokerage: brokerageOf(org, style),
      photoUrl: await fileUrl(style?.headshotStorageId),
      logoUrl: await fileUrl(style?.logoStorageId),
      accentColor: lookOf(style).accentColor,
    },
    ...wordsThatFit(org.agentBio, org.testimonials),
    homes: await Promise.all(
      homes.map(async ({ home, photos }): Promise<WebsiteHome> => {
        const urls = await Promise.all(photos.confirmed.slice(0, HOME_PHOTOS_MAX).map((photo) => fileUrl(photo.smallStorageId ?? photo.storageId)));
        return {
          address: home.address,
          city: textOrNull(home.city),
          state: textOrNull(home.state),
          zip: textOrNull(home.zip),
          standing: WEBSITE_STAGES[home.stage],
          price: showPrice ? (home.listPrice ?? null) : null,
          beds: home.beds ?? null,
          baths: home.baths ?? null,
          sqft: home.sqft ?? null,
          headline: textOrNull(home.headline),
          description: textOrNull(home.description),
          photoUrls: urls.filter((url) => url !== null),
        };
      }),
    ),
  };
}

/**
 * Settings → Website: the page as visitors would see it, and what can be chosen for it. For people signed in to the
 * workspace only; nothing here is on the internet.
 */
export const preview = query({
  args: {},
  handler: async (ctx) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const offered = (
      await Promise.all(
        (["live", "under_contract"] as const).map((stage) =>
          ctx.db
            .query("properties")
            .withIndex("by_organizationId_and_stage", (q) => q.eq("organizationId", org._id).eq("stage", stage))
            .order("desc")
            .take(HOMES_OFFERED + 1),
        ),
      )
    ).flatMap((homes) => ({ homes: homes.slice(0, HOMES_OFFERED), more: homes.length > HOMES_OFFERED }));
    const website = await readWebsite(ctx, org);
    const { style, homes: chosen } = website;
    const rest = offered.flatMap(({ homes }) => homes).filter((home) => canBeOnWebsite(home) && !chosen.some((one) => one.home._id === home._id));
    const role = org.ownerId === identity.subject ? "owner" : (await getOrgUser(ctx, org._id, identity.subject))?.role;
    return {
      page: await websitePage(ctx, org, website),
      canChange: Boolean(role && hasMinRole(role, "admin")),
      /** The page is about the owner: whether that is who is looking. */
      isOwner: org.ownerId === identity.subject,
      /** Personalize has the workspace's name where the brokerage's goes, and nobody said that is right: that name. */
      brokerageToConfirm: brokerageOf(org, style) === null ? textOrNull(style?.brokerageName) : null,
      showsPrices: style?.flyerShowPrice !== false,
      homes: [
        ...chosen.map(({ home, photos: { confirmed, waiting, newest } }) => ({
          ...homeChoice(home), shown: true, photosConfirmed: confirmed.length, photosWaiting: waiting, newestPhotoAt: newest,
        })),
        ...rest.map((home) => ({ ...homeChoice(home), shown: false, photosConfirmed: 0, photosWaiting: 0, newestPhotoAt: 0 })),
      ],
      moreHomes: offered.some(({ more }) => more),
    };
  },
});

const homeChoice = (home: Doc<"properties">) => ({
  _id: home._id,
  address: home.address,
  city: home.city ?? null,
  stage: home.stage,
  hasDescription: Boolean(home.description?.trim()),
});

/** Save the words about the agent and the clients' quotes. Emptied boxes are saved as empty. */
export const saveWords = mutation({
  args: { bio: v.string(), quotes: v.array(v.object({ name: v.string(), text: v.string() })) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin", ONLY_ADMINS);
    await ctx.db.patch(org._id, { agentBio: bioToKeep(args.bio), testimonials: quotesToKeep(args.quotes) });
    return null;
  },
});

/** Record that the brokerage's licensed name is the one in Personalize, the same as the workspace's: `name`, as they read it. */
export const confirmBrokerage = mutation({
  args: { name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx, "admin", ONLY_ADMINS);
    const typed = textOrNull((await styleOf(ctx, org._id, org.ownerId))?.brokerageName);
    if (typed !== args.name) throw new Error("The brokerage's name in Personalize was changed a moment ago. Look at it again.");
    await ctx.db.patch(org._id, { websiteBrokerageOk: { name: typed, at: Date.now(), clerkUserId: identity.subject } });
    return null;
  },
});

async function ownHome(ctx: QueryCtx, organizationId: Id<"organizations">, id: Id<"properties">) {
  const home = await ctx.db.get(id);
  if (!home || home.organizationId !== organizationId) throw new Error("Property not found");
  return home;
}

const NOT_FOR_WEBSITE = "Only a home that is Live or Under contract can be on your website.";

/** Put a home on the website, or take it off. Taking it off forgets nothing else about it. */
export const showHome = mutation({
  args: { propertyId: v.id("properties"), show: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin", ONLY_ADMINS);
    const home = await ownHome(ctx, org._id, args.propertyId);
    if (!args.show) {
      await ctx.db.patch(home._id, { onWebsiteAt: undefined });
      return null;
    }
    if (!canBeOnWebsite(home)) throw new Error(NOT_FOR_WEBSITE);
    const chosen = await chosenHomes(ctx, org._id);
    if (chosen.some((one) => one._id === home._id)) return null;
    const gone = chosen.filter((one) => !canBeOnWebsite(one));
    if (chosen.length - gone.length >= HOMES_MAX) throw new Error(`Your website shows up to ${HOMES_MAX} homes. Take one off first.`);
    for (const one of gone) await ctx.db.patch(one._id, leavesWebsite(one));
    await ctx.db.patch(home._id, { onWebsiteAt: Date.now() });
    return null;
  },
});

/**
 * Record that the agent may use this home's photos on their website: the ones they were looking at, so up to `upTo`,
 * the newest of those (one added meanwhile is asked about again). Or, without it, take that back.
 */
export const confirmPhotos = mutation({
  args: { propertyId: v.id("properties"), upTo: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx, "admin", ONLY_ADMINS);
    const home = await ownHome(ctx, org._id, args.propertyId);
    if (args.upTo && !canBeOnWebsite(home)) throw new Error(NOT_FOR_WEBSITE);
    await ctx.db.patch(home._id, {
      websitePhotosOk: args.upTo ? { at: Math.min(args.upTo, Date.now()), clerkUserId: identity.subject } : undefined,
    });
    return null;
  },
});
