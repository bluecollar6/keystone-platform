/**
 * Photos from a listing page the agent brought in themselves.
 *
 * Two ways in, and they are not equal:
 *
 * - A SAVED page (the file the browser writes on Save Page) holds the page's
 *   own data, and on Zillow that data lists this home's whole gallery, full
 *   size and in order. This is how the old video maker read a listing
 *   (its src/listing.js); the reading is the same here, but the page comes
 *   from the agent's browser, never from a request of ours.
 * - A COPIED page (select all, copy, paste) holds only the pictures that were
 *   showing on screen: a handful of the home, plus the nearby-homes strips.
 *   The gallery list is not copied, so this can never be the whole set.
 *
 * Either way the pictures are fetched by the agent's own browser.
 */

import { MAX_LISTING_PHOTOS, dedupeKey, isJunk } from "../../convex/lib/listingPage";

export { factsFromPage as factsFromSavedPage, photosFromPage as photosFromSavedPage } from "../../convex/lib/listingPage";
export const MAX_PASTED_PHOTOS = MAX_LISTING_PHOTOS;

/** The address of each picture in pasted HTML that could be a listing photo, largest version first found. */
export function photoUrlsFromHtml(html: string): string[] {
  if (!html || typeof DOMParser === "undefined") return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const img of Array.from(doc.querySelectorAll("img"))) {
    let best = img.getAttribute("src") ?? "";
    let bestWidth = 0;
    const sets = [img.getAttribute("srcset"), ...Array.from(img.closest("picture")?.querySelectorAll("source") ?? []).map((s) => s.getAttribute("srcset"))];
    for (const set of sets) {
      for (const part of (set ?? "").split(",")) {
        const [url, size] = part.trim().split(/\s+/);
        const width = /^(\d+)w$/.exec(size ?? "");
        if (url && width && Number(width[1]) > bestWidth) {
          best = url;
          bestWidth = Number(width[1]);
        }
      }
    }
    // Leave out icons, logos, maps and tracking pixels.
    const stated = Number(img.getAttribute("width") ?? 0);
    if (stated > 0 && stated < 200 && bestWidth < 500) continue;
    if (!/^https:\/\//i.test(best) || /\.(svg|gif)(\?|$)/i.test(best)) continue;
    if (/logo|icon|sprite|avatar|badge|pixel|maps\.g|staticmap/i.test(best) || isJunk(best)) continue;
    const key = dedupeKey(best);
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push(best);
    if (urls.length === MAX_PASTED_PHOTOS) break;
  }
  return urls;
}

/** The words on a saved page, for the assistant to read when the page's facts are not laid out as data. */
export function textFromSavedPage(html: string, maxChars: number): string {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const node of Array.from(doc.querySelectorAll("script, style, noscript, svg, template"))) node.remove();
  return (doc.body?.textContent ?? "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, maxChars);
}

/** True for the file a browser writes on Save Page (Chrome, Edge, Firefox: .html; Safari: .webarchive). */
export function isSavedPage(file: File): boolean {
  return file.type === "text/html" || /\.(html?|webarchive)$/i.test(file.name);
}

/** Fetch the pictures in the agent's browser. Ones a site will not hand over are counted, not fatal. */
export async function fetchPhotos(urls: string[], maxBytes: number): Promise<{ photos: File[]; skipped: number }> {
  const results = await Promise.all(
    urls.map(async (url, index) => {
      try {
        const response = await fetch(url, { mode: "cors", credentials: "omit" });
        if (!response.ok) return null;
        const blob = await response.blob();
        if (!blob.type.startsWith("image/") || blob.size < 15_000 || blob.size > maxBytes) return null;
        const extension = blob.type.split("/")[1]?.replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "jpg";
        return new File([blob], `listing-photo-${index + 1}.${extension}`, { type: blob.type });
      } catch {
        return null;
      }
    }),
  );
  const photos = results.filter((file): file is File => file !== null);
  return { photos, skipped: urls.length - photos.length };
}
