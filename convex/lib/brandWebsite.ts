/**
 * Bringing an agent's brand in from their own website: the safety rules for
 * the address, and reading one fetched page for a logo, colours and the
 * contact details it plainly states.
 *
 * Everything here is pure, so it can be tested without the network. The page
 * is untrusted text: nothing in it is ever rendered or obeyed, and every value
 * taken from it is cleaned and length-capped before it is offered.
 */

import { type FlyerDetails, cleanFlyerDetails } from "./flyerCopy";
import { isHex, luminance } from "./look";

export const BRAND_PAGE_MAX_BYTES = 2 * 1024 * 1024;
export const BRAND_SHEET_MAX_BYTES = 1024 * 1024;
export const BRAND_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const BRAND_MAX_REDIRECTS = 3;
export const BRAND_TIMEOUT_MS = 15_000;
export const BRAND_READS_PER_HOUR = 10;
/** A logo smaller than this on its longer side is a favicon, not something to print. */
export const BRAND_MIN_LOGO_EDGE = 64;
/** The picture types a browser can turn into the PNG a logo is stored as. */
export const BRAND_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
export type BrandImageType = (typeof BRAND_IMAGE_TYPES)[number];

// ─── The address ────────────────────────────────────────────────────

/** Names that only mean something inside one network. */
const PRIVATE_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home", ".corp", ".intranet", ".home.arpa", ".localdomain"];

/**
 * Why an address may not be fetched, in words for the agent, or null when it
 * may. Every hop of a redirect is checked with this too.
 */
export function unsafeReason(url: URL): string | null {
  if (url.protocol !== "https:") return "Only secure website addresses (starting https://) can be read.";
  if (url.username || url.password) return "Leave out any name or password in the address.";
  if (url.port) return "Leave out the number after the colon in the address.";
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return "Type your website's name (like janesmith.com), not a number address.";
  if (host === "localhost" || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return "That address only works inside one office or computer. Type your public website's address.";
  }
  // A real website ends in letters: .com, .realty, or an international name.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(host)) {
    return "That does not look like a website address. Type it like janesmith.com.";
  }
  return null;
}

/** The agent's typed address as a secure web address, or what is wrong with it. */
export function websiteAddress(typed: string): { url: string; problem?: never } | { problem: string; url?: never } {
  const text = typed.trim();
  if (!text) return { problem: "Type your website's address, for example janesmith.com." };
  if (text.length > 300 || /\s/.test(text)) return { problem: "That does not look like a website address. Type it like janesmith.com." };
  let candidate = text;
  // Most agents type a bare name; an old http:// address is tried securely.
  if (/^http:\/\//i.test(candidate)) candidate = `https://${candidate.slice(7)}`;
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate) && !/^https:\/\//i.test(candidate)) {
    return { problem: "Only secure website addresses (starting https://) can be read." };
  } else if (!/^https:\/\//i.test(candidate)) candidate = `https://${candidate}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { problem: "That does not look like a website address. Type it like janesmith.com." };
  }
  const problem = unsafeReason(url);
  if (problem) return { problem };
  url.hash = "";
  return { url: url.toString() };
}

