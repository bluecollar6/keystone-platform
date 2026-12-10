"use node";

import { verifiedEmail } from "./lib/verifiedDomains";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { sendWithRetry } from "./lib/resendSend";
import { logger } from "./lib/logger";
import { mergeFields, substituteVariables } from "./templates";
import { unknownMergeFields } from "./lib/mergeFields";
import { marketingProblem } from "./lib/marketingReady";
import { MAX_EMAIL_BYTES, prepareMarketingEmail, tooLongForGmail } from "./lib/marketingEmail";
import { linkKeysFromEnv } from "./lib/unsubscribeToken";
import { PLATFORM_DOMAIN } from "./lib/platformDomain";

/**
 * Send a newsletter to all recipients via Resend.
 */
export const sendNewsletter = internalAction({
  args: {
    newsletterId: v.id("newsletters"),
  },
  handler: async (ctx, args) => {
    // Fetch the newsletter
    // We need to use a query through runQuery — but newsletters.get requires auth.
    // Use an internal query pattern instead.
    const newsletter = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).newsletters.getInternal,
      { id: args.newsletterId }
    );

    if (!newsletter) {
      logger.error(`Newsletter ${args.newsletterId} not found`);
      return;
    }
    // Only a newsletter marked as sending is sent: a stray second run, or one after it was closed, sends nothing.
    if (newsletter.status !== "sending") {
      logger.warn(`Newsletter ${args.newsletterId} is ${newsletter.status}, not sending, so it was not sent`);
      return;
    }

    // Refused when it was sent or scheduled; checked again in case it was scheduled before that check existed.
    const unknown = unknownMergeFields(newsletter.subject, newsletter.body);
    if (unknown.length > 0) {
      logger.error(`Newsletter ${args.newsletterId} was not sent: it uses ${unknown.join(", ")}, which cannot be filled in`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markFailed, { id: args.newsletterId });
      return;
    }

    // Get the org
     
    const org = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).newsletters.getOrgInternal,
      { organizationId: newsletter.organizationId }
    );

    if (!org) {
      logger.error(`Org not found for newsletter ${args.newsletterId}`);
      return;
    }
    // Never sent without its unsubscribe link, the email service and the workspace's mailing address: each is
    // checked before any batch, so a missing one is a plain reason, not a failed call to the email service.
    const problem = marketingProblem(org);
    const keys = await linkKeysFromEnv();
    if (problem || !keys) {
      if (problem === "email_not_set_up") logger.error(`Newsletter ${args.newsletterId} was not sent: the email service is not set up (RESEND_API_KEY)`);
      else if (problem !== "no_mailing_address") logger.error(`Newsletter ${args.newsletterId} was not sent: the unsubscribe link is not set up`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markFailed, {
        id: args.newsletterId,
        reason: problem ?? "link_not_set_up",
      });
      return;
    }

    // Get recipients
     
    let recipients;
    try {
      const list = await ctx.runQuery(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (internal as any).newsletters.getSendList,
        {
          organizationId: newsletter.organizationId,
          recipientFilter: newsletter.recipientFilter ?? "all",
          recipientTags: newsletter.recipientTags,
          recipientContactIds: newsletter.recipientContactIds,
        }
      );
      recipients = list.recipients;
      // Left out because their address reads stopped while their flag did not: recorded as stopped now. The
      // recipients are already filtered, so a failure here is logged and the newsletter still goes.
      if (list.stoppedButOn.length > 0) {
        try {
          await ctx.runMutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: list.stoppedButOn, send: "newsletter" });
        } catch (carryError) {
          logger.error(`Newsletter ${args.newsletterId}: recording stops found at send failed; sending to the filtered list`, {
            error: String(carryError),
          });
        }
      }
    } catch (error) {
      // Too many stop records to check every recipient's address in one go: nothing is sent, and the agent is told.
      if (error instanceof ConvexError && error.data === "too_many_stops") {
        logger.error(`Newsletter ${args.newsletterId} was not sent: too many address stop records to check in one go`);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation((internal as any).newsletters.markFailed, { id: args.newsletterId, reason: "too_many_stops" });
        return;
      }
      throw error;
    }

    if (recipients.length === 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markFailed, {
        id: args.newsletterId,
        reason: "no_recipients",
      });
      return;
    }
    // The agent merge fields come from the workspace owner, as for drips.
    const agent = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).newsletters.getAgentInternal,
      { organizationId: newsletter.organizationId }
    );

    // Each person's email: {{firstName}} and the other merge fields filled for them, exactly as drips fill them
    // (every value escaped, so a name can never become a link or markup), with the footer (mailing address,
    // unsubscribe link) and one-click headers for their address.
    type Recipient = { _id: string; primaryEmail: string; primaryName: string; spouseName?: string };
    const prepare = async (contact: Recipient) => {
      const fields = mergeFields(contact, agent, org);
      const ready = await prepareMarketingEmail({
        keys,
        org,
        contactId: contact._id,
        address: contact.primaryEmail,
        html: substituteVariables(newsletter.body, fields, "html"),
      });
      return { fields, ready };
    };

    // Too long for Gmail to show whole (it would cut off the footer and its unsubscribe link): checked for every
    // person before anything is sent, so nothing goes out.
    for (const contact of recipients as Recipient[]) {
      if (tooLongForGmail((await prepare(contact)).ready.html)) {
        logger.error(`Newsletter ${args.newsletterId} was not sent: longer than ${MAX_EMAIL_BYTES} bytes once prepared`);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation((internal as any).newsletters.markFailed, { id: args.newsletterId, reason: "too_long" });
        return;
      }
    }

    // Send via Resend in batches
    let sentCount = 0;
    const BATCH_SIZE = 50;

    try {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromEmail = verifiedEmail(org)
        ? `${org.name} <newsletter@${org.customDomain ?? org.subdomain + "." + PLATFORM_DOMAIN}>`
        : `${org.name} <newsletter@${PLATFORM_DOMAIN}>`;

      for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
        const batch = recipients.slice(i, i + BATCH_SIZE);

        const emails = await Promise.all(batch.map(
          async (contact: Recipient) => {
            const { fields, ready } = await prepare(contact);
            return {
            from: fromEmail,
            to: contact.primaryEmail,
            subject: substituteVariables(newsletter.subject, fields, "text"),
            html: ready.html,
            headers: ready.headers,
            // Comes back on the email service's events: only cross-checked against our own record.
            tags: [{ name: "contact", value: contact._id }],
            };
          }
        ));

        try {
          // Resend reports a refused batch in `result.error` instead of
          // throwing; only batches it took are counted as sent. One key per
          // newsletter and batch, so a retry after a dropped connection does
          // not send the batch twice.
          const idempotencyKey = `newsletter-${args.newsletterId}-batch-${i / BATCH_SIZE}`;
          const result = await sendWithRetry(idempotencyKey, (requestOptions) =>
            resend.batch.send(emails, requestOptions)
          );
          if (result.error) {
            logger.error(
              `Newsletter batch starting at ${i} was not sent`,
              { error: result.error.message }
            );
          } else {
            sentCount += batch.length;
            // Each id is the email at the same index in the batch (Resend's batch documentation). Only when
            // every email has its id: with one missing, everyone after it would get the next person's id, and a
            // later complaint or bounce would land on the wrong person. Then no records for this batch.
            const ids = result.data?.data ?? [];
            const paired = ids.length === batch.length && ids.every((entry) => Boolean(entry?.id));
            if (!paired) {
              logger.error(
                `Newsletter batch starting at ${i} was sent but returned ${ids.length} ids for ${batch.length} emails, so no per-recipient records were kept for it`,
              );
            }
            const sends = paired
              ? batch.map((contact: { _id: string; primaryEmail: string }, index: number) => ({
                  contactId: contact._id,
                  toEmail: contact.primaryEmail,
                  externalId: ids[index].id,
                  // The subject this person got, merge fields filled, for their history.
                  subject: emails[index].subject,
                }))
              : [];
            try {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              await ctx.runMutation((internal as any).newsletters.recordSends, {
                newsletterId: args.newsletterId,
                accepted: batch.length,
                sends,
              });
            } catch (error) {
              logger.error(
                `Newsletter batch starting at ${i} was sent but its records could not be saved`,
                { error: String(error) }
              );
            }
          }
        } catch (error) {
          logger.error(
            `Failed to send newsletter batch starting at ${i}`,
            { error: String(error) }
          );
        }
      }

      // Nothing went out: the newsletter failed, it was not sent.
      if (sentCount === 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation((internal as any).newsletters.markFailed, {
          id: args.newsletterId,
        });
        return;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markSent, {
        id: args.newsletterId,
        sentCount,
        // Who it was actually sent to now, which can differ from the count taken when it was scheduled.
        recipientCount: recipients.length,
      });
    } catch (error) {
      logger.error(`Failed to send newsletter ${args.newsletterId}`, { error: String(error) });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markFailed, {
        id: args.newsletterId,
      });
    }
  },
});

/**
 * Process scheduled newsletters that are due to send.
 */
export const processScheduledNewsletters = internalAction({
  args: {},
  handler: async (ctx) => {
    // First close any send that stopped (or, from before Send now started one, never began).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await ctx.runMutation((internal as any).newsletters.closeStalledSends, {});

    const due = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).newsletters.getDueNewsletters,
      {}
    );

    for (const newsletter of due) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markSending, {
        id: newsletter._id,
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runAction((internal as any).newsletterActions.sendNewsletter, {
        newsletterId: newsletter._id,
      });
    }
  },
});
