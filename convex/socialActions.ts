"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * Process due scheduled social posts.
 * Called by cron every minute. Publishes posts whose scheduledAt has passed.
 */
export const processScheduledPosts = internalAction({
  args: {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: async (ctx): Promise<any> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const duePosts: any[] = await ctx.runQuery(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (internal as any).social.getDueScheduledPosts,
      {}
    );

    let published = 0;
    let failed = 0;

    for (const post of duePosts) {
      try {
        // Mark as publishing
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).social.updatePostStatus,
          {
            id: post._id,
            status: "publishing",
          }
        );

        // TODO: Replace with real API calls when tokens are configured
        // For now, simulate publishing to each platform
        const platformResults: Record<string, unknown> = {};

        for (const platform of post.platforms) {
          // Mock successful publish
          platformResults[platform] = {
            success: true,
            postId: `mock_${platform}_${Date.now()}`,
            url: `https://${platform}.com/mock-post/${Date.now()}`,
          };
        }

        // Mark as published
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).social.updatePostStatus,
          {
            id: post._id,
            status: "published",
            publishedAt: Date.now(),
            platformResults,
          }
        );

        published++;
      } catch (error) {
        // Mark as failed
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).social.updatePostStatus,
          {
            id: post._id,
            status: "failed",
            errorMessage:
              error instanceof Error ? error.message : "Unknown error",
          }
        );
        failed++;
      }
    }

    return { published, failed, total: duePosts.length };
  },
});
