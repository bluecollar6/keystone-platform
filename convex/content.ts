import { query } from "./_generated/server";
import { getAuthenticatedOrg } from "./auth";
import { STAGE_SOCIAL_OCCASIONS } from "./lib/propertyStages";

const MAX_LISTED = 200;
const MAX_POSTS_COUNTED = 60;

/**
 * The Content page: every property with the marketing made for it so far, so
 * the agent can find a video, a set of posts or a flyer without remembering
 * which property and stage it lives under.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const rows = await ctx.db
      .query("properties")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(MAX_LISTED);
    return await Promise.all(
      rows
        .filter((property) => !property.archivedAt)
        .map(async (property) => {
          const cover = await ctx.db
            .query("propertyPhotos")
            .withIndex("by_propertyId_and_position", (q) => q.eq("propertyId", property._id))
            .first();
          const posts = await ctx.db
            .query("propertySocialPosts")
            .withIndex("by_propertyId_and_occasion_and_platform", (q) => q.eq("propertyId", property._id))
            .take(MAX_POSTS_COUNTED);
          const video = property.video;
          return {
            _id: property._id,
            address: property.address,
            city: property.city,
            stage: property.stage,
            photoCount: property.photoCount,
            coverUrl: cover ? await ctx.storage.getUrl(cover.storageId) : null,
            video: {
              // "none" until a video is started; "working" while it is being planned or made.
              state: !video ? ("none" as const) : video.state === "ready" ? ("ready" as const) : video.state === "stopped" ? ("stopped" as const) : video.state === "planned" ? ("planned" as const) : ("working" as const),
              filmUrl: video?.filmStorageId ? await ctx.storage.getUrl(video.filmStorageId) : null,
              reels: video?.reels?.length ?? 0,
            },
            posts: {
              written: posts.length,
              // Posts belong to a stage, so a property that has not reached Marketing has none to write yet.
              available: STAGE_SOCIAL_OCCASIONS[property.stage].length > 0,
            },
            flyer: { changedAt: property.flyer?.updatedAt ?? null },
          };
        }),
    );
  },
});
