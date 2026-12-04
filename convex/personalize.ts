import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser } from "./auth";
import { descriptionLength, writingStyle } from "./schema";

/**
 * Personalize: the choices an agent makes once so that everything Estate
 * Vision produces for them (flyers, descriptions, social posts) comes out
 * their way on every new listing.
 *
 * One row per person per workspace, keyed by the sign-in itself, so it works
 * whether or not a profile row has been created for them.
 */

export const DEFAULT_ACCENT = "#17403a";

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
  return {
    name: style?.name ?? me?.name ?? identity.name,
    phone: style?.phone ?? me?.phone,
    email: style?.email ?? me?.email ?? identity.email,
    brokerageName: style?.brokerageName ?? me?.brokerageName ?? org.name,
    licenseNumber: style?.licenseNumber ?? me?.licenseNumber,
    website: style?.website,
    accentColor: style?.accentColor ?? DEFAULT_ACCENT,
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
      accentColor: card.accentColor,
      flyerShowPrice: card.flyerShowPrice,
      flyerSmallPrint: card.flyerSmallPrint ?? "",
      writingStyle: style?.writingStyle ?? null,
      descriptionLength: style?.descriptionLength ?? ("medium" as const),
      closingLine: style?.closingLine ?? "",
      avoidWords: style?.avoidWords ?? [],
      hashtags: style?.hashtags ?? "",
      saved: style !== null,
    };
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
    accentColor: v.optional(v.string()),
    flyerShowPrice: v.optional(v.boolean()),
    flyerSmallPrint: v.optional(v.string()),
    writingStyle: v.optional(v.union(writingStyle, v.null())),
    descriptionLength: v.optional(descriptionLength),
    closingLine: v.optional(v.string()),
    avoidWords: v.optional(v.array(v.string())),
    hashtags: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // A person's own preferences: any member of the workspace may save theirs.
    const { org, identity } = await getAuthenticatedOrg(ctx);
    if (args.accentColor !== undefined && !/^#[0-9a-fA-F]{6}$/.test(args.accentColor)) {
      throw new Error("Choose a colour");
    }
    const website = text(args.website, 200);
    if (website && !/^https?:\/\//i.test(website) && !/^[\w-]+(\.[\w-]+)+/.test(website)) {
      throw new Error("That website address does not look right");
    }
    const avoid = [...new Set((args.avoidWords ?? []).map((word) => word.trim().slice(0, 60)).filter(Boolean))].slice(0, 30);
    // The whole form is saved each time, so a field left blank is cleared.
    const values = {
      name: text(args.name, 120),
      phone: text(args.phone, 40),
      email: text(args.email, 200),
      brokerageName: text(args.brokerageName, 120),
      licenseNumber: text(args.licenseNumber, 60),
      website,
      accentColor: args.accentColor?.toLowerCase(),
      flyerShowPrice: args.flyerShowPrice,
      flyerSmallPrint: text(args.flyerSmallPrint, 300),
      writingStyle: args.writingStyle ?? undefined,
      descriptionLength: args.descriptionLength,
      closingLine: text(args.closingLine, 160),
      avoidWords: avoid.length ? avoid : undefined,
      hashtags: text(args.hashtags, 300),
      updatedAt: Date.now(),
    };
    const existing = await styleOf(ctx, org._id, identity.subject);
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("agentStyles", { organizationId: org._id, clerkUserId: identity.subject, ...values });
    return null;
  },
});
