import { ConvexError } from "convex/values";

/**
 * A refusal thrown on the server, as the browser receives it. A plain Error's words arrive only from a development
 * backend; a ConvexError's arrive in `data` from both, and its message no longer says "Uncaught Error:".
 */
export const REFUSAL_SHAPES = [
  {
    shape: "a plain Error from a development backend",
    error: (words: string) => new Error(`[CONVEX M(x)] [Request ID: 1] Server Error\nUncaught Error: ${words}\n    at handler (../convex/x.ts:1:1)`),
    shown: "words",
  },
  {
    shape: "a ConvexError from a development backend",
    error: (words: string) =>
      Object.assign(new ConvexError(words), {
        message: `[CONVEX M(x)] [Request ID: 1] Server Error\nUncaught ConvexError: ${words}\n    at handler (../convex/x.ts:1:1)`,
      }),
    shown: "words",
  },
  {
    shape: "a ConvexError from a live backend",
    error: (words: string) => Object.assign(new ConvexError(words), { message: "[CONVEX M(x)] [Request ID: 1] Server Error" }),
    shown: "words",
  },
  {
    shape: "a plain Error from a live backend",
    error: (_words: string) => new Error("[CONVEX M(x)] [Request ID: 1] Server Error"),
    shown: "fallback",
  },
] as const;

export const ROLE_WORDS = "You can look at this workspace but not change it. Ask its owner or an admin for edit access.";
