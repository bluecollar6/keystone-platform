import type { Doc } from "../_generated/dataModel";

/**
 * Why a property's photos cannot all be replaced: its promo video, said truthfully for the state it is in.
 * Null when there is no video. The screen shows this in place of the button; the server refuses with it.
 */
export function videoBlocksReplace(video: Doc<"properties">["video"]): string | null {
  if (!video) return null;
  switch (video.state) {
    case "ready":
      return "This property's promo video was made from these photos, so they cannot all be replaced at once.";
    case "sending":
    case "making":
      return "A promo video is being made from these photos, so they cannot all be replaced.";
    case "planning":
    case "planned":
      return "A promo video has been planned from these photos, so they cannot all be replaced at once.";
    default:
      return "A promo video was started from these photos, so they cannot all be replaced at once.";
  }
}