/** True for an internet address that belongs to a private network, this machine, or nobody. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return isPrivateAddress(mapped[1]);
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && Number(v4[3]) === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (!ip.includes(":")) return true;
  return ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || /^ff/.test(ip);
}

// ─── Untrusted text ─────────────────────────────────────────────────

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const value = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "";
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

/** One plain line of text from the page: no markup, no hidden or direction-changing characters, length-capped. */
export function cleanText(raw: unknown, max = 200): string {
  if (typeof raw !== "string") return "";
  return decodeEntities(raw.slice(0, max * 4))
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f­​-‏‪-‮⁠-⁩﻿]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The attributes of one tag, names in lower case. A hostile tag's attributes are cut short, so reading them stays quick. */
function attributesOf(raw: string): Record<string, string> {
  const source = raw.slice(0, 4000);
  const out: Record<string, string> = {};
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    if (!(name in out)) out[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return out;
}

/** A link from the page made absolute and secure, or null when it cannot be fetched safely. */
function absolute(raw: string | undefined, base: string): string | null {
  const text = raw?.trim();
  if (!text || /^(data|javascript|blob):/i.test(text)) return null;
  try {
    const url = new URL(text, base);
    if (url.protocol === "http:") url.protocol = "https:";
    return unsafeReason(url) ? null : url.toString();
  } catch {
    return null;
  }
}

// ─── Colours ────────────────────────────────────────────────────────

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** Distance between two colours, 0 (the same) to about 441 (black to white). */
export function colorDistance(a: string, b: string): number {
  const [x, y] = [channels(a), channels(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** White, black, grey and the palest tints: never what makes a brand recognisable. */
export function isNeutral(hex: string): boolean {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  return max - Math.min(r, g, b) < 28 || max < 28 || luminance(hex) > 0.8;
}

const toHex = (values: number[]) => `#${values.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;

/** A CSS colour written as #abc, #aabbcc or rgb()/rgba(), as six-digit hex. Null for anything else or mostly see-through. */
export function parseColor(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex) return hex[1].length === 3 ? `#${[...hex[1]].map((c) => c + c).join("")}` : `#${hex[1]}`;
  const rgb = /^rgba?\(\s*([^)]*)\)$/.exec(text);
  if (!rgb) return null;
  const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const values = parts.slice(0, 3).map((part) => (part.endsWith("%") ? (parseFloat(part) * 255) / 100 : parseFloat(part)));
  if (values.some((value) => !Number.isFinite(value))) return null;
  if (parts[3] !== undefined) {
    const alpha = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (!(alpha >= 0.5)) return null;
  }
  return toHex(values);
}

const COLOR_IN_TEXT = /#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f\w-])|rgba?\([^)]{5,60}\)/gi;

/**
 * The brand colours of a site: its stated theme colour first, then the
 * colours its own styles use most. A colour must be used at least twice to
 * count, near-identical shades are counted together, and the second colour
 * must look clearly different from the first. At most two.
 */
export function brandColors(styles: string[], themeColor: string | null, deadline = Infinity): string[] {
  const counts = new Map<string, number>();
  for (const style of styles) {
    if (Date.now() > deadline) break;
    // One declaration at a time ("color: #123456"), split on ; { and }, so the work grows only with the text.
    for (const declaration of style.split(/[;{}]/)) {
      const colon = declaration.indexOf(":");
      if (colon < 0) continue;
      // WordPress lists its whole stock palette on every page; that is not the agent's brand.
      if (declaration.slice(0, colon).trim().toLowerCase().startsWith("--wp--preset--")) continue;
      // Only colours in property values (after the colon), never in selectors like #fab.
      for (const found of declaration.slice(colon + 1, colon + 401).matchAll(COLOR_IN_TEXT)) {
        const hex = parseColor(found[0]);
        if (hex && !isNeutral(hex)) counts.set(hex, (counts.get(hex) ?? 0) + 1);
      }
    }
  }
  const groups: { hex: string; count: number }[] = [];
  for (const [hex, count] of [...counts].sort((a, b) => b[1] - a[1])) {
    const near = groups.find((group) => colorDistance(group.hex, hex) < 30);
    if (near) near.count += count;
    else groups.push({ hex, count });
  }
  const used = groups.filter((group) => group.count >= 2).sort((a, b) => b.count - a.count).map((group) => group.hex);
  const theme = themeColor && isHex(themeColor) && !isNeutral(themeColor.toLowerCase()) ? themeColor.toLowerCase() : null;
  const main = theme ?? used[0];
  if (!main) return [];
  const second = used.find((hex) => colorDistance(hex, main) >= 60);
  return second ? [main, second] : [main];
}

// ─── Pictures ───────────────────────────────────────────────────────

/** What a fetched file really is, by its first bytes, and its size in pixels (0 for a drawing, which has no fixed size). */
export function imageInfo(bytes: Uint8Array): { type: BrandImageType; width: number; height: number } | null {
  const at = (index: number) => bytes[index] ?? 0;
  const be16 = (index: number) => (at(index) << 8) | at(index + 1);
  const be32 = (index: number) => ((at(index) << 24) >>> 0) + (at(index + 1) << 16) + (at(index + 2) << 8) + at(index + 3);
  if (bytes.length > 24 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) {
    return { type: "image/png", width: be32(16), height: be32(20) };
  }
  if (bytes.length > 4 && at(0) === 0xff && at(1) === 0xd8) {
    let index = 2;
    while (index + 9 < bytes.length) {
      if (at(index) !== 0xff) return null;
      const marker = at(index + 1);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { type: "image/jpeg", width: be16(index + 7), height: be16(index + 5) };
      }
      index += 2 + be16(index + 2);
    }
    return null;
  }
  const ascii = (from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length));
  if (bytes.length > 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8 ") return { type: "image/webp", width: (at(26) | (at(27) << 8)) & 0x3fff, height: (at(28) | (at(29) << 8)) & 0x3fff };
    if (chunk === "VP8L") {
      return {
        type: "image/webp",
        width: 1 + (((at(22) & 0x3f) << 8) | at(21)),
        height: 1 + (((at(24) & 0x0f) << 10) | (at(23) << 2) | ((at(22) & 0xc0) >> 6)),
      };
    }
    if (chunk === "VP8X") {
      return { type: "image/webp", width: 1 + (at(24) | (at(25) << 8) | (at(26) << 16)), height: 1 + (at(27) | (at(28) << 8) | (at(29) << 16)) };
    }
    return null;
  }
  if (startsLikeSvg(new TextDecoder().decode(bytes.subarray(0, 2048)))) return { type: "image/svg+xml", width: 0, height: 0 };
  return null;
}

