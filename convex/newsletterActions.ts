"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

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
      console.error(`Newsletter ${args.newsletterId} not found`);
      return;
    }

    // Get the org
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const org = await ctx.runQuery(
      (internal as any).newsletters.getOrgInternal,
      { organizationId: newsletter.organizationId }
    );

    if (!org) {
      console.error(`Org not found for newsletter ${args.newsletterId}`);
      return;
    }

    // Get recipients
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recipients = await ctx.runQuery(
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
      });
      return;
    }

    // Send via Resend in batches
    let sentCount = 0;
    const BATCH_SIZE = 50;

    try {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromEmail = org.resendDomainVerified
        ? `${org.name} <newsletter@${org.customDomain ?? org.subdomain + ".realplatform.com"}>`
        : `${org.name} <newsletter@realplatform.com>`;

      for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
        const batch = recipients.slice(i, i + BATCH_SIZE);

        const emails = batch.map(
          (contact: { primaryEmail: string; primaryName: string }) => ({
            from: fromEmail,
            to: contact.primaryEmail,
            subject: newsletter.subject,
            html: newsletter.body,
          })
        );

        try {
          await resend.batch.send(emails);
          sentCount += batch.length;
        } catch (error) {
          console.error(
            `Failed to send newsletter batch starting at ${i}:`,
            error
          );
        }
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ctx.runMutation((internal as any).newsletters.markSent, {
        id: args.newsletterId,
        sentCount,
      });
    } catch (error) {
      console.error(`Failed to send newsletter ${args.newsletterId}:`, error);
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const due = await ctx.runQuery(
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
