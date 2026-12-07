/**
 * Reading a listing page: this home's photos and the facts the page states.
 *
 * Plain text in, plain values out, so the same reading serves a page the agent
 * saved from their browser (read in the browser) and a page fetched from a
 * pasted link (read in an action). It follows the old video maker's reader
 * (its src/listing.js): Zillow's own gallery list first, because it is scoped
 * to this home, uncropped and in order; looser layers only when there is none.
 */

/** The most photos one listing brings in. A big gallery should arrive whole and be cut down on purpose. */
export const MAX_LISTING_PHOTOS = 60;

/** Sites whose listing links may be opened for the agent. Anything else is never fetched. */
const LISTING_SITES: [RegExp, string][] = [
  [/(^|\.)zillow\.com$/i, "Zillow"],
  [/(^|\.)redfin\.com$/i, "Redfin"],
  [/(^|\.)realtor\.com$/i, "Realtor.com"],
];

/** The link, tidied, if it is an https link to a listing site we read. Null for anything else. */
export function readableListingLink(text: string): { url: string; site: string } | null {
  let url: URL;
  try { url = new URL(text.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const site = LISTING_SITES.find(([host]) => host.test(url.hostname))?.[1];
  if (!site) return null;
  url.hash = "";
  return { url: url.toString(), site };
}

/** True when a site answered with a "prove you are human" wall instead of the listing. */
export function looksBlocked(html: string): boolean {
  return /px-captcha|perimeterx|Press\s*&(?:amp;)?\s*Hold|unusual traffic|Are you a human|captcha-delivery|cf-browser-verification/i
    .test(html.slice(0, 4000));
}

/**
 * What is furniture rather than the property: branding, agent headshots, map
 * tiles, trackers. Hosts and paths are matched separately, so a brokerage at
 * logohomes.com does not lose every photo to a word in its own name.
 */
const JUNK_HOSTS = [
  /doubleclick|googletagmanager|google-analytics|googlesyndication/i,
  /^(?:connect\.|www\.)?facebook\.com$/i,
  /maps\.google|maps\.googleapis\.com/i,
];
const JUNK_PATHS = [
  /logo/i, /icon/i, /sprite/i, /avatar/i, /headshot/i, /badge/i, /banner/i,
  /placeholder/i, /blank/i, /spacer/i, /pixel/i, /watermark/i, /favicon/i,
  /\/profile\//i, /\/agents?\//i, /\/static\//i, /\/assets\/(?:img|images)\/ui/i,
  /staticmap|streetview/i, /\/collector\/|\/xhr\//i,
  // A page saved "complete" points its pictures at a folder on the agent's disk.
  /_files\//i,
  /\.(?:gif|svg|ico|bmp)$/i,
];

export function isJunk(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return true; }
  if (JUNK_HOSTS.some((p) => p.test(u.hostname))) return true;
  return JUNK_PATHS.some((p) => p.test(u.pathname));
}

/** The same photo at two sizes counts once. */
export function dedupeKey(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname
      .replace(/-(?:cc_ft|uncropped_scaled_within|p)_[0-9_]+(\.\w+)$/i, "$1")
      .replace(/[-_]\d{2,4}x\d{2,4}(\.\w+)$/i, "$1")
      .replace(/[-_](?:small|medium|large|thumb|thumbnail|\d{2,4}w)(\.\w+)$/i, "$1");
    return `${u.hostname}${path}`;
  } catch {
    return url;
  }
}

function absolutise(raw: unknown, baseUrl?: string): string | null {
  const text = String(raw ?? "").trim().replace(/\\\//g, "/").replace(/&amp;/g, "&");
  if (!text || text.startsWith("data:")) return null;
  try {
    const url = new URL(text, baseUrl || undefined);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

type Json = unknown;
const isRecord = (node: Json): node is Record<string, Json> => typeof node === "object" && node !== null && !Array.isArray(node);

/** The data Zillow ships with every listing page. Null on any other page. */
function zillowData(html: string): Json {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/** Walk the data, opening the JSON Zillow nests inside strings. */
function walk(node: Json, visit: (record: Record<string, Json>) => boolean | void, depth = 0): boolean {
  if (depth > 14 || node === null || node === undefined) return false;
  if (typeof node === "string") {
    const text = node.trim();
    if (text.length > 200 && (text[0] === "{" || text[0] === "[")) {
      try { return walk(JSON.parse(text), visit, depth + 1); } catch { return false; }
    }
    return false;
  }
  if (Array.isArray(node)) return node.some((item) => walk(item, visit, depth + 1));
  if (!isRecord(node)) return false;
  if (visit(node) === true) return true;
  return Object.values(node).some((value) => walk(value, visit, depth + 1));
}

/**
 * This home's gallery from Zillow's data: scoped to the listing (the page also
 * carries every nearby home's photos), uncropped, in gallery order. The longest
 * list wins, which keeps a neighbour's three-photo teaser from being taken for it.
 */
function zillowGallery(data: Json): string[] {
  const hits: Record<string, Json[]> = {};
  walk(data, (record) => {
    for (const key of ["originalPhotos", "responsivePhotos"]) {
      const value = record[key];
      if (Array.isArray(value) && value.length > (hits[key]?.length ?? 0)) hits[key] = value;
    }
  });
  const gallery = hits.originalPhotos ?? hits.responsivePhotos ?? [];
  return gallery.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const sources = isRecord(entry.mixedSources) ? entry.mixedSources.jpeg : null;
    let best: string | null = null;
    let bestWidth = -1;
    for (const source of Array.isArray(sources) ? sources : []) {
      if (isRecord(source) && typeof source.url === "string" && (Number(source.width) || 0) > bestWidth) {
        best = source.url;
        bestWidth = Number(source.width) || 0;
      }
    }
    best ??= typeof entry.url === "string" ? entry.url : null;
    return best ? [best] : [];
  });
}

/** Photos named in a page's schema.org data, which is where Redfin, Realtor.com and brokerage sites put them. */
function jsonLdImages(html: string): string[] {
  const out: string[] = [];
  const take = (node: Json, depth = 0) => {
    if (depth > 12 || node === null || node === undefined) return;
    if (Array.isArray(node)) return node.forEach((item) => take(item, depth + 1));
    if (!isRecord(node)) return;
    for (const [key, value] of Object.entries(node)) {
      if (/^(image|photo|contentUrl|thumbnailUrl)$/i.test(key)) {
        for (const v of Array.isArray(value) ? value : [value]) {
          if (typeof v === "string") out.push(v);
          else if (isRecord(v) && typeof v.url === "string") out.push(v.url);
          else if (isRecord(v) && typeof v.contentUrl === "string") out.push(v.contentUrl);
        }
      }
      take(value, depth + 1);
    }
  };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { take(JSON.parse(m[1].trim())); } catch { /* a malformed block is normal; the other layers cover it */ }
  }
  return out;
}

function imgTagUrls(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const srcset = /(?:data-)?srcset=["']([^"']+)["']/i.exec(m[0])?.[1];
    let best = /(?:data-src|data-original|src)=["']([^"']+)["']/i.exec(m[0])?.[1] ?? "";
    let bestWidth = 0;
    for (const part of (srcset ?? "").split(",")) {
      const [url, size] = part.trim().split(/\s+/);
      const width = Number(/^(\d+)w$/.exec(size ?? "")?.[1] ?? 0);
      if (url && width >= bestWidth) { best = url; bestWidth = width; }
    }
    if (best) out.push(best);
  }
  return out;
}

