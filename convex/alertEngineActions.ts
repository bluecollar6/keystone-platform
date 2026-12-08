"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { logger } from "./lib/logger";
import { countInPages, reportCount } from "./lib/reportCounts";

/**
 * Weekly digest: summarize the week's activity per org and create alerts.
 * Runs every Friday via cron.
 */
export const sendWeeklyDigest = internalAction({
  args: {},
  handler: async (ctx) => {
     
    const orgs = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).alertEngine.getActiveOrganizations,
      {}
    );

    const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    for (const org of orgs) {
      try {
         
        // Each figure read a page at a time, up to 4,000 rows, so no read limit stops the digest.
        const organizationId = org._id;
        const since = oneWeekAgo;
        const activity = await countInPages((page) =>
          ctx.runQuery(internal.alertEngine.weeklyActivityPage, { organizationId, since, ...page })
        );
        const fresh = await countInPages((page) =>
          ctx.runQuery(internal.weeklyReport.newContactsPage, { organizationId, since, ...page })
        );
        const messages = await countInPages((page) =>
          ctx.runQuery(internal.weeklyReport.messagesPage, { organizationId, since, ...page })
        );
        const newContacts = fresh.counts.newContacts ?? 0;
        const totalActivities = Object.values(activity.counts).reduce((sum, count) => sum + count, 0);
        // Emails and texts that went out (newsletter copies included); not refused or failed sends, notes or calls.
        const sent = (messages.counts.emailsSent ?? 0) + (messages.counts.smsSent ?? 0);
        const received = messages.counts.received ?? 0;

        // Build digest message
        const parts: string[] = [];
        parts.push(`Weekly Digest for ${org.name}:`);
        if (newContacts > 0) {
          parts.push(`- ${reportCount(newContacts, fresh.more)} new contact(s)`);
        }
        if (totalActivities > 0) {
          parts.push(`- ${reportCount(totalActivities, activity.more)} total activities`);
        }
        if (sent > 0) {
          parts.push(`- ${reportCount(sent, messages.more)} messages sent`);
        }
        if (received > 0) {
          parts.push(`- ${reportCount(received, messages.more)} messages received`);
        }

        // Activity breakdown, by kind A to Z
        for (const [type, count] of Object.entries(activity.counts).sort(([a], [b]) => a.localeCompare(b))) {
          parts.push(`  - ${type}: ${count}`);
        }
        if (activity.more) {
          parts.push("  (kinds counted in the first 4,000 activities)");
        }

        if (totalActivities === 0 && newContacts === 0) {
          parts.push("- No activity this week. Time to follow up!");
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation((internal as any).alertEngine.createAlert, {
          organizationId: org._id,
          type: "system",
          message: parts.join("\n"),
        });

        // TODO: Send actual email digest via Resend when email templates are ready.
        // For now, the digest is stored as an alert in the dashboard.
      } catch (error) {
        logger.error(
          `Failed to generate weekly digest for org ${org._id}`,
          { error: String(error) }
        );
      }
    }
  },
});

/**
 * Process new listing alerts: check saved searches against new listings.
 */
export const processNewListingAlerts = internalAction({
  args: {},
  handler: async (ctx) => {
     
    const orgs = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).alertEngine.getActiveOrganizations,
      {}
    );

    for (const org of orgs) {
      try {
         
        const matches = await ctx.runQuery(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).alertEngine.getSavedSearchesWithNewMatches,
          { organizationId: org._id }
        );

        for (const { search, newMatches } of matches) {
          // Create alert for the agent
          const listingAddresses = newMatches
            .slice(0, 5)
            .map((l: { address: string }) => l.address)
            .join(", ");
          const extra =
            newMatches.length > 5
              ? ` and ${newMatches.length - 5} more`
              : "";

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await ctx.runMutation((internal as any).alertEngine.createAlert, {
            organizationId: org._id,
            contactId: search.contactId,
            type: "activity",
            message: `New listing alert for "${search.name}": ${newMatches.length} new match(es) - ${listingAddresses}${extra}`,
          });

          // Mark search as alerted
           
          await ctx.runMutation(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (internal as any).alertEngine.markSearchAlerted,
            { searchId: search._id }
          );
        }
      } catch (error) {
        logger.error(
          `Failed to process listing alerts for org ${org._id}`,
          { error: String(error) }
        );
      }
    }
  },
});
