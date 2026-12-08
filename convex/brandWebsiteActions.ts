"use node";

import { lookup } from "node:dns/promises";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { pinnedFetch } from "./lib/pinnedFetch";
import { withRetry } from "./lib/withRetry";
import {
  BRAND_IMAGE_MAX_BYTES,
  BRAND_IMAGE_TYPES,
  BRAND_MAX_REDIRECTS,
  BRAND_PAGE_MAX_BYTES,
  BRAND_SHEET_MAX_BYTES,
  BRAND_TIMEOUT_MS,
  type LogoCandidate,
  bigEnoughForLogo,
  brandColors,
  imageInfo,
  isPrivateAddress,
  readPage,
  unsafeReason,
  websiteAddress,
} from "./lib/brandWebsite";

/**
 * "Bring in your brand from your website": the agent types their own website's
 * address, and this reads that one page for a logo, brand colours, and the
 * phone, email and brokerage it plainly states. Free; no assistant is involved.
 *
 * Nothing is saved here. The answer goes back to the agent's screen, which
 * offers only what Personalize is missing; the agent says yes or no there, and
 * a yes saves through the same paths as typing or uploading by hand.
 *
 * The page is someone else's server and its contents are untrusted. Only
 * public https addresses are fetched (every redirect hop is checked again, at
 * most three), each request has a time limit and a size cap, and nothing taken
 * from the page is rendered as markup or treated as an instruction.
 */

/** A real browser's name: many small-business site hosts answer anything else with a wall. */
const BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
/** The whole reading stops trying new requests after this. */
const OVERALL_MS = 45_000;

/** A refusal that trying again will not change. `status` makes withRetry give up at once. */
class Refused extends Error {
  status = 400;
}

const STATUS_WORDS: Record<number, string> = {
  401: "Your website did not let us read the page. Check the address, or add your details by hand.",
  403: "Your website did not let us read the page. Check the address, or add your details by hand.",
  404: "Your website answered that this page does not exist. Check the address.",
  410: "Your website answered that this page does not exist. Check the address.",
};

/**
 * The checked address to connect to. Throws Refused when the host is a
 * private, local or unknown name. The request then connects to exactly this
 * address (see pinnedFetch), so the name cannot be switched to a private
 * address between the check and the request.
 */
async function checkHost(url: URL): Promise<{ address: string; family: number }> {
  const problem = unsafeReason(url);
  if (problem) throw new Refused(problem);
  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(url.hostname, { all: true });
  } catch {
    throw new Refused(`No website was found at ${url.hostname}. Check the spelling.`);
  }
  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new Refused("That address leads to a private network, so it was not read.");
  }
  return addresses[0];
}

async function readCapped(response: Response, max: number, tooBig: string): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) throw new Refused(tooBig);
  const reader = response.body?.getReader();
  if (!reader) {
    const whole = new Uint8Array(await response.arrayBuffer());
    if (whole.byteLength > max) throw new Refused(tooBig);
    return whole;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new Refused(tooBig);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/**
 * One file from the web, following at most three redirects by hand so that
 * each new address is checked before it is fetched. Transient trouble (no
 * answer, busy, a server error) is tried again; refusals are not.
 */
async function fetchSafely(
  start: string,
  options: { max: number; accept: string; tooBig: string; deadline: number; attempts: number },
): Promise<{ url: string; contentType: string; bytes: Uint8Array }> {
  return await withRetry(
    async () => {
      let url = start;
      for (let hop = 0; hop <= BRAND_MAX_REDIRECTS; hop++) {
        if (Date.now() > options.deadline) throw new Refused("Your website took too long to answer. Try again in a minute.");
        const parsed = new URL(url);
        const pinned = await checkHost(parsed);
        // Never follows redirects itself: each one comes back here to be checked first.
        const response = await pinnedFetch(
          url,
          { timeoutMs: BRAND_TIMEOUT_MS, headers: { "User-Agent": BROWSER, Accept: options.accept, "Accept-Language": "en-US,en;q=0.9" } },
          pinned,
        );
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("location");
          await response.body?.cancel().catch(() => undefined);
          if (!location) throw new Refused("Your website sent us on without saying where, so it was not read.");
          let next: URL;
          try {
            next = new URL(location, url);
          } catch {
            throw new Refused("Your website sent us on to an address that does not work.");
          }
          if (unsafeReason(next)) throw new Refused("Your website sent us on to an address that cannot be read safely, so it was not followed.");
          url = next.toString();
          continue;
        }
        if (response.status === 429 || response.status >= 500) {
          // Busy or broken for now: worth another try. No status on purpose, so withRetry tries again.
          await response.body?.cancel().catch(() => undefined);
          throw new Error(`The site is busy (${response.status === 429 ? "too many requests" : "server trouble"})`);
        }
        if (!response.ok) {
          await response.body?.cancel().catch(() => undefined);
          throw new Refused(STATUS_WORDS[response.status] ?? "Your website did not answer with a page. Check the address.");
        }
        const bytes = await readCapped(response, options.max, options.tooBig);
        return { url, contentType: (response.headers.get("content-type") ?? "").toLowerCase(), bytes };
      }
      throw new Refused(`Your website sent us on more than ${BRAND_MAX_REDIRECTS} times, so it was not read. Type the address your browser ends up on.`);
    },
    { maxAttempts: options.attempts },
  );
}

