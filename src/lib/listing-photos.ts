/**
 * Photos from a listing page the agent copied and pasted.
 *
 * When someone selects a whole web page and copies it, the clipboard holds the
 * page's text and also its HTML, which names every picture that was showing.
 * So one paste can bring the photos as well as the facts, with nothing to
 * install. The pictures are fetched by the agent's own browser.
 */

export const MAX_PASTED_PHOTOS = 40;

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
    if (/logo|icon|sprite|avatar|badge|pixel|maps\.g|staticmap/i.test(best)) continue;
    if (seen.has(best)) continue;
    seen.add(best);
    urls.push(best);
    if (urls.length === MAX_PASTED_PHOTOS) break;
  }
  return urls;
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
