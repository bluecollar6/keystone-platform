"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { logger } from "./lib/logger";

/**
 * The property assistant: reads listing photos and drafts the description.
 *
 * Ported from estate-vision's src/vision.js. Two rules carry over from there:
 * the model reports only what is in the photo, and nothing it writes is used
 * until a person approves it. Each call's real cost, from the token counts the
 * API returns, is added to the property's running total.
 */

const MODEL = "claude-opus-5-5";
/** Anthropic's published rates for MODEL, in dollars per million tokens. */
const INPUT_PER_MTOK = 4;
const OUTPUT_PER_MTOK = 20;

const result = v.union(
  v.object({ ok: v.literal(true), costUsd: v.number() }),
  v.object({ ok: v.literal(false), message: v.string() }),
);
type Result = { ok: true; costUsd: number } | { ok: false; message: string };

// ─── Photo reading ──────────────────────────────────────────────────

/**
 * Split deliberately into fixed and loose features. `fixedFeatures` is the
 * architecture a buyer will see in person; `furniture` is staging.
 */
const READING_SCHEMA = {
  type: "object",
  properties: {
    roomType: {
      type: "string",
      description: 'A short plain label for the space, e.g. "kitchen", "primary bedroom", "front exterior", "pool and lanai".',
    },
    isExterior: {
      type: "boolean",
      description: "True for outdoor shots: facades, gardens, pools, decks, views.",
    },
    fixedFeatures: {
      type: "array",
      items: { type: "string" },
      description:
        'Architectural elements that will still be there after the sale: walls, windows and their glazing bars, doorways, beams, staircases, fireplaces, built-in cabinetry, worktops, flooring runs. Give position and count where visible, e.g. "three sash windows on the left wall".',
    },
    materials: {
      type: "array",
      items: { type: "string" },
      description: 'Surfaces and finishes, e.g. "white oak floorboards", "honed marble worktop", "exposed red brick".',
    },
    furniture: {
      type: "array",
      items: { type: "string" },
      description: "Movable contents: seating, tables, rugs, lamps, art, plants, bedding.",
    },
    palette: {
      type: "array",
      items: { type: "string" },
      description: 'Three to five dominant colours in plain words, e.g. "warm cream", "deep forest green".',
    },
    light: {
      type: "string",
      description: 'Where the light comes from and its quality, e.g. "strong afternoon sun from the left-hand windows, warm and directional".',
    },
    exits: {
      type: "array",
      items: { type: "string" },
      description:
        'Every visible opening out of this space and what can be seen through it. Always name the space on the other side, even when you can only infer it from a sliver: "doorway on the back wall opening to what appears to be a hallway", "sliding glass doors to a screened pool deck". If the space beyond is unreadable, say so: "doorway on the left to an unlit space". Empty array only if the view is fully enclosed.',
    },
    appeal: {
      type: "string",
      enum: ["hero", "supporting", "utility"],
      description:
        '"hero" for the shots that sell the property: the view, the pool, the kitchen, the best exterior. "utility" for spaces that have to be shown but that nobody lingers on: powder rooms, garages, laundries, corridors. "supporting" for everything else. Judge the photograph, not the room: a badly lit or unfurnished hero space is not a hero shot.',
    },
    sceneDescription: {
      type: "string",
      description:
        "Sixty to ninety words of flowing present-tense prose describing exactly what is visible. Concrete and specific. No camera direction, no mood adjectives, no sales language.",
    },
  },
  required: [
    "roomType", "isExterior", "fixedFeatures", "materials", "furniture",
    "palette", "light", "exits", "appeal", "sceneDescription",
  ],
  additionalProperties: false,
} as const;

const READING_SYSTEM = `You describe photographs of real properties that are for sale. Your description is the factual record that later marketing (the listing description, flyers, a walkthrough video) is checked against, so that nothing is claimed that a buyer will not find when they visit.

Report only what is actually visible in the frame. Never guess at rooms you cannot see, never infer the property's size or layout beyond the shot, and never add a plausible-sounding detail that is not in the image. If something is ambiguous or cut off, describe it as it appears rather than resolving it.

Write plainly. This is a reference document, not marketing copy: no adjectives that sell, no atmosphere, no "inviting" or "stunning". Do not describe or speculate about any people who appear.

One exception to "report only what you see": for exits, you may name the space beyond an opening from partial evidence, as long as you mark it as inferred. A glimpse of a toilet through a door is enough to call it a bathroom.`;

