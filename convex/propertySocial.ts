import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { socialChoices, socialOccasion, socialPlatform, socialPurpose } from "./schema";
import { agentCard, styleOf, writingLines } from "./personalize";
import {
  AI_BUDGET_PER_PROPERTY_USD,
  SOCIAL_INSTRUCTION_CHARS,
  SOCIAL_OCCASIONS,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_KEYS,
  SOCIAL_POSTS_ESTIMATE_USD,
  SOCIAL_REVISION_ESTIMATE_USD,
  defaultSocialChoices,
  defaultSocialPurpose,
  socialChoiceLines,
  type SocialChoices,
  type SocialOccasion,
  type SocialPlatform,
  type SocialPurpose,
} from "./lib/propertyStages";

/**
 * A property's social posts. Each occasion (just listed, open house, …) keeps
 * its own posts, and Facebook, Instagram and the short post are separate: each
 * is written to its own format, edited by hand on its own, and changed by the
 * assistant on its own, with one step of undo.
 *
 * The actions that talk to the assistant are in propertyAssistantActions.ts.
 * Refusals come back as `{ ok: false, message }` so the agent sees the reason.
 */

const refusal = v.object({ ok: v.literal(false), message: v.string() });
const done = v.object({ ok: v.literal(true) });

type Property = Doc<"properties">;
type Row = Doc<"propertySocialPosts">;

/** At most five occasions of three posts each. */
const MAX_ROWS = 50;

async function rowsOf(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">): Promise<Row[]> {
  return await ctx.db
    .query("propertySocialPosts")
    .withIndex("by_propertyId_and_occasion_and_platform", (q) => q.eq("propertyId", propertyId))
    .take(MAX_ROWS);
}

function choicesOf(style: Doc<"agentStyles"> | null): SocialChoices {
  return style?.socialChoices ?? defaultSocialChoices(style?.writingStyle);
}

function overBudget(spent: number | undefined, next: number): string | null {
  if ((spent ?? 0) + next <= AI_BUDGET_PER_PROPERTY_USD) return null;
  return `This property has reached its assistant budget of $${AI_BUDGET_PER_PROPERTY_USD}. Nothing more was spent.`;
}

function roundUsd(value: number): number {
  return Number(value.toFixed(5));
}

/**
 * One post's row. Posts written before each occasion kept its own set live on
 * the property itself; the first change to one of those moves the set here.
 */
async function rowFor(
  ctx: MutationCtx,
  property: Property,
  occasion: SocialOccasion,
  platform: SocialPlatform,
): Promise<Row | null> {
  const find = () =>
    ctx.db
      .query("propertySocialPosts")
      .withIndex("by_propertyId_and_occasion_and_platform", (q) =>
        q.eq("propertyId", property._id).eq("occasion", occasion).eq("platform", platform),
      )
      .unique();
  const row = await find();
  if (row) return row;
  const old = property.socialPosts;
  if (!old || old.occasion !== occasion) return null;
  const others = await rowsOf(ctx, property._id);
  if (others.some((other) => other.occasion === occasion)) return null;
  for (const key of SOCIAL_PLATFORM_KEYS) {
    await ctx.db.insert("propertySocialPosts", {
      organizationId: property.organizationId,
      propertyId: property._id,
      occasion,
      platform: key,
      text: old[key],
      note: old.note,
      generatedAt: old.generatedAt,
      updatedAt: old.generatedAt,
    });
  }
  return await find();
}

/** Put new words on a post, keeping the old ones for undo. */
async function setText(ctx: MutationCtx, property: Property, row: Row, text: string, previousText: string | undefined) {
  await ctx.db.patch(row._id, { text, previousText, updatedAt: Date.now() });
  // The property keeps a copy of its latest set, which the stage checklist and the picture post read.
  const latest = property.socialPosts;
  if (latest && latest.occasion === row.occasion) {
    await ctx.db.patch(property._id, { socialPosts: { ...latest, [row.platform]: text } });
  }
}

// ─── What the page shows ────────────────────────────────────────────

