"use node";

import { verifiedEmail } from "./lib/verifiedDomains";

import { internalAction } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
// Cast to any until `npx convex dev` regenerates types for this new module
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;
import { mergeFields, substituteVariables } from "./templates";
import { sendFailureKind, sendWithRetry } from "./lib/resendSend";
import { logger } from "./lib/logger";
import { bounceFor } from "./lib/emailBounce";
import { unknownMergeFields } from "./lib/mergeFields";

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
    let failed = 0;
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

        // An email step to an address that hard-bounced waits, unchanged, until the address is changed or
        // cleared. The agent is told once per contact and address, not on every daily run.
        if (data.step.channel === "email" && bounceFor(data.contact, data.contact.primaryEmail)) {
          await ctx.runMutation(internal.emailBounces.alertDripWaiting, {
            contactId: data.contact._id,
            address: data.contact.primaryEmail,
          });
          skipped++;
          continue;
        }

        // A {{field}} nothing can fill: not sent, the enrollment waits on this step as it is, and the
        // agent is told once per template.
        const unknown = unknownMergeFields(data.template.subject, data.template.body);
        if (unknown.length > 0) {
          await ctx.runMutation(internal.dripProcessor.alertUnknownMergeFields, {
            templateId: data.template._id,
            unknown,
          });
          logger.warn(`Drip step for enrollment ${enrollment._id} was not sent: its template uses ${unknown.join(", ")}`);
          skipped++;
          continue;
        }

        // Build variable substitution data: the subject as text, an email body as HTML (every value escaped).
        const vars = mergeFields(data.contact, data.agent, data.org);

        const subject = substituteVariables(data.template.subject, vars, "text");
        const body = substituteVariables(data.template.body, vars, data.step.channel === "email" ? "html" : "text");

        if (data.step.channel === "email" && data.contact.primaryEmail) {
          const recipientEmail = data.contact.primaryEmail;
          // Send email via Resend
          const { Resend } = await import("resend");
          const apiKey = process.env.RESEND_API_KEY;
          if (apiKey) {
            const resend = new Resend(apiKey);
            let from = `${data.org.name} <${data.org.subdomain}@mail.realplatform.com>`;
            if (verifiedEmail(data.org) && data.org.customDomain) {
              from = `${data.org.name} <noreply@${data.org.customDomain}>`;
            }

            // One key per enrollment, step and counted try: a retry after a
            // dropped connection (now or on the next run) is not a second email.
            const idempotencyKey = `drip-${enrollment._id}-step-${data.enrollment.currentStep}-try-${data.enrollment.failedSends ?? 0}`;
            const result = await sendWithRetry(idempotencyKey, (requestOptions) =>
              resend.emails.send(
                {
                  from,
                  to: [recipientEmail],
                  subject,
                  html: body,
                },
                requestOptions
              )
            );

            const externalId =
              result.data && "id" in result.data
                ? result.data.id
                : undefined;

            // Log communication. Resend reports a refused email in
            // `result.error` instead of throwing, so it is recorded as failed.
            await ctx.runMutation(internal.communications.createRecord, {
              contactId: data.contact._id,
              channel: "email",
              direction: "outbound",
              subject,
              body,
              status: result.error ? "failed" : "sent",
              externalId,
              toEmail: recipientEmail,
            });

            // Not sent: stay on this step so the next run tries it again.
            // recordFailedSend decides what the failure means for this
            // contact (only a refusal counts toward pausing their drip).
            if (result.error) {
              const { outcome } = await ctx.runMutation(
                internal.dripProcessor.recordFailedSend,
                { enrollmentId: enrollment._id, kind: sendFailureKind(result.error) }
              );
              logger.error(
                `Drip email for enrollment ${enrollment._id} was not sent (${outcome})`,
                { error: result.error.message }
              );
              failed++;
              continue;
            }
          }
        } else if (
          data.step.channel === "sms" &&
          data.contact.primaryPhone
        ) {
          // TODO: Send SMS via Twilio (Phase 2C)
          logger.info(
            `SMS send placeholder for ${data.contact.primaryPhone}: ${subject}`
          );
        }

        // Advance enrollment
        await ctx.runMutation(internal.dripProcessor.advanceEnrollment, {
          enrollmentId: enrollment._id,
        });

        processed++;
      } catch (err) {
        logger.error(
          `Error processing enrollment ${enrollment._id}`,
          { err: String(err) }
        );
        errors++;
      }
    }

    logger.info(
      `Drip processor: ${processed} processed, ${skipped} skipped, ${failed} not sent, ${errors} errors`
    );
  },
});