const logoResult = v.object({
  data: v.bytes(),
  contentType: v.string(),
  from: v.union(v.literal("page"), v.literal("icon"), v.literal("share")),
});

const found = v.object({
  ok: v.literal(true),
  /** The site's name, to say where things came from. */
  site: v.string(),
  details: v.object({
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    brokerageName: v.optional(v.string()),
    website: v.optional(v.string()),
  }),
  /** Main colour, then a second one when the site has a clearly different one. */
  colors: v.array(v.string()),
  /**
   * Why the page itself was not read to the end ("large": too big, "slow": out
   * of time), or null when it was. When cut, anything missing may be there after all.
   */
  pageCut: v.union(v.literal("large"), v.literal("slow"), v.null()),
  /**
   * Not found only because time ran out after the page was read in full: the
   * logo (its pictures) and/or the colours (the stylesheets). Details missing
   * from a fully read page really are not there.
   */
  unchecked: v.array(v.union(v.literal("logo"), v.literal("colours"))),
  logo: v.union(logoResult, v.null()),
});

type Result = typeof found.type | { ok: false; message: string };

/** The first candidate that is really a picture, of a type a browser can turn into a PNG, and not a tiny icon. */
async function findLogo(candidates: LogoCandidate[], deadline: number): Promise<typeof logoResult.type | null> {
  for (const candidate of candidates.slice(0, 4)) {
    if (Date.now() > deadline) return null;
    try {
      const file = await fetchSafely(candidate.url, {
        max: BRAND_IMAGE_MAX_BYTES,
        accept: BRAND_IMAGE_TYPES.join(","),
        tooBig: "That picture is larger than 5 MB.",
        deadline,
        attempts: 2,
      });
      const info = imageInfo(file.bytes);
      if (!info || !bigEnoughForLogo(info)) continue;
      const data = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
      return { data, contentType: info.type, from: candidate.from };
    } catch {
      // This one could not be fetched; try the next.
    }
  }
  return null;
}

async function readSheets(urls: string[], deadline: number): Promise<string[]> {
  if (Date.now() > deadline) return [];
  const sheets = await Promise.all(
    urls.map(async (url) => {
      try {
        const file = await fetchSafely(url, { max: BRAND_SHEET_MAX_BYTES, accept: "text/css,*/*;q=0.1", tooBig: "too big", deadline, attempts: 2 });
        if (file.contentType && !/css|text\/plain/.test(file.contentType)) return "";
        return new TextDecoder().decode(file.bytes);
      } catch {
        return "";
      }
    }),
  );
  return sheets.filter(Boolean);
}

export const read = action({
  args: { address: v.string() },
  returns: v.union(found, v.object({ ok: v.literal(false), message: v.string() })),
  handler: async (ctx, args): Promise<Result> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const address = websiteAddress(args.address);
    if (address.problem !== undefined) return { ok: false, message: address.problem };

    // Counts against the workspace, and checks the caller belongs to one.
    const allowed = await ctx.runMutation(internal.brandWebsite.startRead, {});
    if (!allowed.ok) return allowed;

    const deadline = Date.now() + OVERALL_MS;
    let page: Awaited<ReturnType<typeof fetchSafely>>;
    try {
      page = await fetchSafely(address.url, {
        max: BRAND_PAGE_MAX_BYTES,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        tooBig: "That page is larger than 2 MB, so it was not read. Try your home page's address.",
        deadline,
        attempts: 3,
      });
    } catch (error) {
      if (error instanceof Refused) return { ok: false, message: error.message };
      return { ok: false, message: "Your website did not answer. Check the address, then try again in a minute." };
    }
    if (page.contentType && !/html|xml|text\/plain/.test(page.contentType)) {
      return { ok: false, message: "That address is not a web page. Type your website's home page address." };
    }

    const brand = readPage(new TextDecoder().decode(page.bytes), page.url, deadline);
    const late = <T,>(work: Promise<T>) => work.then((value) => ({ value, late: Date.now() > deadline }));
    const [logo, sheets] = await Promise.all([late(findLogo(brand.logos, deadline)), late(readSheets(brand.stylesheets, deadline))]);
    const colors = brandColors([...brand.styles, ...sheets.value], brand.themeColor, deadline);
    const unchecked: ("logo" | "colours")[] = [];
    if (!logo.value && logo.late && brand.logos.length) unchecked.push("logo");
    if (!colors.length && (sheets.late || Date.now() > deadline)) unchecked.push("colours");
    return {
      ok: true,
      site: new URL(page.url).hostname.replace(/^www\./, ""),
      details: brand.details,
      colors,
      pageCut: brand.cut,
      unchecked: brand.cut ? [] : unchecked,
      logo: logo.value,
    };
  },
});
