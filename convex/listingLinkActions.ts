import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { logger } from "./lib/logger";
import { worker } from "./lib/videoWorker";
import { type PageFacts, factsFromPage, looksBlocked, photosFromPage, readableListingLink } from "./lib/listingPage";

/**
 * A pasted listing link, read for the agent: the facts the page states and the
 * addresses of this home's photos. Free; no assistant is involved.
 *
 * Only for the agent's own listing. The agent ticks a box saying so, and this
 * refuses without it. Colin took "importing from a listing site by link" off
 * the do-not-build list on 2026-12-07 for that case only (see
 * docs/product/build-and-dont-build.md). Nothing here runs on a schedule or
 * walks a search page: one link, pasted by one person, one page.
 *
 * The photos themselves are not fetched here. The agent's browser copies them
 * from the addresses this returns, the same way it does for a saved page.
 */

/** A real browser's name. Listing sites answer anything else with a wall or a stripped page. */
const BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
const MAX_PAGE_CHARS = 12 * 1024 * 1024;

const facts = v.object({
  address: v.optional(v.string()), city: v.optional(v.string()), state: v.optional(v.string()), zip: v.optional(v.string()),
  propertyType: v.optional(v.string()), listPrice: v.optional(v.string()), beds: v.optional(v.string()),
  baths: v.optional(v.string()), sqft: v.optional(v.string()), yearBuilt: v.optional(v.string()),
  description: v.optional(v.string()),
});

type Result =
  | { ok: true; facts: PageFacts | null; photoUrls: string[]; wholeGallery: boolean }
  | { ok: false; message: string };

/** The page straight from the site. Null when the site refuses, times out or answers with a wall. */
async function fetchDirect(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
      headers: {
        "User-Agent": BROWSER,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    // A redirect may only end on a listing site; anything else is not read.
    if (!response.ok || !readableListingLink(response.url || url)) return null;
    const html = await response.text();
    return html.length > MAX_PAGE_CHARS || looksBlocked(html) ? null : html;
  } catch {
    return null;
  }
}

/** What a page gave, or null when it held neither photos nor facts (a wall that did not look like one). */
function gather(html: string | null): Extract<Result, { ok: true }> | null {
  if (!html) return null;
  const photos = photosFromPage(html);
  const found = factsFromPage(html);
  if (photos.urls.length === 0 && !found) return null;
  return { ok: true, facts: found, photoUrls: photos.urls, wholeGallery: photos.whole };
}

export const read = action({
  args: {
    url: v.string(),
    // The agent's tick: "this is my own listing and I have the right to use its photos".
    ownListing: v.boolean(),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), facts: v.union(facts, v.null()), photoUrls: v.array(v.string()), wholeGallery: v.boolean() }),
    v.object({ ok: v.literal(false), message: v.string() }),
  ),
  handler: async (ctx, args): Promise<Result> => {
    if (!args.ownListing) {
      return { ok: false, message: "Tick the box to confirm this is your own listing first." };
    }
    const link = readableListingLink(args.url);
    if (!link) {
      return { ok: false, message: "That link cannot be opened for you. Copy the listing page and paste it in instead." };
    }
    // Signed in, in a workspace that may still be changed, and within the hourly import limit.
    const allowed = await ctx.runMutation(internal.propertyAssistant.startListingImport, {});
    if (!allowed.ok) return allowed;

    // Straight from the site first. Listing sites often refuse a data centre, so the second try goes
    // through the video maker, which asks from an ordinary connection.
    const direct = gather(await fetchDirect(link.url));
    if (direct) {
      logger.info("A listing link was read", { site: link.site, way: "direct", photos: direct.photoUrls.length });
      return direct;
    }
    const relayed = await worker<{ html?: unknown }>("/api/listing/page", { method: "POST", json: { url: link.url }, timeoutMs: 45_000 });
    const viaMaker = relayed.ok && typeof relayed.data.html === "string" ? gather(relayed.data.html) : null;
    if (viaMaker) {
      logger.info("A listing link was read", { site: link.site, way: "video maker", photos: viaMaker.photoUrls.length });
      return viaMaker;
    }

    logger.warn("A listing link could not be read", { site: link.site, relay: relayed.ok ? "empty" : relayed.status });
    // Only an answer saying the site turned the page down (a 400) is the site's doing. Anything else from
    // the second way (not set up, switched off, timed out, failing, or turning us away) is ours.
    if (!relayed.ok && relayed.status !== 400) {
      return {
        ok: false,
        message: "Reading listing links is not available right now. Use the steps below instead: they bring in the same details and photos.",
      };
    }
    return {
      ok: false,
      message: `${link.site} would not let its page be opened just now. Use the steps below instead: they bring in the same details and photos.`,
    };
  },
});
