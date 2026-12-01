import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

/**
 * Supported template variables and their sample values for preview.
 */
export const TEMPLATE_VARIABLES = {
  "{{firstName}}": "John",
  "{{lastName}}": "Smith",
  "{{spouseName}}": "Jane",
  "{{agentName}}": "Agent Name",
  "{{agentPhone}}": "(555) 123-4567",
  "{{agentEmail}}": "agent@example.com",
  "{{companyName}}": "Acme Realty",
} as const;

/**
 * Replace template variables with actual contact/org data.
 */
export function substituteVariables(
  text: string,
  data: Record<string, string>
): string {
  let result = text;
  for (const [key, value] of Object.entries(data)) {
    result = result.replaceAll(key, value);
  }
  return result;
}

/**
 * List email templates for the org, optionally filtered by category.
 */
export const list = query({
  args: {
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let templates = await ctx.db
      .query("emailTemplates")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    if (args.category) {
      templates = templates.filter((t) => t.category === args.category);
    }

    return templates;
  },
});

/**
 * Get a single template by ID.
 */
export const get = query({
  args: { id: v.id("emailTemplates") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const template = await ctx.db.get(args.id);
    if (!template || template.organizationId !== org._id) return null;
    return template;
  },
});

/**
 * Create a new email template.
 */
export const create = mutation({
  args: {
    name: v.string(),
    subject: v.string(),
    body: v.string(),
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
    variables: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    return await ctx.db.insert("emailTemplates", {
      organizationId: org._id,
      name: args.name,
      subject: args.subject,
      body: args.body,
      category: args.category,
      variables: args.variables,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update an existing email template.
 */
export const update = mutation({
  args: {
    id: v.id("emailTemplates"),
    name: v.optional(v.string()),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
    variables: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const template = await ctx.db.get(args.id);
    if (!template || template.organizationId !== org._id) {
      throw new Error("Template not found");
    }

    const { id: _id, ...updates } = args;
    // Filter out undefined values
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Delete an email template (with safety check for active campaigns).
 */
export const remove = mutation({
  args: { id: v.id("emailTemplates") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const template = await ctx.db.get(args.id);
    if (!template || template.organizationId !== org._id) {
      throw new Error("Template not found");
    }

    // Check if used in any active campaign
    const campaigns = await ctx.db
      .query("dripCampaigns")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    const usedInCampaign = campaigns.find(
      (c) => c.isActive && c.steps.some((s) => s.templateId === args.id)
    );

    if (usedInCampaign) {
      throw new Error(
        `Template is used in active campaign "${usedInCampaign.name}". Deactivate the campaign first.`
      );
    }

    await ctx.db.delete(args.id);
  },
});
