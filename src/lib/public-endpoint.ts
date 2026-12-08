/**
 * The public forms and portal search call these HTTP routes on the Convex site (convex/http.ts, "Public forms
 * and portal search"), which apply the per-IP limits of CLAUDE.md rule 5 before anything else. The answer is
 * always { ok, message? , results? }; a message is plain words for the visitor.
 */
export type PublicAnswer<T = never> = { ok: true; results?: T } | { ok: false; message: string };

const TRY_AGAIN = "That did not go through. Please try again.";

/** The Convex site's address: set, or derived from the client's URL as the QR route does. */
export function publicSiteUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL?.replace(".convex.cloud", ".convex.site");
  return url ? url.replace(/\/+$/, "") : null;
}

export async function callPublic<T = never>(
  path: "/public/open-house" | "/public/contact" | "/public/search" | "/public/similar",
  body: Record<string, unknown>,
  token?: string | null,
): Promise<PublicAnswer<T>> {
  const site = publicSiteUrl();
  if (!site) return { ok: false, message: "This agent website is not configured yet." };
  try {
    const response = await fetch(`${site}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const answer = (await response.json()) as PublicAnswer<T>;
    if (answer && typeof answer.ok === "boolean") {
      return answer.ok ? answer : { ok: false, message: typeof answer.message === "string" && answer.message ? answer.message : TRY_AGAIN };
    }
  } catch {
    // Offline, or not an answer from the route: the general line below.
  }
  return { ok: false, message: TRY_AGAIN };
}
