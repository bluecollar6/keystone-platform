"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * Process email sync for all active accounts.
 * Called by cron every 15 minutes.
 *
 * TODO: Replace mock sync with real Gmail/Outlook API calls
 * when OAuth tokens are configured.
 */
export const processEmailSync = internalAction({
  args: {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: async (ctx): Promise<any> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const accounts: any[] = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).emailSync.getActiveAccounts,
      {}
    );

    let synced = 0;
    let errors = 0;

    for (const account of accounts) {
      try {
        if (process.env.ENABLE_DEMO_TOOLS !== "true") throw new Error("Email synchronization is not configured");
        // TODO: Implement real sync based on account.provider
        // For Gmail: use gmail.ts fetchNewEmails()
        // For Outlook: use microsoft-graph.ts fetchNewEmails()

        // For now, just update the sync timestamp
         
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).emailSync.updateSyncState,
          {
            id: account._id,
            lastSyncAt: Date.now(),
            lastSyncCursor: account.lastSyncCursor,
          }
        );

        synced++;
      } catch {
        errors++;
      }
    }

    return { synced, errors, total: accounts.length };
  },
});
