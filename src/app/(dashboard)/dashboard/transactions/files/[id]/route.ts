import { auth } from "@clerk/nextjs/server";
import { OWN_ANSWER } from "@/lib/deal-words";
import { publicSiteUrl } from "@/lib/public-endpoint";

const said = (status: number, words: string) =>
  new Response(words, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", [OWN_ANSWER]: "1" } });

const NOT_FOUND = "This file was not found. It may have been deleted, or it belongs to another workspace.";
const NOT_NOW = "This file could not be opened right now. Try again in a minute.";
/** What the file's answer may carry on to the browser; nothing else of it does. */
const PASSED_ON = ["Content-Type", "Content-Disposition"];

/**
 * Opens a file uploaded to a deal. Only a signed-in member of its workspace gets it, each time it is opened: the
 * person's own token goes to Convex (http.ts, "/deal-file"), which checks it and sends the file. Nothing else of the
 * request goes there. The file's storage address, which would open for anyone, is never given to a browser.
 *
 * Under /dashboard/transactions, so src/proxy.ts asks for a sign-in first and hides it while Deals is switched off.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Also an address proxy.ts does not see: it passes over one that ends like a picture's.
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return said(404, NOT_FOUND);
  const { userId, getToken } = await auth();
  const token = userId ? await getToken({ template: "convex" }).catch(() => null) : null;
  if (!token) return said(401, "Sign in to open this file.");
  const site = publicSiteUrl();
  if (!site) return said(503, NOT_NOW);

  let answer: Response;
  try {
    answer = await fetch(`${site}/deal-file?id=${id}`, { headers: { Authorization: `Bearer ${token}`, "Accept-Encoding": "identity" }, cache: "no-store", redirect: "error" });
  } catch {
    return said(502, NOT_NOW);
  }
  if (answer.status === 404) return said(404, NOT_FOUND);
  if (answer.status === 429) return said(429, "You have opened a lot of files in the last minute. Wait a minute, then try again.");
  if (answer.status === 401) return said(401, "Sign in to open this file.");
  if (!answer.ok) return said(502, NOT_NOW);

  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", [OWN_ANSWER]: "1" });
  // The length is of what was sent. One packed on the way is unpacked by fetch, and a wrong length cuts the download off.
  const untouched = (answer.headers.get("Content-Encoding") ?? "identity") === "identity";
  for (const name of untouched ? [...PASSED_ON, "Content-Length"] : PASSED_ON) {
    const value = answer.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(answer.body, { headers });
}
