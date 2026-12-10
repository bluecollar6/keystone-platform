import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { addressStopped } from "./lib/emailOptOut";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { NOT_SENT_BECAUSE } from "./lib/resendSend";
import { unknownMergeFieldsMessage } from "./lib/mergeFields";
import { NO_MAILING_ADDRESS_MESSAGE } from "./lib/marketingReady";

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

    // Everything an email is made from must be the enrollment's own workspace's: a second guard behind the checks
    // made when a campaign is saved, so no workspace's words ever go out under another's name.
    const campaign = await ctx.db.get(enrollment.campaignId);
    if (!campaign || campaign.organizationId !== enrollment.organizationId) return null;

    const contact = await ctx.db.get(enrollment.contactId);
    if (!contact || contact.organizationId !== enrollment.organizationId) return null;

    const org = await ctx.db.get(enrollment.organizationId);
    if (!org) return null;

    const step = campaign.steps[enrollment.currentStep];
    if (!step) return null;

    const template = await ctx.db.get(step.templateId);
    if (!template || template.organizationId !== enrollment.organizationId) {
      return { refused: "template_not_here" as const, organizationId: enrollment.organizationId, campaignName: campaign.name };
    }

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
      // A backstop to the flag: whether the contact's main address reads stopped (one indexed read).
      mainStopped: await addressStopped(ctx, org._id, contact.primaryEmail),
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

export const MAILING_ADDRESS_ALERT = `Follow-up emails are waiting and have not been sent. ${NO_MAILING_ADDRESS_MESSAGE}`;

/** Follow-up emails wait for the workspace's mailing address: the agent is told once a day. */
export const alertMailingAddressMissing = internalMutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await alertOnceADay(ctx, args.organizationId, MAILING_ADDRESS_ALERT);
    return null;
  },
});

/**
 * A system alert for the agent, unless the same one was raised in this workspace in the last day: the agent is
 * told once a day, not on every run or for every contact.
 */
export async function alertOnceADay(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  message: string,
  contactId?: Id<"contacts">,
): Promise<void> {
  const since = Date.now() - DAY_MS;
  for await (const alert of ctx.db
    .query("alerts")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .order("desc")) {
    if (alert._creationTime < since) break;
    if (alert.type === "system" && alert.message === message) return;
  }
  await ctx.db.insert("alerts", { organizationId, contactId, type: "system", message, isRead: false, createdAt: Date.now() });
}

/** The alert when a campaign step's template is not in the workspace (deleted, or never this workspace's). */
export function stepTemplateMissingAlert(campaignName: string): string {
  return `Emails in the campaign "${campaignName}" are waiting and have not been sent: one of its steps uses a template that is not in this workspace (it may have been deleted). Choose another template for that step.`;
}

/** A step's template is not the workspace's: nothing is sent, and the agent is told once a day per campaign. */
export const alertStepTemplateMissing = internalMutation({
  args: { organizationId: v.id("organizations"), campaignName: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await alertOnceADay(ctx, args.organizationId, stepTemplateMissingAlert(args.campaignName));
    return null;
  },
});

export const DRIP_EMAIL_SERVICE_ALERT = "Follow-up emails are waiting and have not been sent: the email service is not set up on the server.";

/** Follow-up emails wait for the email service to be set up on the server: the agent is told once a day. */
export const alertDripEmailNotSetUp = internalMutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await alertOnceADay(ctx, args.organizationId, DRIP_EMAIL_SERVICE_ALERT);
    return null;
  },
});

/** The alert when a follow-up email is too long for Gmail to show whole. */
export function dripTooLongAlert(templateName: string): string {
  return `Follow-up emails that use the template "${templateName}" are waiting and have not been sent: the email is too long for Gmail to show whole, so its unsubscribe link could be cut off. Shorten the template.`;
}

/** A follow-up email step was too long to send: it waits, and the agent is told once a day per template. */
export const alertDripTooLong = internalMutation({
  args: { templateId: v.id("emailTemplates") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) return null;
    await alertOnceADay(ctx, template.organizationId, dripTooLongAlert(template.name));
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