/**
 * True when text opens like an SVG drawing: after a byte-order mark and spaces,
 * any number of <?xml …?>, <!-- … --> and <!doctype …> in any order, then <svg.
 * Read forward only, so no run of comments can make it slow.
 */
export function startsLikeSvg(text: string): boolean {
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (;;) {
    while (at < text.length && /\s/.test(text[at])) at++;
    let end: number;
    if (text.startsWith("<?", at)) end = text.indexOf("?>", at + 2) + 2;
    else if (text.startsWith("<!--", at)) end = text.indexOf("-->", at + 4) + 3;
    else if (text.slice(at, at + 9).toLowerCase() === "<!doctype") end = text.indexOf(">", at + 9) + 1;
    else break;
    // Not closed within the start of the file: not a drawing we can recognise.
    if (end <= at) return false;
    at = end;
  }
  return /^<svg[\s>/]/i.test(text.slice(at, at + 5));
}

/** True when a picture is big enough to be a logo (a drawing always is). */
export function bigEnoughForLogo(info: { width: number; height: number; type: string }): boolean {
  return info.type === "image/svg+xml" || Math.max(info.width, info.height) >= BRAND_MIN_LOGO_EDGE;
}

// ─── Reading the page ───────────────────────────────────────────────

/** Where a logo was found: on the page itself, the site's home-screen icon, or the picture it shows when shared. */
export type LogoSource = "page" | "icon" | "share";
export type LogoCandidate = { url: string; from: LogoSource };

export type PageBrand = {
  /**
   * Why the page was not read to the end, or null when it was: "large" (too
   * many tags) or "slow" (out of time). Either way "not found" may not be true.
   */
  cut: "large" | "slow" | null;
  /** Best first. */
  logos: LogoCandidate[];
  themeColor: string | null;
  /** The page's own style text: style blocks, style attributes, and the fill of drawn shapes. */
  styles: string[];
  /** The first linked stylesheets worth reading, most likely the site's own. */
  stylesheets: string[];
  details: Pick<FlyerDetails, "phone" | "email" | "brokerageName" | "website">;
};

