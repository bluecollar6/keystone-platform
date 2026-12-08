/**
 * The plain message from a refusal thrown on the server. Convex wraps a thrown
 * message as "[CONVEX M(…)] [Request ID: …] Server Error Uncaught Error: <message>
 * at handler (…)"; this returns just <message>. When there is nothing plain to
 * show (a production "Server Error"), the fallback is shown instead.
 */
export function serverMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const wrapped = message.match(/Uncaught Error:\s*([^\n]+)/);
  if (wrapped) return wrapped[1].replace(/\s+at handler[\s\S]*$/, "").trim() || fallback;
  if (!message.trim() || message.includes("[CONVEX") || /Server Error/.test(message)) return fallback;
  return message.trim();
}
