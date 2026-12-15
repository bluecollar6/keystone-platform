/**
 * Cloudflare for SaaS integration — Custom hostname management.
 *
 * Requires env vars: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID
 *
 * Every request follows rule 3: busy (429), down (5xx, or an answer that is not the service's) or unreachable is tried
 * up to three times, waiting half a second, then a second (with a little spread); each request gets ten seconds, and
 * one that takes longer is called off and counts as unreachable, so hung requests end well inside an action's time; a
 * request refused (any other 4xx,
 * or an answer saying it failed) is not tried again. The key is only ever in the request's header, never in an error.
 */

const CF_BASE = "https://api.cloudflare.com/client/v4";

function getConfig() {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const zoneId = process.env.CLOUDFLARE_ZONE_ID;
  if (!apiToken) throw new Error("CLOUDFLARE_API_TOKEN is not set");
  if (!zoneId) throw new Error("CLOUDFLARE_ZONE_ID is not set");
  return { apiToken, zoneId };
}

function headers(apiToken: string): HeadersInit {
  return {
    Authorization: `Bearer ${apiToken}`,
    "Content-Type": "application/json",
  };
}

export interface CloudflareHostnameResult {
  id: string;
  hostname: string;
  status: string;
  ssl: { status: string };
  verificationErrors?: string[];
  ownershipVerification?: {
    type: string;
    name: string;
    value: string;
  };
}

/** A failed request: `again` when trying once more might work. Carries only the service's words, never the key. */
class CloudflareFailure extends Error {
  constructor(
    message: string,
    readonly again: boolean,
    readonly status: number | null,
  ) {
    super(message);
  }
}

const TRIES = 3;
const FIRST_WAIT_MS = 500;
/** How long one request may take before it is called off. */
const REQUEST_LIMIT_MS = 10_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const waitBefore = (attempt: number) => {
  const delay = FIRST_WAIT_MS * 2 ** (attempt - 1);
  return wait(delay + Math.random() * delay * 0.1);
};

/** One request, once: its result, or a CloudflareFailure saying whether to try again. */
async function requestOnce<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  const { apiToken, zoneId } = getConfig();
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), REQUEST_LIMIT_MS);
  let res: Response;
  try {
    res = await fetch(`${CF_BASE}/zones/${zoneId}${path}`, {
      method,
      headers: headers(apiToken),
      signal: limit.signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    clearTimeout(timer);
    // Unreachable, or past its time and called off: both worth another try.
    throw new CloudflareFailure("Cloudflare could not be reached", true, null);
  }
  const busy = res.status === 429 || res.status >= 500;
  let data: { success?: boolean; errors?: { message: string }[]; result?: T } | null = null;
  try {
    // The answer's body is read within the same ten seconds.
    data = await res.json();
  } catch {
    // Not the service's answer (a gateway's page, say): down, unless it was a refusal.
  }
  clearTimeout(timer);
  if (res.ok && data?.success) return data.result as T;
  const said = data?.errors?.map((e) => e.message).join(", ");
  const why = said ? `: ${said}` : "";
  if (busy || (!data && res.ok)) throw new CloudflareFailure(`Cloudflare is busy or down (${res.status})${why}`, true, res.status);
  throw new CloudflareFailure(`Cloudflare refused it (${res.status})${said ? why : ": Unknown Cloudflare error"}`, false, res.status);
}

/**
 * A request with rule 3's tries. `before`, from the second try on, may answer instead (creating looks whether the
 * address was made after all). Ends with "<doing>: <why>".
 */
async function request<T>(
  doing: string,
  once: () => Promise<T>,
  options: { before?: () => Promise<T | null>; gone?: (failure: CloudflareFailure) => T | null } = {},
): Promise<T> {
  let last: CloudflareFailure | null = null;
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    if (attempt > 1) {
      await waitBefore(attempt - 1);
      const found = options.before ? await options.before().catch(() => null) : null;
      if (found !== null) return found;
    }
    try {
      return await once();
    } catch (error) {
      if (!(error instanceof CloudflareFailure)) throw error;
      const instead = options.gone?.(error) ?? null;
      if (instead !== null) return instead;
      last = error;
      if (!error.again) break;
    }
  }
  throw new Error(`${doing}: ${last?.message ?? "Unknown Cloudflare error"}`);
}

/**
 * Create a custom hostname via Cloudflare for SaaS.
 * The agent must CNAME their domain to the fallback origin. A try that went wrong may still have made it, so before
 * trying again it looks for this very address and takes it (never another).
 */
export async function createCustomHostname(hostname: string): Promise<CloudflareHostnameResult> {
  const wanted = hostname.toLowerCase();
  return request(
    "Failed to create custom hostname",
    () =>
      requestOnce<CloudflareHostnameResult>("POST", "/custom_hostnames", {
        hostname,
        ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } },
      }),
    {
      before: async () => {
        const found = await requestOnce<CloudflareHostnameResult[]>("GET", `/custom_hostnames?hostname=${encodeURIComponent(hostname)}`);
        return (Array.isArray(found) ? found : []).find((one) => one.hostname.toLowerCase() === wanted) ?? null;
      },
    },
  );
}

/**
 * Check the status of a custom hostname (DNS verification + SSL).
 */
export async function checkHostnameStatus(hostnameId: string): Promise<CloudflareHostnameResult> {
  return request("Failed to check hostname status", () =>
    requestOnce<CloudflareHostnameResult>("GET", `/custom_hostnames/${encodeURIComponent(hostnameId)}`),
  );
}

/**
 * Delete a custom hostname from Cloudflare. One already gone (404) is done: an earlier try may have removed it.
 */
export async function deleteCustomHostname(hostnameId: string): Promise<void> {
  await request(
    "Failed to delete custom hostname",
    () => requestOnce<unknown>("DELETE", `/custom_hostnames/${encodeURIComponent(hostnameId)}`).then(() => true as const),
    { gone: (failure) => (failure.status === 404 ? (true as const) : null) },
  );
}