/** Pictures that are someone else's mark: the fair housing logo, the MLS, social networks. */
const NOT_THEIR_LOGO = /equal[\s_-]?housing|fair[\s_-]?housing|\beho\b|realtor[\s_-]?(logo|r|mls)|\bmls\b|\bidx\b|facebook|instagram|twitter|linkedin|youtube|tiktok|pinterest|zillow|google|yelp|\bbbb\b|apple[\s_-]?store|play[\s_-]?store|badge|sprite|loader|spinner|placeholder/i;
/** Stylesheets that belong to a framework or a font service, not the agent's own look. */
const NOT_THEIR_STYLES = /fonts\.googleapis|use\.typekit|fontawesome|font-awesome|bootstrap|jquery|cdnjs|jsdelivr|unpkg|wp-includes|wp-content\/plugins|animate|slick|swiper|owl\.carousel|lightbox|fancybox|normalize|reset\.css/i;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const isRecord = (node: unknown): node is Record<string, Json> => typeof node === "object" && node !== null && !Array.isArray(node);

function typesOf(node: Record<string, Json>): string[] {
  const type = node["@type"];
  return (Array.isArray(type) ? type : [type]).filter((value): value is string => typeof value === "string");
}

/** Every object in the page's schema.org blocks, flattened, with a bound on how much is walked. */
function schemaNodes(blocks: string[]): Record<string, Json>[] {
  const nodes: Record<string, Json>[] = [];
  const walk = (value: Json, depth: number) => {
    if (depth > 6 || nodes.length > 400) return;
    if (Array.isArray(value)) value.slice(0, 100).forEach((item) => walk(item, depth + 1));
    else if (isRecord(value)) {
      nodes.push(value);
      Object.values(value).forEach((item) => walk(item, depth + 1));
    }
  };
  for (const block of blocks) {
    try {
      walk(JSON.parse(block.slice(0, 200_000)) as Json, 0);
    } catch {
      // A broken block is skipped; the rest of the page still counts.
    }
  }
  return nodes;
}

const PERSON = /^(Person|RealEstateAgent)$/;
const BUSINESS = /^(Organization|Corporation|LocalBusiness|RealEstateAgent|ProfessionalService|RealEstateOrganization|Brokerage)$/;
const ORGANIZATION = /^(Organization|Corporation|RealEstateOrganization|Brokerage)$/;

function nameOf(value: Json | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return nameOf(value[0]);
  return isRecord(value) && typeof value.name === "string" ? value.name : "";
}
function textOf(value: Json | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return textOf(value[0]);
  return "";
}
function urlOf(value: Json | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return urlOf(value[0]);
  if (isRecord(value)) return typeof value.url === "string" ? value.url : typeof value.contentUrl === "string" ? value.contentUrl : "";
  return "";
}

/** The value that appears most often, the earliest on a tie. */
function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = "";
  for (const [value, count] of counts) if (!best || count > (counts.get(best) ?? 0)) best = value;
  return best;
}

type Tag = { name: string; closing: boolean; attrs: string; content?: string };

/** Most tags read from one page; a real page has a few thousand. */
const MAX_TAGS = 50_000;

/**
 * The tags of a page, one pass from start to end. Comments are skipped, and
 * the text inside <script> and <style> is handed over as `content` rather
 * than read as tags. Written with plain searches that only move forward, so a
 * hostile page (thousands of unclosed tags or comments) cannot make it slow;
 * it also stops at `deadline`.
 */
/** Where the tag that starts at `from` ends (its ">"), skipping quoted attribute values; -1 when it never ends. */
function tagEnd(html: string, from: number): number {
  let at = from;
  while (at < html.length) {
    const char = html.charCodeAt(at);
    if (char === 62 /* > */) return at;
    if (char === 61 /* = */) {
      let next = at + 1;
      while (next < html.length && /\s/.test(html[next])) next++;
      const quote = html[next];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, next + 1);
        // An unclosed quote runs to the end of the page: nothing further can be a whole tag.
        if (close < 0) return -1;
        at = close + 1;
        continue;
      }
      at = next;
      continue;
    }
    at++;
  }
  return -1;
}

