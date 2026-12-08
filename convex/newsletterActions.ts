"use node";

import { verifiedEmail } from "./lib/verifiedDomains";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { sendWithRetry } from "./lib/resendSend";
import { logger } from "./lib/logger";
import { mergeFields, substituteVariables } from "./templates";
import { unknownMergeFields } from "./lib/mergeFields";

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

    // Get recipients
     
    const recipients = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).newsletters.getRecipients,
      {
        organizationId: newsletter.organizationId,
        recipientFilter: newsletter.recipientFilter ?? "all",
        recipientTags: newsletter.recipientTags,
        recipientContactIds: newsletter.recipientContactIds,
      }
    );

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

    // Send via Resend in batches
    let sentCount = 0;
    const BATCH_SIZE = 50;

    try {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromEmail = verifiedEmail(org)
        ? `${org.name} <newsletter@${org.customDomain ?? org.subdomain + ".realplatform.com"}>`
        : `${org.name} <newsletter@realplatform.com>`;

      for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
        const batch = recipients.slice(i, i + BATCH_SIZE);

        const emails = batch.map(
          (contact: { _id: string; primaryEmail: string; primaryName: string; spouseName?: string }) => {
            // {{firstName}} and the other merge fields filled for this person, exactly as drips fill them.
            const fields = mergeFields(contact, agent, org);
            return {
            from: fromEmail,
            to: contact.primaryEmail,
            subject: substituteVariables(newsletter.subject, fields, "text"),
            // Every value escaped, so a name can never become a link or markup in the email.
            html: substituteVariables(newsletter.body, fields, "html"),
            // Comes back on the email service's events: only cross-checked against our own record.
            tags: [{ name: "contact", value: contact._id }],
            };
          }
        );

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
