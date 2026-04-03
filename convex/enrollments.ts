import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";
import { Id } from "./_generated/dataModel";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Enroll a contact in a drip campaign.
 */
export const enroll = mutation({
  args: {
    campaignId: v.id("dripCampaigns"),
    contactId: v.id("contacts"),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.organizationId !== org._id) {
      throw new Error("Campaign not found");
    }

    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    // Check if already enrolled and active
    const existing = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .filter((q) =>
        q.and(
          q.eq(q.field("campaignId"), args.campaignId),
          q.eq(q.field("status"), "active")
        )
      )
      .first();

    if (existing) {
      throw new Error("Contact is already enrolled in this campaign");
    }

    // Calculate first action time
    const firstDelay =
      campaign.steps.length > 0 ? campaign.steps[0].delayDays : 0;

    return await ctx.db.insert("dripEnrollments", {
      organizationId: org._id,
      campaignId: args.campaignId,
      contactId: args.contactId,
      status: "active",
      currentStep: 0,
      nextActionAt: Date.now() + firstDelay * DAY_MS,
      enrolledAt: Date.now(),
    });
  },
});

/**
 * Auto-enroll a contact when a matching trigger tag is added.
 * Called internally from contact update logic.
 */
export const autoEnrollByTag = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    tag: v.string(),
  },
  handler: async (ctx, args) => {
    // Find active campaigns with this trigger tag
    const campaigns = await ctx.db
      .query("dripCampaigns")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .filter((q) =>
        q.and(
          q.eq(q.field("triggerTag"), args.tag),
          q.eq(q.field("isActive"), true)
        )
      )
      .collect();

    for (const campaign of campaigns) {
      // Check if already enrolled
      const existing = await ctx.db
        .query("dripEnrollments")
        .withIndex("by_contactId", (q) =>
          q.eq("contactId", args.contactId)
        )
        .filter((q) =>
          q.and(
            q.eq(q.field("campaignId"), campaign._id),
            q.eq(q.field("status"), "active")
          )
        )
        .first();

      if (!existing && campaign.steps.length > 0) {
        const firstDelay = campaign.steps[0].delayDays;
        await ctx.db.insert("dripEnrollments", {
          organizationId: args.organizationId,
          campaignId: campaign._id,
          contactId: args.contactId,
          status: "active",
          currentStep: 0,
          nextActionAt: Date.now() + firstDelay * DAY_MS,
          enrolledAt: Date.now(),
        });
      }
    }
  },
});

/**
 * List enrollments for a specific contact.
 */
export const listByContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const enrollments = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();

    return enrollments.filter((e) => e.organizationId === org._id);
  },
});

/**
 * List enrollments for a specific campaign.
 */
export const listByCampaign = query({
  args: { campaignId: v.id("dripCampaigns") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const enrollments = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) =>
        q.eq("campaignId", args.campaignId)
      )
      .collect();

    return enrollments.filter((e) => e.organizationId === org._id);
  },
});

/**
 * Pause an enrollment.
 */
export const pause = mutation({
  args: { id: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const enrollment = await ctx.db.get(args.id);
    if (!enrollment || enrollment.organizationId !== org._id) {
      throw new Error("Enrollment not found");
    }
    if (enrollment.status !== "active") {
      throw new Error("Can only pause active enrollments");
    }
    await ctx.db.patch(args.id, { status: "paused" });
  },
});

/**
 * Resume a paused enrollment.
 */
export const resume = mutation({
  args: { id: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const enrollment = await ctx.db.get(args.id);
    if (!enrollment || enrollment.organizationId !== org._id) {
      throw new Error("Enrollment not found");
    }
    if (enrollment.status !== "paused") {
      throw new Error("Can only resume paused enrollments");
    }
    // Recalculate nextActionAt from now
    const campaign = await ctx.db.get(enrollment.campaignId);
    if (!campaign) throw new Error("Campaign not found");

    const step = campaign.steps[enrollment.currentStep];
    const nextActionAt = step ? Date.now() + step.delayDays * DAY_MS : undefined;

    await ctx.db.patch(args.id, {
      status: "active",
      nextActionAt,
    });
  },
});

/**
 * Cancel an enrollment.
 */
export const cancel = mutation({
  args: { id: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const enrollment = await ctx.db.get(args.id);
    if (!enrollment || enrollment.organizationId !== org._id) {
      throw new Error("Enrollment not found");
    }
    await ctx.db.patch(args.id, { status: "completed", nextActionAt: undefined });
  },
});
