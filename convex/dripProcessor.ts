import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { NOT_SENT_BECAUSE } from "./lib/resendSend";
import { unknownMergeFieldsMessage } from "./lib/mergeFields";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Query for enrollments that are due.
 */
export const getDueEnrollments = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    return await ctx.db.query("dripEnrollments").withIndex("by_status_nextActionAt", (q) => q.eq("status", "active").lte("nextActionAt", now)).collect();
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
        failedSends: undefined,
      });
    } else {
      // Advance to next step
      const delay = campaign.steps[nextStep].delayDays;
      await ctx.db.patch(args.enrollmentId, {
        currentStep: nextStep,
        nextActionAt: Date.now() + delay * DAY_MS,
        failedSends: undefined,
      });
    }
  },
});

/** A step's email is tried on this many daily runs before the drip stops for that contact. */
export const MAX_DRIP_SEND_ATTEMPTS = 3;

/**
 * A step's email did not go. The enrollment stays on that step in every case,
 * so the next daily run tries it again.
 *
 * - Busy or unreachable service: nothing more; it is nobody's fault.
 * - Sending not set up (our key or domain): not the contact's fault either, so
 *   it does not count against them; the agent gets one alert a day, not one
 *   per contact.
 * - Refused (most likely the address): counts. After MAX_DRIP_SEND_ATTEMPTS
 *   refusals in a row the drip is paused for this contact and the agent is
 *   told why.
 */
export const recordFailedSend = internalMutation({
  args: {
    enrollmentId: v.id("dripEnrollments"),
    kind: v.union(
      v.literal("busy"),
      v.literal("unreachable"),
      v.literal("not_set_up"),
      v.literal("refused")
    ),
  },
  handler: async (ctx, args): Promise<{ outcome: "skipped" | "retry" | "counted" | "paused" }> => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!enrollment || enrollment.status !== "active") return { outcome: "skipped" };

    if (args.kind === "not_set_up") {
      await alertSendingNotSetUp(ctx, enrollment.organizationId);
      return { outcome: "retry" };
    }
    if (args.kind !== "refused") return { outcome: "retry" };

    const failedSends = (enrollment.failedSends ?? 0) + 1;
    if (failedSends < MAX_DRIP_SEND_ATTEMPTS) {
      await ctx.db.patch(args.enrollmentId, { failedSends });
      return { outcome: "counted" };
    }

    // Paused with the count cleared, so resuming gives the step a fresh set of tries.
    await ctx.db.patch(args.enrollmentId, { status: "paused", failedSends: undefined });

    const contact = await ctx.db.get(enrollment.contactId);
    const campaign = await ctx.db.get(enrollment.campaignId);
    const who = contact?.primaryName ?? "a contact";
    const which = campaign ? `"${campaign.name}"` : "a drip campaign";
    await ctx.db.insert("alerts", {
      organizationId: enrollment.organizationId,
      contactId: enrollment.contactId,
      type: "system",
      message: `The drip email to ${who} could not be sent after ${MAX_DRIP_SEND_ATTEMPTS} tries because ${NOT_SENT_BECAUSE[args.kind]}, so ${which} has stopped for them. Check the email address on their contact page.`,
      isRead: false,
      createdAt: Date.now(),
    });
    return { outcome: "paused" };
  },
});

/**
 * A drip step was not sent because its template uses a {{field}} that cannot
 * be filled in. The enrollment is left as it is (it waits on this step), and
 * the agent is told once per template, not on every daily run or per contact.
 */
export const alertUnknownMergeFields = internalMutation({
  args: { templateId: v.id("emailTemplates"), unknown: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) return null;
    const message = `Drip messages that use the template "${template.name}" are waiting and have not been sent. ${unknownMergeFieldsMessage(args.unknown)}`;
    // Once per template: the same alert among this workspace's recent ones means the agent has been told.
    const recent = await ctx.db
      .query("alerts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", template.organizationId))
      .order("desc")
      .take(500);
    if (recent.some((alert) => alert.type === "system" && alert.message === message)) return null;
    await ctx.db.insert("alerts", {
      organizationId: template.organizationId,
      type: "system",
      message,
      isRead: false,
      createdAt: Date.now(),
    });
    return null;
  },
});

export const EMAIL_NOT_SET_UP_ALERT =`Drip emails are waiting because ${NOT_SENT_BECAUSE.not_set_up}. They have not gone out, and will be tried again each day.`;

/** One "sending is not set up" alert per organization per day, however many contacts are waiting. */
async function alertSendingNotSetUp(ctx: MutationCtx, organizationId: Id<"organizations">) {
  const since = Date.now() - DAY_MS;
  for await (const alert of ctx.db
    .query("alerts")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .order("desc")) {
    if (alert._creationTime < since) break;
    if (alert.type === "system" && alert.message === EMAIL_NOT_SET_UP_ALERT) return;
  }
  await ctx.db.insert("alerts", {
    organizationId,
    type: "system",
    message: EMAIL_NOT_SET_UP_ALERT,
    isRead: false,
    createdAt: Date.now(),
  });
}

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
