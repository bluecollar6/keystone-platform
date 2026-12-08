/**
 * What the proxy does with a request on an agent's site (a platform subdomain
 * or a custom domain). Pure, so it can be tested without the proxy.
 *
 * The unsubscribe pages are the one exception to the development switch: a
 * link in an email already sent must always work. Only these exact shapes
 * pass, and they are served as they are (outside the portal and its layout):
 *   /unsubscribe/<token>         the unsubscribe page
 *   /unsubscribe/again/<token>   the "email me again" confirmation page
 */
const PART = "[A-Za-z0-9_-]{1,64}";
// The token shapes themselves (convex/lib/unsubscribeToken): four dot-separated parts, or six for "again".
const UNSUBSCRIBE_PATH = new RegExp(`^/unsubscribe/(?:${PART}(?:\\.${PART}){3}|again/${PART}(?:\\.${PART}){5})$`);

export function isUnsubscribePath(pathname: string): boolean {
  return UNSUBSCRIBE_PATH.test(pathname);
}

export function agentSiteRoute(pathname: string, developmentFeaturesEnabled: boolean): "unsubscribe" | "not_found" | "rewrite" | "next" {
  if (isUnsubscribePath(pathname)) return "unsubscribe";
  if (!developmentFeaturesEnabled && !pathname.startsWith("/api/")) return "not_found";
  if (!pathname.startsWith("/portal") && !pathname.startsWith("/api") && !pathname.startsWith("/qr/")) return "rewrite";
  return "next";
}
