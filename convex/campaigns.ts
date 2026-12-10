import { query, mutation, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

export const STEP_TEMPLATE_NOT_HERE =
  "A step uses a template that is not in this workspace (it may have been deleted). Choose another template for that step.";

/**
 * Every step's template must exist and be this workspace's: a step pointing at another workspace's template would
 * email that workspace's words. Reading each one also makes a step-add and that template's delete conflict, so one
 * of them is retried and sees the other.
 */
async function refuseTemplatesNotHere(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  steps: ReadonlyArray<{ templateId: Id<"emailTemplates"> }>,
) {
  for (const templateId of new Set(steps.map((step) => step.templateId))) {
    const template = await ctx.db.get(templateId);
    if (!template || template.organizationId !== organizationId) throw new Error(STEP_TEMPLATE_NOT_HERE);
  }
}

/**
 * List all drip campaigns for the org.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return await ctx.db
      .query("dripCampaigns")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();
  },
});

/**
 * Get a single campaign by ID.
 */
export const get = query({
  args: { id: v.id("dripCampaigns") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const campaign = await ctx.db.get(args.id);
    if (!campaign || campaign.organizationId !== org._id) return null;
    return campaign;
  },
});

/**
 * Create a new drip campaign.
 */
export const create = mutation({
  args: {
    name: v.string(),
    triggerTag: v.optional(v.string()),
    steps: v.array(
      v.object({
        delayDays: v.number(),
        templateId: v.id("emailTemplates"),
        channel: v.union(v.literal("email"), v.literal("sms")),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    await refuseTemplatesNotHere(ctx, org._id, args.steps);

    return await ctx.db.insert("dripCampaigns", {
      organizationId: org._id,
      name: args.name,
      triggerTag: args.triggerTag,
      steps: args.steps,
      isActive: false,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update a drip campaign.
 */
export const update = mutation({
  args: {
    id: v.id("dripCampaigns"),
    name: v.optional(v.string()),
    triggerTag: v.optional(v.string()),
    steps: v.optional(
      v.array(
        v.object({
          delayDays: v.number(),
          templateId: v.id("emailTemplates"),
          channel: v.union(v.literal("email"), v.literal("sms")),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const campaign = await ctx.db.get(args.id);
    if (!campaign || campaign.organizationId !== org._id) {
      throw new Error("Campaign not found");
    }
    if (args.steps) await refuseTemplatesNotHere(ctx, org._id, args.steps);

    const { id: _id, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Toggle campaign active/inactive.
 */
export const toggleActive = mutation({
  args: { id: v.id("dripCampaigns") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const campaign = await ctx.db.get(args.id);
    if (!campaign || campaign.organizationId !== org._id) {
      throw new Error("Campaign not found");
    }

    await ctx.db.patch(args.id, { isActive: !campaign.isActive });
    return { isActive: !campaign.isActive };
  },
});