/** The page's own address, which a saved file carries inside it. */
export function savedPageUrl(html: string): string | undefined {
  const tag = /<link[^>]+rel=["']canonical["'][^>]*>/i.exec(html)?.[0] ?? /<meta[^>]+property=["']og:url["'][^>]*>/i.exec(html)?.[0];
  const found = /(?:href|content)=["'](https?:\/\/[^"']+)["']/i.exec(tag ?? "")?.[1];
  return found?.replace(/&amp;/g, "&");
}

/**
 * The photos of the home on a saved listing page. `whole` is true when the page
 * gave its own gallery list, so these are every photo of this home and nothing else.
 */
export function photosFromPage(html: string): { urls: string[]; whole: boolean } {
  const base = savedPageUrl(html);
  const gallery = zillowGallery(zillowData(html));
  // A gallery list is used alone: the looser layers after it only add the nearby-homes strips.
  const candidates = gallery.length
    ? gallery
    : [
        ...Array.from(html.matchAll(/photos\.zillowstatic\.com\\?\/fp\\?\/([0-9a-f]{16,})-[a-z0-9_]+\.(?:jpg|jpeg|webp|png)/gi))
          .map((m) => `https://photos.zillowstatic.com/fp/${m[1].toLowerCase()}-cc_ft_1536.jpg`),
        ...jsonLdImages(html),
        ...Array.from(html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/gi))
          .map((m) => /content=["']([^"']+)["']/i.exec(m[0])?.[1]),
        ...imgTagUrls(html),
      ];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const raw of candidates) {
    const url = absolutise(raw, base);
    if (!url || isJunk(url)) continue;
    const key = dedupeKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push(url);
    if (urls.length === MAX_LISTING_PHOTOS) break;
  }
  return { urls, whole: gallery.length > 0 };
}

/** The facts a saved listing page states outright, as the add-property form holds them. Zillow only; null elsewhere. */
export type PageFacts = Partial<Record<
  "address" | "city" | "state" | "zip" | "propertyType" | "listPrice" | "beds" | "baths" | "sqft" | "yearBuilt" | "description",
  string
>>;

export function factsFromPage(html: string): PageFacts | null {
  let property: Record<string, Json> | null = null;
  walk(zillowData(html), (record) => {
    if (record.zpid && [record.price, record.livingArea, record.bedrooms].some((v) => v !== null && v !== undefined)) {
      property = record;
      return true;
    }
  });
  if (!property) return null;
  const p: Record<string, Json> = property;
  const where = isRecord(p.address) ? p.address : {};
  const reso = isRecord(p.resoFacts) ? p.resoFacts : {};
  const text = (value: Json) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  const number = (value: Json) => (Number.isFinite(Number(value)) && Number(value) > 0 ? String(Number(value)) : undefined);
  const type = text(p.homeType)?.replace(/_/g, " ").toLowerCase();
  const facts: PageFacts = {
    address: text(p.streetAddress) ?? text(where.streetAddress),
    city: text(p.city) ?? text(where.city),
    state: text(p.state) ?? text(where.state),
    zip: text(p.zipcode) ?? text(where.zipcode),
    propertyType: type ? type[0].toUpperCase() + type.slice(1) : undefined,
    listPrice: number(p.price),
    beds: number(p.bedrooms),
    baths: number(p.bathrooms),
    sqft: number(p.livingArea ?? p.livingAreaValue),
    yearBuilt: number(p.yearBuilt ?? reso.yearBuilt),
    description: text(p.description)?.slice(0, 10_000),
  };
  for (const key of Object.keys(facts) as (keyof PageFacts)[]) if (facts[key] === undefined) delete facts[key];
  return facts;
}
