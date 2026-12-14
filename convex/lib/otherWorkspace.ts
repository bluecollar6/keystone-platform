import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";

/**
 * A page can stay open while another workspace is opened in another tab, and what is made from it would then land
 * there. Something that exists is safe: it is only ever changed by its own workspace. Something new has nothing to
 * compare, so its form says which workspace it was opened in. No Convex server imports, so the browser uses it too.
 */
export const OTHER_WORKSPACE = "Another workspace is open now, so this was not saved. What you wrote is still here.";

/**
 * Refuses when the form was opened in another workspace than the one signed in to now. It only ever refuses: what is
 * saved goes to the signed-in workspace, never to the one given. Call it before the role is checked, or someone who
 * may only look in the other workspace is told that instead.
 */
export function refuseOtherWorkspace(signedIn: Id<"organizations">, openedIn: Id<"organizations">): void {
  if (signedIn !== openedIn) throw new ConvexError({ code: "other_workspace", message: OTHER_WORKSPACE });
}

/** Whether a save was refused for that. */
export function isOtherWorkspace(cause: unknown): boolean {
  const data: unknown = cause instanceof ConvexError ? cause.data : null;
  return typeof data === "object" && data !== null && "code" in data && data.code === "other_workspace";
}
