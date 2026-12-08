import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { fillMergeFields, MERGE_FIELD_SAMPLES, refuseUnknownMergeFields } from "./lib/mergeFields";

/**
 * Supported template variables and their sample values for preview (the one
 * list, in convex/lib/mergeFields.ts, shared with the preview in the browser).
 */
export const TEMPLATE_VARIABLES = MERGE_FIELD_SAMPLES;

/**
 * The merge fields for one person, as drips and newsletters fill them: the
 * contact's names, the agent's (the workspace owner's) details, and the company.
 */
export function mergeFields(
  contact: { primaryName: string; spouseName?: string },
  agent: { name?: string; phone?: string; email?: string } | null | undefined,
  org: { name: string },
): Record<string, string> {
  return {
    "{{firstName}}": contact.primaryName.split(" ")[0] ?? "",
    "{{lastName}}": contact.primaryName.split(" ").slice(1).join(" ") ?? "",
    "{{spouseName}}": contact.spouseName ?? "",
    "{{agentName}}": agent?.name ?? org.name,
    "{{agentPhone}}": agent?.phone ?? "",
    "{{agentEmail}}": agent?.email ?? "",
    "{{companyName}}": org.name,
  };
}

/**
 * Replace template variables with actual contact/org data, in one pass (text
 * that was put in is never read again). For an HTML body ("html") every value
 * is escaped, so a name can never become a link or markup; for a subject or a
 * text message ("text") it goes in as it is. A field we cannot fill is left as
 * typed: sends refuse those first (unknownMergeFields).
 */
export function substituteVariables(
  text: string,
  data: Record<string, string>,
  as: "html" | "text",
): string {
  return fillMergeFields(text, data, as);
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
    // A field nothing can fill would stop every drip step that uses this template, so it is refused here.
    refuseUnknownMergeFields(args.subject, args.body);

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
    refuseUnknownMergeFields(args.subject ?? "", args.body ?? "");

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
