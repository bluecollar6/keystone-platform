"use node";

import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
// Cast to any until `npx convex dev` regenerates types for this new module
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;
import { v } from "convex/values";
import { substituteVariables } from "./templates";
import { withRetry } from "./lib/withRetry";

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

/**
 * Process all due drip enrollments.
 * Called by the daily cron job.
 */
export const processDueEnrollments = internalAction({
  args: {},
  handler: async (ctx) => {
    const enrollments = await ctx.runQuery(
      internal.dripProcessor.getDueEnrollments,
      {}
    );

    let processed = 0;
    let skipped = 0;
    let errors = 0;

    for (const enrollment of enrollments) {
      try {
        const data = await ctx.runQuery(
          internal.dripProcessor.getEnrollmentData,
          { enrollmentId: enrollment._id }
        );

        if (!data) {
          skipped++;
          continue;
        }

        // Skip unsubscribed contacts
        if (data.contact.unsubscribed) {
          await ctx.runMutation(internal.dripProcessor.markUnsubscribed, {
            enrollmentId: enrollment._id,
          });
          skipped++;
          continue;
        }

        // Build variable substitution data
        const vars: Record<string, string> = {
          "{{firstName}}": data.contact.primaryName.split(" ")[0] ?? "",
          "{{lastName}}":
            data.contact.primaryName.split(" ").slice(1).join(" ") ?? "",
          "{{spouseName}}": data.contact.spouseName ?? "",
          "{{agentName}}": data.agent?.name ?? data.org.name,
          "{{agentPhone}}": data.agent?.phone ?? "",
          "{{agentEmail}}": data.agent?.email ?? "",
          "{{companyName}}": data.org.name,
        };

        const subject = substituteVariables(data.template.subject, vars);
        const body = substituteVariables(data.template.body, vars);

        if (data.step.channel === "email" && data.contact.primaryEmail) {
          // Send email via Resend
          const { Resend } = await import("resend");
          const apiKey = process.env.RESEND_API_KEY;
          if (apiKey) {
            const resend = new Resend(apiKey);
            let from = `${data.org.name} <${data.org.subdomain}@mail.realplatform.com>`;
            if (data.org.resendDomainVerified && data.org.customDomain) {
              from = `${data.org.name} <noreply@${data.org.customDomain}>`;
            }

            const result = await withRetry(() =>
              resend.emails.send({
                from,
                to: [data.contact.primaryEmail!],
                subject,
                html: body,
              })
            );

            const externalId =
              result.data && "id" in result.data
                ? result.data.id
                : undefined;

            // Log communication
            await ctx.runMutation(internal.communications.createRecord, {
              contactId: data.contact._id,
              channel: "email",
              direction: "outbound",
              subject,
              body,
              status: "sent",
              externalId,
            });
          }
        } else if (
          data.step.channel === "sms" &&
          data.contact.primaryPhone
        ) {
          // TODO: Send SMS via Twilio (Phase 2C)
          console.log(
            `SMS send placeholder for ${data.contact.primaryPhone}: ${subject}`
          );
        }

        // Advance enrollment
        await ctx.runMutation(internal.dripProcessor.advanceEnrollment, {
          enrollmentId: enrollment._id,
        });

        processed++;
      } catch (err) {
        console.error(
          `Error processing enrollment ${enrollment._id}:`,
          err
        );
        errors++;
      }
    }

    console.log(
      `Drip processor: ${processed} processed, ${skipped} skipped, ${errors} errors`
    );
  },
});
