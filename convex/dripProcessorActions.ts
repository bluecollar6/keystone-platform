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
import { marketingProblem } from "./lib/marketingReady";
import { MAX_EMAIL_BYTES, prepareMarketingEmail, tooLongForGmail } from "./lib/marketingEmail";
import { linkKeysFromEnv } from "./lib/unsubscribeToken";
import { PLATFORM_DOMAIN } from "./lib/platformDomain";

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
        // The step's template is not this workspace's (or is gone): never sent; it waits, and the agent is told.
        if ("refused" in data) {
          logger.warn(`Drip step for enrollment ${enrollment._id} was not sent: its template is not in the enrollment's workspace`);
          await ctx.runMutation(internal.dripProcessor.alertStepTemplateMissing, {
            organizationId: data.organizationId,
            campaignName: data.campaignName,
          });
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

        // A backstop to the flag: an email step to a main address that reads stopped is never sent. The contact
        // is recorded as stopped (the flag and the address's record disagreed); the enrollment ends as it does
        // for any stopped contact only if the contact reads unsubscribed after that, and otherwise waits on this step.
        if (data.step.channel === "email" && data.mainStopped) {
          logger.warn(`Drip email for contact ${data.contact._id} not sent: its address reads stopped but the contact was not marked unsubscribed`);
          const unsubscribed: string[] = await ctx.runMutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: [data.contact._id], send: "drip" });
          if (unsubscribed.includes(data.contact._id)) {
            await ctx.runMutation(internal.dripProcessor.markUnsubscribed, { enrollmentId: enrollment._id });
          }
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
          // Never sent without its unsubscribe link, the email service and the workspace's mailing address: the
          // step waits as it is, never advanced without an email handed to the service. A missing address is
          // the agent's to fill in, and a missing email service stops every follow-up, so each is one alert a
          // day; a missing link is set up on the server, so it goes to the server log and the readiness check.
          const problem = marketingProblem(data.org);
          const keys = await linkKeysFromEnv();
          if (problem || !keys) {
            if (problem === "no_mailing_address") {
              await ctx.runMutation(internal.dripProcessor.alertMailingAddressMissing, { organizationId: data.org._id });
            } else if (problem === "email_not_set_up") {
              await ctx.runMutation(internal.dripProcessor.alertDripEmailNotSetUp, { organizationId: data.org._id });
              logger.error(`Drip email for enrollment ${enrollment._id} waits: the email service is not set up (RESEND_API_KEY)`);
            } else {
              logger.error(`Drip email for enrollment ${enrollment._id} waits: the unsubscribe link is not set up`);
            }
            skipped++;
            continue;
          }
          // The footer (mailing address, unsubscribe link) and one-click headers. The history keeps the body
          // without the footer, so the agent's own timeline holds no live unsubscribe link.
          const ready = await prepareMarketingEmail({
            keys,
            org: data.org,
            contactId: data.contact._id,
            address: recipientEmail,
            html: body,
          });
          // Too long for Gmail to show whole (it would cut off the footer and its unsubscribe link): the step
          // waits as it is, and the agent is told once a day.
          if (tooLongForGmail(ready.html)) {
            await ctx.runMutation(internal.dripProcessor.alertDripTooLong, { templateId: data.template._id });
            logger.warn(`Drip email for enrollment ${enrollment._id} waits: longer than ${MAX_EMAIL_BYTES} bytes once prepared`);
            skipped++;
            continue;
          }
          // Send email via Resend
          const { Resend } = await import("resend");
          // Checked above (marketingProblem); read again so this path can never send, or advance, without it.
          const apiKey = process.env.RESEND_API_KEY;
          if (!apiKey) {
            skipped++;
            continue;
          }
          const resend = new Resend(apiKey);
          let from = `${data.org.name} <${data.org.subdomain}@mail.${PLATFORM_DOMAIN}>`;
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
                html: ready.html,
                headers: ready.headers,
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
