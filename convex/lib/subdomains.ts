/**
 * Subdomain validation + reserved list.
 *
 * Tenant subdomains live alongside platform subdomains under
 * `*.{PLATFORM_DOMAIN}` (lib/platformDomain.ts). The platform reserves a handful of names for
 * routing (see `src/proxy.ts`) and operational use (mail, status,
 * docs). A tenant claiming any of these would silently lose their
 * site — the middleware would route the hostname elsewhere before
 * tenant resolution runs.
 *
 * Keep this list in sync with the reserved subdomain checks in
 * `src/proxy.ts`.
 */
export const RESERVED_SUBDOMAINS: ReadonlySet<string> = new Set([
  // Platform routing (see proxy.ts)
  "www",
  "app",
  "admin",
  "api",
  // Operational / common reservations
  "mail",
  "email",
  "blog",
  "docs",
  "help",
  "support",
  "status",
  "cdn",
  "assets",
  "static",
  "auth",
  "login",
  "signup",
  "dashboard",
  "portal",
]);

const SUBDOMAIN_REGEX = /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/;

export type SubdomainResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Validate and normalize a user-supplied subdomain. Lowercases,
 * strips invalid characters, then enforces:
 *   - 2-32 characters
 *   - alphanumeric + hyphens only
 *   - starts and ends with an alphanumeric
 *   - not in the reserved list
 */
export function validateSubdomain(input: string): SubdomainResult {
  const sanitized = input.toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (sanitized.length < 2 || sanitized.length > 32) {
    return {
      ok: false,
      error: "Subdomain must be 2–32 characters.",
    };
  }
  if (!SUBDOMAIN_REGEX.test(sanitized)) {
    return {
      ok: false,
      error:
        "Subdomain must be lowercase letters, numbers, or hyphens, and must start and end with a letter or number.",
    };
  }
  if (RESERVED_SUBDOMAINS.has(sanitized)) {
    return {
      ok: false,
      error: "That subdomain is reserved. Please choose another.",
    };
  }
  return { ok: true, value: sanitized };
}

/**
 * Coerce an arbitrary input into something safe to use as a default
 * subdomain seed (used by `pickFreeSubdomain`). Always returns a
 * non-reserved candidate; falls back to a timestamp if input is
 * unsalvageable.
 */
export function coerceSubdomainSeed(input: string): string {
  let base = input
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  if (base.length < 2 || RESERVED_SUBDOMAINS.has(base)) {
    base = `org-${Date.now()}`;
  }
  return base;
}
