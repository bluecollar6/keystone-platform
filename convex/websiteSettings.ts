import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { MAILING_ADDRESS_MAX } from "./lib/marketingReady";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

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
    if (args.agentBio !== undefined) patch.agentBio = args.agentBio;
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
    if (address.length > MAILING_ADDRESS_MAX) throw new Error("Keep the mailing address to 300 characters.");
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
    if (args.testimonials !== undefined) patch.testimonials = args.testimonials;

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