/** Returns why the page was not read to the end (too many tags, or out of time), or null when it was. */
function scanTags(html: string, visit: (tag: Tag) => void, deadline = Infinity): PageBrand["cut"] {
  const length = html.length;
  // Case-insensitive searches for the end of a script or style, moved forward with lastIndex.
  // Fresh per scan (lastIndex is state), and looked up by exact name only, so a tag such as <constructor> finds nothing.
  const scriptEnd = /<\/script/gi;
  const styleEnd = /<\/style/gi;
  let at = 0;
  let count = 0;
  while (at < length) {
    if (++count > MAX_TAGS) return "large";
    if ((count & 1023) === 0 && Date.now() > deadline) return "slow";
    const open = html.indexOf("<", at);
    if (open < 0) return null;
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end < 0) return null;
      at = end + 3;
      continue;
    }
    const closing = html[open + 1] === "/";
    let nameEnd = open + (closing ? 2 : 1);
    const nameStart = nameEnd;
    if (!/[a-zA-Z]/.test(html[nameEnd] ?? "")) {
      at = open + 1;
      continue;
    }
    while (nameEnd < length && /[\w:-]/.test(html[nameEnd])) nameEnd++;
    const end = tagEnd(html, nameEnd);
    // The tag never ends: nothing further can be a whole tag.
    if (end < 0) return null;
    const name = html.slice(nameStart, nameEnd).toLowerCase();
    const tag: Tag = { name, closing, attrs: html.slice(nameEnd, end) };
    at = end + 1;
    const closer = closing ? undefined : name === "script" ? scriptEnd : name === "style" ? styleEnd : undefined;
    if (closer) {
      closer.lastIndex = at;
      const close = closer.exec(html)?.index ?? -1;
      tag.content = html.slice(at, close < 0 ? length : close);
      at = close < 0 ? length : close;
    }
    visit(tag);
  }
  return null;
}