export const forProperty = query({
  args: { propertyId: v.id("properties") },
  returns: v.union(
    v.null(),
    v.object({
      choices: socialChoices,
      reviseEstimateUsd: v.number(),
      posts: v.array(
        v.object({
          occasion: socialOccasion,
          platform: socialPlatform,
          text: v.string(),
          note: v.union(v.string(), v.null()),
          purpose: socialPurpose,
          canUndo: v.boolean(),
          updatedAt: v.number(),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return null;
    const rows = await rowsOf(ctx, property._id);
    const posts = rows.map((row) => ({
      occasion: row.occasion,
      platform: row.platform,
      text: row.text,
      note: row.note ?? null,
      purpose: row.purpose ?? defaultSocialPurpose(row.occasion),
      canUndo: row.previousText !== undefined,
      updatedAt: row.updatedAt,
    }));
    const old = property.socialPosts;
    if (old && !rows.some((row) => row.occasion === old.occasion)) {
      for (const platform of SOCIAL_PLATFORM_KEYS) {
        posts.push({
          occasion: old.occasion,
          platform,
          text: old[platform],
          note: old.note ?? null,
          purpose: defaultSocialPurpose(old.occasion),
          canUndo: false,
          updatedAt: old.generatedAt,
        });
      }
    }
    return {
      choices: choicesOf(await styleOf(ctx, org._id, identity.subject)),
      reviseEstimateUsd: SOCIAL_REVISION_ESTIMATE_USD,
      posts,
    };
  },
});

// ─── Changes made by hand ───────────────────────────────────────────

const onePost = { propertyId: v.id("properties"), occasion: socialOccasion, platform: socialPlatform };

/** Keep the words the agent typed into one post. Free. */
export const saveEdit = mutation({
  args: { ...onePost, text: v.string() },
  returns: v.union(refusal, done),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return { ok: false as const, message: "Property not found." };
    const row = await rowFor(ctx, property, args.occasion, args.platform);
    if (!row) return { ok: false as const, message: "Write the posts first, then change them." };
    const text = args.text.trim();
    if (!text) return { ok: false as const, message: "A post cannot be empty. Undo, or type the post." };
    const { name, maxChars } = SOCIAL_PLATFORMS[args.platform];
    if (text.length > maxChars) {
      return {
        ok: false as const,
        message: `${name} takes at most ${maxChars.toLocaleString("en-US")} characters. This is ${text.length.toLocaleString("en-US")}.`,
      };
    }
    if (text !== row.text) await setText(ctx, property, row, text, row.text);
    return { ok: true as const };
  },
});

/** Bring back the words from before the last change. Pressing it again brings the change back. */
export const undo = mutation({
  args: onePost,
  returns: v.union(refusal, done),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return { ok: false as const, message: "Property not found." };
    const row = await rowFor(ctx, property, args.occasion, args.platform);
    if (!row || row.previousText === undefined) return { ok: false as const, message: "There is nothing to undo." };
    await setText(ctx, property, row, row.previousText, row.text);
    return { ok: true as const };
  },
});

// ─── For the assistant ──────────────────────────────────────────────

/** The facts and approved copy the assistant may use, with the agent's choices. Never guesses. */
async function brief(
  ctx: QueryCtx,
  property: Property,
  occasion: SocialOccasion,
  note: string | undefined,
  choices: SocialChoices,
  purpose: SocialPurpose,
): Promise<string[]> {
  const { org, identity } = await getWritableOrg(ctx);
  const style = await styleOf(ctx, org._id, identity.subject);
  const card = await agentCard(ctx, org, identity);
  const priceShown = choices.showPrice || occasion === "price_change";
  const facts = [
    ["Address", [property.address, property.city, property.state].filter(Boolean).join(", ")],
    ["Asking price", priceShown && property.listPrice ? `$${property.listPrice.toLocaleString("en-US")}` : undefined],
    ["Bedrooms", property.beds],
    ["Bathrooms", property.baths],
    ["Square feet", property.sqft?.toLocaleString("en-US")],
    ["Property type", property.propertyType],
  ].filter(([, value]) => value !== undefined && value !== "");
  // The tone and length come from the choices for this post, not from the description's settings.
  const preferences = writingLines(style).filter((line) => !/description about|^Tone:/.test(line));
  const lines = [
    `OCCASION: ${SOCIAL_OCCASIONS[occasion]}`,
    note?.trim() ? `DETAILS FROM THE AGENT FOR THIS POST: ${note.trim().slice(0, 300)}` : "",
    "",
    "THE AGENT'S CHOICES FOR THESE POSTS",
    ...socialChoiceLines(choices, occasion, purpose),
    "",
    "FACTS",
    ...facts.map(([label, value]) => `${label}: ${value}`),
    "",
    "APPROVED LISTING DESCRIPTION",
    property.headline ?? "",
    property.description ?? "",
    ...(property.sellingPoints?.length ? ["", `Selling points: ${property.sellingPoints.join("; ")}`] : []),
    "",
    "AGENT",
    [card.name, card.brokerageName, card.phone].filter(Boolean).join(", "),
    style?.hashtags ? `Hashtags the agent likes to use: ${style.hashtags}` : "",
    ...(preferences.length ? ["", "THE AGENT'S WRITING PREFERENCES", ...preferences] : []),
  ];
  return lines.filter((line, index) => line !== "" || lines[index - 1] !== "");
}

/** Check the caller may spend on these posts, and gather what the assistant needs to write them. */
export const writeContext = internalQuery({
  args: {
    propertyId: v.id("properties"),
    occasion: socialOccasion,
    note: v.optional(v.string()),
    choices: v.optional(socialChoices),
    purpose: v.optional(socialPurpose),
  },
  returns: v.union(
    refusal,
    v.object({ ok: v.literal(true), brief: v.string(), choices: socialChoices, purpose: socialPurpose }),
  ),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) {
      return { ok: false as const, message: "Property not found." };
    }
    const blocked = overBudget(property.aiSpendUsd, SOCIAL_POSTS_ESTIMATE_USD);
    if (blocked) return { ok: false as const, message: blocked };
    if (!property.description?.trim()) {
      return {
        ok: false as const,
        message: "Save a listing description first. The posts are written from the description you approved.",
      };
    }
    const choices = args.choices ?? choicesOf(await styleOf(ctx, org._id, identity.subject));
    const purpose = args.purpose ?? defaultSocialPurpose(args.occasion);
    const lines = await brief(ctx, property, args.occasion, args.note, choices, purpose);
    return { ok: true as const, brief: lines.join("\n"), choices, purpose };
  },
});

/** Keep a newly written set for its occasion, add its cost, and remember the choices for the next house. */
export const saveWritten = internalMutation({
  args: {
    propertyId: v.id("properties"),
    occasion: socialOccasion,
    note: v.optional(v.string()),
    choices: socialChoices,
    purpose: socialPurpose,
    facebook: v.string(),
    instagram: v.string(),
    short: v.string(),
    costUsd: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const style = await styleOf(ctx, org._id, identity.subject);
    if (style) await ctx.db.patch(style._id, { socialChoices: args.choices });
    else {
      await ctx.db.insert("agentStyles", {
        organizationId: org._id,
        clerkUserId: identity.subject,
        socialChoices: args.choices,
        updatedAt: Date.now(),
      });
    }

    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return null;
    const now = Date.now();
    const note = args.note?.trim().slice(0, 300) || undefined;
    const texts = {
      facebook: args.facebook.slice(0, SOCIAL_PLATFORMS.facebook.maxChars),
      instagram: args.instagram.slice(0, SOCIAL_PLATFORMS.instagram.maxChars),
      short: args.short.slice(0, SOCIAL_PLATFORMS.short.maxChars),
    };
    const rows = (await rowsOf(ctx, property._id)).filter((row) => row.occasion === args.occasion);
    // Posts written before each occasion kept its own set can still be undone to.
    const old = property.socialPosts?.occasion === args.occasion ? property.socialPosts : undefined;
    for (const platform of SOCIAL_PLATFORM_KEYS) {
      const row = rows.find((candidate) => candidate.platform === platform);
      if (row) {
        await ctx.db.patch(row._id, { text: texts[platform], previousText: row.text, note, purpose: args.purpose, generatedAt: now, updatedAt: now });
      } else {
        await ctx.db.insert("propertySocialPosts", {
          organizationId: property.organizationId,
          propertyId: property._id,
          occasion: args.occasion,
          platform,
          text: texts[platform],
          previousText: old?.[platform],
          note,
          purpose: args.purpose,
          generatedAt: now,
          updatedAt: now,
        });
      }
    }
    await ctx.db.patch(property._id, {
      socialPosts: { occasion: args.occasion, note, ...texts, generatedAt: now },
      aiSpendUsd: roundUsd((property.aiSpendUsd ?? 0) + args.costUsd),
    });
    return null;
  },
});

/** Check the caller may spend on a change to one post, and gather the post and the facts it must keep to. */
export const revisionContext = internalQuery({
  args: { ...onePost, instruction: v.string() },
  returns: v.union(refusal, v.object({ ok: v.literal(true), brief: v.string() })),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) {
      return { ok: false as const, message: "Property not found." };
    }
    const instruction = args.instruction.trim().slice(0, SOCIAL_INSTRUCTION_CHARS);
    if (!instruction) return { ok: false as const, message: "Type the change you want first." };
    const blocked = overBudget(property.aiSpendUsd, SOCIAL_REVISION_ESTIMATE_USD);
    if (blocked) return { ok: false as const, message: blocked };

    const rows = await rowsOf(ctx, property._id);
    const row = rows.find((candidate) => candidate.occasion === args.occasion && candidate.platform === args.platform);
    const old = property.socialPosts?.occasion === args.occasion ? property.socialPosts : undefined;
    const text = row?.text ?? old?.[args.platform];
    if (!text) return { ok: false as const, message: "Write the posts first, then change them." };

    const choices = choicesOf(await styleOf(ctx, org._id, identity.subject));
    const lines = [
      `THE CHANGE THE AGENT ASKS FOR: ${instruction}`,
      "",
      `THE FORMAT: ${SOCIAL_PLATFORMS[args.platform].rule}`,
      "",
      "THE POST AS IT IS NOW",
      text,
      "",
      "WHAT THE POST WAS WRITTEN FROM",
      ...(await brief(ctx, property, args.occasion, row?.note ?? old?.note, choices, row?.purpose ?? defaultSocialPurpose(args.occasion))),
    ];
    return { ok: true as const, brief: lines.join("\n") };
  },
});

/** Keep the assistant's change to one post, and add its cost. The words before it stay for undo. */
export const saveRevision = internalMutation({
  args: { ...onePost, text: v.string(), costUsd: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) return null;
    // The money is spent whether or not the post is still there.
    await ctx.db.patch(property._id, { aiSpendUsd: roundUsd((property.aiSpendUsd ?? 0) + args.costUsd) });
    const row = await rowFor(ctx, property, args.occasion, args.platform);
    if (!row) return null;
    const text = args.text.trim().slice(0, SOCIAL_PLATFORMS[args.platform].maxChars);
    const fresh = await ctx.db.get(property._id);
    if (text && fresh) await setText(ctx, fresh, row, text, row.text);
    return null;
  },
});