type Reading = {
  roomType: string; isExterior: boolean; fixedFeatures: string[]; materials: string[];
  furniture: string[]; palette: string[]; light: string; exits: string[];
  appeal: "hero" | "supporting" | "utility"; sceneDescription: string;
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function asReading(value: unknown): Reading | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  const lists = [r.fixedFeatures, r.materials, r.furniture, r.palette, r.exits];
  if (
    typeof r.roomType !== "string" || typeof r.isExterior !== "boolean" ||
    typeof r.light !== "string" || typeof r.sceneDescription !== "string" ||
    !lists.every(isStringArray) ||
    (r.appeal !== "hero" && r.appeal !== "supporting" && r.appeal !== "utility")
  ) return null;
  const list = (items: unknown) => (items as string[]).slice(0, 40).map((item) => item.slice(0, 300));
  return {
    roomType: r.roomType.slice(0, 120),
    isExterior: r.isExterior,
    fixedFeatures: list(r.fixedFeatures),
    materials: list(r.materials),
    furniture: list(r.furniture),
    palette: list(r.palette),
    light: r.light.slice(0, 500),
    exits: list(r.exits),
    appeal: r.appeal,
    sceneDescription: r.sceneDescription.slice(0, 2000),
  };
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/** Read one photo and store what is in it. Costs a few cents; the caller shows the estimate first. */
export const readPhoto = action({
  args: { photoId: v.id("propertyPhotos"), again: v.optional(v.boolean()) },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const target = await ctx.runQuery(internal.propertyAssistant.photoToRead, {
      photoId: args.photoId,
      again: args.again ?? false,
    });
    if (!target.ok) return target;
    if (!IMAGE_TYPES.includes(target.contentType as ImageType)) {
      return { ok: false, message: "The assistant can read JPG, PNG, GIF and WebP photos. Upload this one in one of those formats." };
    }
    const blob = await ctx.storage.get(target.storageId);
    if (!blob) return { ok: false, message: "The photo file is missing. Remove it and upload it again." };
    const data = Buffer.from(await blob.arrayBuffer()).toString("base64");

    const answer = await ask(ctx, {
      system: READING_SYSTEM,
      schema: READING_SCHEMA,
      effort: "low",
      maxTokens: 4096,
      content: [
        { type: "image", source: { type: "base64", media_type: target.contentType as ImageType, data } },
        { type: "text", text: "Describe this property photo." },
      ],
    });
    if (!answer.ok) return answer;
    const reading = asReading(answer.json);
    if (!reading) return { ok: false, message: "The assistant's answer could not be read. Try this photo again." };

    await ctx.runMutation(internal.propertyAssistant.saveReading, {
      photoId: args.photoId,
      propertyId: target.propertyId,
      reading: { ...reading, model: answer.model, readAt: Date.now(), costUsd: answer.costUsd },
    });
    return { ok: true, costUsd: answer.costUsd };
  },
});

// ─── Description ────────────────────────────────────────────────────

const DESCRIPTION_SCHEMA = {
  type: "object",
  properties: {
    headline: {
      type: "string",
      description: "One line, at most 80 characters, naming the property's strongest true feature. No exclamation marks.",
    },
    description: {
      type: "string",
      description: "The listing description: 120 to 180 words in two or three short paragraphs separated by a blank line.",
    },
    sellingPoints: {
      type: "array",
      items: { type: "string" },
      description: "Four to six short factual bullet points, each under 60 characters, each traceable to the facts or photos.",
    },
  },
  required: ["headline", "description", "sellingPoints"],
  additionalProperties: false,
} as const;

const DESCRIPTION_SYSTEM = `You write listing descriptions for a real estate agent, who will read, edit and approve your draft before anyone else sees it.

Use only the facts the agent entered and what is recorded as visible in the photos. Do not state anything else as fact: no school districts, commute times, neighbourhood claims, renovation dates, appliance brands, lot size, HOA details or views unless they appear in what you were given. If a detail would help but is missing, leave it out rather than guessing. When a number was given (bedrooms, bathrooms, square feet, price), use exactly that number.

Follow fair housing law. Describe the property, never the people who might live in it or near it. Do not mention or imply anything about race, colour, religion, sex, disability, familial status, national origin or age: no "perfect for families", "ideal for a young couple", "safe neighbourhood", "walking distance to church", "exclusive" or similar. Describe features, not who they suit.

Write like a careful agent, not an advertisement: specific nouns from the photos (the materials, the built-in features, the light, the outdoor space), plain verbs, no superlatives that the facts do not support, no all-caps, no exclamation marks. Lead with the strongest room or feature the photos marked as a hero shot. Staging furniture is not a feature of the home, so do not sell it.`;