/** Read one fetched page. `pageUrl` is where it finally came from, for making its links whole. */
export function readPage(html: string, pageUrl: string, deadline = Infinity): PageBrand {
  const tags: Tag[] = [];
  const schemaBlocks: string[] = [];
  const styles: string[] = [];
  const cut = scanTags(html, (tag) => {
    if (tag.content === undefined) tags.push(tag);
    else if (tag.name === "style") styles.push(tag.content);
    else if (/application\/ld\+json/i.test(tag.attrs.slice(0, 4000)) && schemaBlocks.length < 12) schemaBlocks.push(tag.content);
  }, deadline);
  const nodes = schemaNodes(schemaBlocks);

  const pageLogos: { url: string; score: number }[] = [];
  const icons: { url: string; size: number }[] = [];
  const stylesheets: string[] = [];
  const phones: string[] = [];
  const emails: string[] = [];
  let share = "";
  let themeColor: string | null = null;
  let inHeader = 0;
  const recent: string[] = [];

  for (const { name: tag, closing, attrs: rawAttrs } of tags) {
    if (tag === "header" || tag === "nav") {
      inHeader = Math.max(0, inHeader + (closing ? -1 : 1));
      continue;
    }
    if (closing) continue;
    const attrs = attributesOf(rawAttrs);
    if (attrs.style) styles.push(attrs.style);
    if (attrs.fill) styles.push(`fill:${attrs.fill}`);
    const self = `${attrs.class ?? ""} ${attrs.id ?? ""}`;
    if (tag === "img") {
      const src = attrs.src && !/^data:/i.test(attrs.src) ? attrs.src : attrs["data-src"] || attrs["data-lazy-src"] || attrs.src;
      const url = absolute(src, pageUrl);
      const words = `${src ?? ""} ${attrs.alt ?? ""} ${self}`;
      const around = recent.join(" ");
      const saysLogo = /logo/i.test(words) || /logo/i.test(around) || /\bbrand\b|site-title|navbar-brand/i.test(around);
      if (url && saysLogo && !NOT_THEIR_LOGO.test(`${src ?? ""} ${attrs.alt ?? ""}`)) {
        pageLogos.push({ url, score: (inHeader ? 4 : 0) + (/logo/i.test(words) ? 2 : 0) + (/logo/i.test(around) ? 1 : 0) });
      }
    } else if (tag === "link") {
      const rel = (attrs.rel ?? "").toLowerCase();
      const href = absolute(attrs.href, pageUrl);
      if (href && rel.includes("apple-touch-icon")) icons.push({ url: href, size: parseInt(attrs.sizes ?? "", 10) || 180 });
      else if (href && rel.split(/\s+/).includes("stylesheet") && !NOT_THEIR_STYLES.test(href) && stylesheets.length < 2) stylesheets.push(href);
    } else if (tag === "meta") {
      const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
      if (key === "og:image" || key === "og:image:secure_url") share ||= absolute(attrs.content, pageUrl) ?? "";
      if (key === "theme-color" && themeColor === null) themeColor = parseColor(attrs.content ?? "");
    } else if (tag === "a") {
      const href = (attrs.href ?? "").trim();
      if (/^tel:/i.test(href)) phones.push(cleanText(decodeURIComponentSafe(href.slice(4)), 40));
      if (/^mailto:/i.test(href)) emails.push(cleanText(decodeURIComponentSafe(href.slice(7).split("?")[0]).split(",")[0], 200).toLowerCase());
    }
    // The last few opening tags, so an <img> inside <a class="logo"> or <div class="site-logo"> counts as a logo.
    recent.push(self);
    if (recent.length > 3) recent.shift();
  }

  // What the site states about itself in schema.org.
  const people = nodes.filter((node) => typesOf(node).some((type) => PERSON.test(type)));
  const businesses = nodes.filter((node) => typesOf(node).some((type) => BUSINESS.test(type)));
  const contacts = [...people, ...businesses];
  const brokerage =
    people.map((node) => nameOf(node.worksFor) || nameOf(node.parentOrganization) || nameOf(node.branchOf) || nameOf(node.memberOf)).find(Boolean) ||
    nodes.filter((node) => typesOf(node).some((type) => ORGANIZATION.test(type))).map((node) => nameOf(node.name)).find(Boolean) ||
    businesses.map((node) => nameOf(node.name)).find(Boolean) ||
    "";
  const schemaPhone = contacts.map((node) => textOf(node.telephone)).find(Boolean) ?? "";
  const schemaEmail = contacts.map((node) => textOf(node.email).replace(/^mailto:/i, "")).find(Boolean) ?? "";
  const schemaLogos = nodes.map((node) => absolute(urlOf(node.logo), pageUrl)).filter((url): url is string => Boolean(url));

  const site = new URL(pageUrl);
  const details = cleanFlyerDetails({
    phone: cleanText(schemaPhone, 40) || mostCommon(phones.filter(Boolean)),
    email: cleanText(schemaEmail, 200).toLowerCase() || mostCommon(emails.filter(Boolean)),
    brokerageName: cleanText(brokerage, 120),
    website: site.hostname.replace(/^www\./, ""),
  });

  const seen = new Set<string>();
  const logos: LogoCandidate[] = [];
  const add = (url: string, from: LogoSource) => {
    if (!seen.has(url) && logos.length < 6) {
      seen.add(url);
      logos.push({ url, from });
    }
  };
  pageLogos.sort((a, b) => b.score - a.score).forEach((logo) => add(logo.url, "page"));
  schemaLogos.forEach((url) => add(url, "page"));
  icons.sort((a, b) => b.size - a.size).forEach((icon) => add(icon.url, "icon"));
  if (share) add(share, "share");

  return {
    cut,
    logos,
    themeColor,
    styles: styles.map((style) => style.slice(0, 200_000)).slice(0, 2000),
    stylesheets,
    details: Object.fromEntries(
      (["phone", "email", "brokerageName", "website"] as const).flatMap((field) => (details[field] ? [[field, details[field]]] : [])),
    ),
  };
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
