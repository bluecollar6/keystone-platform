import { ConvexError } from "convex/values";

/**
 * The plain message from a refusal thrown on the server, to show the agent.
 *
 * A ConvexError carries its words in `data` (the text itself, or `{ message }`), and they arrive in production too.
 * Any other thrown message arrives only in development, wrapped as "[CONVEX M(…)] [Request ID: …] Server Error Uncaught
 * Error: <message> at handler (…)"; this returns just <message>. When there is nothing plain to show (a production
 * "Server Error", or data that is not words), the fallback is shown instead.
 */
export function serverMessage(error: unknown, fallback: string): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    const said = typeof data === "object" && data !== null && "message" in data ? data.message : data;
    if (typeof said === "string" && said.trim()) return said.trim();
  }
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const wrapped = message.match(/Uncaught Error:\s*([^\n]+)/);
  if (wrapped) return wrapped[1].replace(/\s+at handler[\s\S]*$/, "").trim() || fallback;
  if (!message.trim() || message.includes("[CONVEX") || /Server Error/.test(message)) return fallback;
  return message.trim();
}

/**
 * The same, for a screen whose other failures (a copy the browser refuses, a file not made) have their own sentence:
 * only words the server sent are passed on, and anything else gives the fallback.
 */
export function serverRefusal(error: unknown, fallback: string): string {
  const fromServer = error instanceof ConvexError || (error instanceof Error && /Uncaught Error:/.test(error.message));
  return fromServer ? serverMessage(error, fallback) : fallback;
}