/** Draft a description from the facts and photo readings, and park it for the agent to approve. */
export const draftDescription = action({
  args: { propertyId: v.id("properties") },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const context = await ctx.runQuery(internal.propertyAssistant.descriptionContext, {
      propertyId: args.propertyId,
    });
    if (!context.ok) return context;

    const answer = await ask(ctx, {
      system: DESCRIPTION_SYSTEM,
      schema: DESCRIPTION_SCHEMA,
      effort: "medium",
      maxTokens: 8000,
      content: [{ type: "text", text: `Write the listing description for this property.\n\n${context.brief}` }],
    });
    if (!answer.ok) return answer;
    const draft = answer.json as { headline?: unknown; description?: unknown; sellingPoints?: unknown } | null;
    if (
      !draft || typeof draft.headline !== "string" || typeof draft.description !== "string" ||
      !draft.description.trim() || !isStringArray(draft.sellingPoints)
    ) {
      return { ok: false, message: "The assistant's draft could not be read. Try again." };
    }

    await ctx.runMutation(internal.propertyAssistant.saveDescriptionDraft, {
      propertyId: args.propertyId,
      headline: draft.headline,
      description: draft.description,
      sellingPoints: draft.sellingPoints,
      model: answer.model,
      costUsd: answer.costUsd,
    });
    return { ok: true, costUsd: answer.costUsd };
  },
});

// ─── The one place that talks to Anthropic ──────────────────────────

type Answer =
  | { ok: true; json: unknown; costUsd: number; model: string }
  | { ok: false; message: string };

async function ask(
  ctx: ActionCtx,
  request: {
    system: string;
    schema: Record<string, unknown>;
    effort: "low" | "medium";
    maxTokens: number;
    content: Anthropic.Beta.BetaContentBlockParam[];
  },
): Promise<Answer> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { ok: false, message: "The assistant is not connected yet. An Anthropic API key needs to be added to the backend." };
  }
  // The SDK retries timeouts, 429 and 5xx with backoff: three attempts in all.
  const client = new Anthropic({ apiKey, maxRetries: 2 });

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: request.maxTokens,
      system: request.system,
      // If a safety classifier declines, Anthropic re-runs the request on its
      // default fallback model inside the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: request.effort,
        format: { type: "json_schema", schema: request.schema },
      },
      messages: [{ role: "user", content: request.content }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      await alert(ctx, "The assistant's Anthropic API key was rejected. Replace it in the backend settings.");
      return { ok: false, message: "The assistant's API key was rejected. It needs to be replaced in the backend settings." };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { ok: false, message: "The assistant is busy right now. Wait a minute and try again." };
    }
    if (error instanceof Anthropic.BadRequestError) {
      logger.error("Anthropic rejected the request", { message: error.message });
      await alert(ctx, `The assistant's request was rejected by Anthropic: ${error.message}`);
      return { ok: false, message: "The assistant could not process that. Nothing was charged." };
    }
    if (error instanceof Anthropic.APIError) {
      logger.error("Anthropic error", { status: error.status, message: error.message });
      return { ok: false, message: "The assistant had a problem on its side. Try again in a moment." };
    }
    logger.error("Could not reach Anthropic", { error: String(error) });
    return { ok: false, message: "The assistant could not be reached. Check your connection and try again." };
  }

  const costUsd = Number(
    ((response.usage.input_tokens * INPUT_PER_MTOK + response.usage.output_tokens * OUTPUT_PER_MTOK) / 1e6).toFixed(5),
  );
  if (response.stop_reason === "refusal") {
    return { ok: false, message: "The assistant declined this one. Try a different photo or edit by hand." };
  }
  if (response.stop_reason === "max_tokens") {
    return { ok: false, message: "The assistant ran out of room before finishing. Try again." };
  }
  const text = response.content.find((block) => block.type === "text");
  if (!text || text.type !== "text") {
    return { ok: false, message: "The assistant returned an empty answer. Try again." };
  }
  try {
    return { ok: true, json: JSON.parse(text.text), costUsd, model: response.model };
  } catch {
    return { ok: false, message: "The assistant's answer could not be read. Try again." };
  }
}

async function alert(ctx: ActionCtx, message: string) {
  try {
    await ctx.runMutation(internal.propertyAssistant.recordAssistantFailure, { message });
  } catch (error) {
    logger.error("Could not record the assistant failure", { error: String(error) });
  }
}
