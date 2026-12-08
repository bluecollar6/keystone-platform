"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { logger } from "./lib/logger";
import { reportCount } from "./lib/reportCounts";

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
         
        const summary = await ctx.runQuery(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).alertEngine.getWeeklyActivitySummary,
          {
            organizationId: org._id,
            since: oneWeekAgo,
          }
        );

        // Build digest message
        const parts: string[] = [];
        parts.push(`Weekly Digest for ${org.name}:`);
        if (summary.newContactsCount > 0) {
          parts.push(`- ${reportCount(summary.newContactsCount, summary.newContactsMore)} new contact(s)`);
        }
        if (summary.totalActivities > 0) {
          parts.push(`- ${summary.totalActivities} total activities`);
        }
        if (summary.communicationsSent > 0) {
          parts.push(`- ${reportCount(summary.communicationsSent, summary.messagesMore)} messages sent`);
        }
        if (summary.communicationsReceived > 0) {
          parts.push(`- ${reportCount(summary.communicationsReceived, summary.messagesMore)} messages received`);
        }

        // Activity breakdown
        for (const [type, count] of Object.entries(summary.activityBreakdown)) {
          parts.push(`  - ${type}: ${count}`);
        }

        if (summary.totalActivities === 0 && summary.newContactsCount === 0) {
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
