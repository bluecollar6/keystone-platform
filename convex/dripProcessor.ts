import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Query for enrollments that are due.
 */
export const getDueEnrollments = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    // Get all active enrollments
    const allEnrollments = await ctx.db.query("dripEnrollments").collect();
    return allEnrollments.filter(
      (e) =>
        e.status === "active" &&
        e.nextActionAt !== undefined &&
        e.nextActionAt <= now
    );
  },
});

/**
 * Get data needed to process a single enrollment step.
 */
export const getEnrollmentData = internalQuery({
  args: { enrollmentId: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!enrollment) return null;

    const campaign = await ctx.db.get(enrollment.campaignId);
    if (!campaign) return null;

    const contact = await ctx.db.get(enrollment.contactId);
    if (!contact) return null;

    const org = await ctx.db.get(enrollment.organizationId);
    if (!org) return null;

    const step = campaign.steps[enrollment.currentStep];
    if (!step) return null;

    const template = await ctx.db.get(step.templateId);
    if (!template) return null;

    // Get the agent (org owner) for variable substitution
    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();
    const agent = users.find((u) => u.role === "owner") ?? users[0];

    return {
      enrollment,
      campaign,
      contact,
      org,
      step,
      template,
      agent,
    };
  },
});

/**
 * Advance an enrollment to the next step or mark as completed.
 */
export const advanceEnrollment = internalMutation({
  args: { enrollmentId: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!enrollment) return;

    const campaign = await ctx.db.get(enrollment.campaignId);
    if (!campaign) return;

    const nextStep = enrollment.currentStep + 1;

    if (nextStep >= campaign.steps.length) {
      // Campaign complete
      await ctx.db.patch(args.enrollmentId, {
        status: "completed",
        currentStep: nextStep,
        nextActionAt: undefined,
      });
    } else {
      // Advance to next step
      const delay = campaign.steps[nextStep].delayDays;
      await ctx.db.patch(args.enrollmentId, {
        currentStep: nextStep,
        nextActionAt: Date.now() + delay * DAY_MS,
      });
    }
  },
});

/**
 * Mark an enrollment as unsubscribed.
 */
export const markUnsubscribed = internalMutation({
  args: { enrollmentId: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.enrollmentId, {
      status: "unsubscribed",
      nextActionAt: undefined,
    });
  },
});
