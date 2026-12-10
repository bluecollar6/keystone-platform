import sanitizeHtml from "sanitize-html";
import { footerReason } from "./newsletterText";
import type { Doc } from "../_generated/dataModel";
import { escapeHtml } from "./mergeFields";
import { linkBaseUrl, oneClickUrl } from "./marketingReady";
import { signUnsubscribe, type LinkKeys } from "./unsubscribeToken";

/**
 * THE one way a marketing email (a newsletter copy or a follow-up email) is
 * made ready to send: the agent's body is cleaned on the server and put in a
 * table of its own; the footer (the workspace's name, mailing address and
 * unsubscribe link) is a second table after it, with its own solid background
 * and text colour set inline; and the one-click unsubscribe headers are added.
 * Nothing in the body can hide the footer: it cannot position, layer, clip or
 * size anything in a way that overflows (no height styles, no calc() or other
 * functions, no negative values, every length capped), comments are removed,
 * unclosed elements are closed, and table parts that would close its table
 * are removed. Every marketing sender calls this (a test fails when one does not).
 * A known limit: a very long body (many repeated blocks) pushes the footer far down, though never over or under
 * anything; an email over MAX_EMAIL_BYTES is not sent at all, as Gmail would cut it before its footer.
 */

/** The most bytes a prepared marketing email may have: Gmail cuts an email past about 102 KB, footer included. */
export const MAX_EMAIL_BYTES = 90_000;

/** Whether a prepared email is too long to send (Gmail would cut off its footer and unsubscribe link). */
export function tooLongForGmail(html: string): boolean {
  return new TextEncoder().encode(html).length > MAX_EMAIL_BYTES;
}

/** Font sizes the body may set: px, pt or rem (each capped at FONT_MAX_PX), or an absolute named size. */
const FONT_SIZE = /^(?:\d*\.?\d+(?:px|pt|rem)|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large)$/i;

/** The largest text the body can show, in px: every font size is capped here, and headings get their own size. */
export const FONT_MAX_PX = 96;

/** A size in px from px, pt or rem; null for a named size (at most 48px). */
function fontSizePx(value: string): number | null {
  const match = /^(\d*\.?\d+)(px|pt|rem)$/i.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  return unit === "pt" ? amount / 0.75 : unit === "rem" ? amount * 16 : amount;
}

/** Headings that are larger than their surroundings by default (2em, 1.5em, 1.17em): given a fixed size instead. */
const HEADING_PX: Record<string, string> = { h1: "32px", h2: "24px", h3: "19px" };

/**
 * The smallest line-height factor the body may set. Measured in Chromium, an inline background covers 1.10 to
 * 1.22 times the font size in the usual email fonts (Arial 1.12, Georgia 1.14, Helvetica 1.15, Tahoma 1.21,
 * Verdana 1.22), so at 1.2 it reaches at most 0.01em below its line; display fonts reach further (Comic Sans 1.39,
 * Papyrus 1.54: under 0.2em, 16px at FONT_MAX_PX, inside the 40px between body and footer).
 */
const LINE_HEIGHT_MIN = 1.2;

/**
 * How far below its line a mark's ink can reach, per mark, as a share of the font size (measured in Chromium:
 * about 0.55 to 0.7 per mark below the line), with room to spare.
 */
const INK_PER_MARK = 0.8;

/** The most room inkAllowance leaves. Never the binding limit: three marks at FONT_MAX_PX need 250px. */
export const INK_ALLOWANCE_MAX = 400;

/**
 * Room to leave under the body so that marks spilling below its last line land there, not on the footer, in
 * mail clients that do not clip overflow: the most marks on one letter of its text times INK_PER_MARK times the
 * largest font size it sets (at most FONT_MAX_PX), at most INK_ALLOWANCE_MAX. 0 without marks; a variation
 * selector (as in an emoji) is not a mark here.
 */
export function inkAllowance(cleaned: string): number {
  let marks = 0;
  let run = 0;
  for (const char of cleaned.replace(/<[^>]*>/g, "")) {
    if (PAINTED_MARK.test(char)) marks = Math.max(marks, ++run);
    else if (!NEUTRAL.test(char)) run = 0;
  }
  if (marks === 0) return 0;
  const sizes = Array.from(cleaned.matchAll(/font-size:\s*([^;"]+)/gi), ([, value]) => fontSizePx(value) ?? 48);
  const largest = Math.min(FONT_MAX_PX, Math.max(16, ...sizes));
  return Math.min(Math.ceil(largest * (0.2 + INK_PER_MARK * marks)), INK_ALLOWANCE_MAX);
}

/** The most combining marks a letter keeps (real languages use up to about three). */
const MAX_COMBINING_MARKS = 3;
const SELECTORS = "\\uFE00-\\uFE0F\\u{E0100}-\\u{E01EF}";
/** A combining mark that paints: any mark but a variation selector (which only picks a glyph, as in emoji). */
const PAINTED_MARK = new RegExp(`^(?![${SELECTORS}])\\p{M}$`, "u");
/** Characters that neither paint a letter nor end one: format characters and variation selectors. */
const NEUTRAL = new RegExp(`^[\\p{Cf}${SELECTORS}]$`, "u");
const FORMAT = /^\p{Cf}$/u;

/**
 * Bounds the marks in text split into pieces, some of them tags (left as they are), counting along the text with
 * every tag ignored, so nothing between a letter and its marks (a removed comment or tag, an empty element)
 * splits a run:
 * - each text piece is composed (NFC);
 * - a run of format characters (zero-width joiners and the like) with a painted mark on both sides is removed:
 *   a joiner beside a letter, as real scripts and emoji use them, stays;
 * - painted marks at the start of a text piece that follows a tag are removed: their letter is in another element;
 * - no letter keeps more than MAX_COMBINING_MARKS painted marks.
 */
function boundMarks(parts: string[], isTag: (index: number) => boolean): string[] {
  const chars: Array<{ part: number; char: string; keep: boolean; orphan: boolean }> = [];
  let afterTag = false;
  parts.forEach((part, index) => {
    if (isTag(index)) {
      afterTag = true;
      return;
    }
    let orphan = afterTag;
    for (const char of part.normalize("NFC")) {
      if (!PAINTED_MARK.test(char) && !NEUTRAL.test(char)) orphan = false;
      chars.push({ part: index, char, keep: true, orphan });
    }
    if (part) afterTag = false;
  });
  for (let at = 0; at < chars.length; ) {
    if (!FORMAT.test(chars[at].char)) {
      at++;
      continue;
    }
    let end = at;
    while (end < chars.length && FORMAT.test(chars[end].char)) end++;
    if (at > 0 && end < chars.length && PAINTED_MARK.test(chars[at - 1].char) && PAINTED_MARK.test(chars[end].char)) {
      for (let each = at; each < end; each++) chars[each].keep = false;
    }
    at = end;
  }
  let run = 0;
  for (const entry of chars) {
    if (!entry.keep) continue;
    if (PAINTED_MARK.test(entry.char)) {
      if (entry.orphan || run >= MAX_COMBINING_MARKS) entry.keep = false;
      else run++;
    } else if (!NEUTRAL.test(entry.char)) run = 0;
  }
  const out = parts.map((part, index) => (isTag(index) ? part : ""));
  for (const entry of chars) if (entry.keep) out[entry.part] += entry.char;
  return out;
}

/** Plain text (an attribute's value) as the body may show it: see boundMarks. */
export function cutMarks(text: string): string {
  return boundMarks([text], () => false)[0];
}

/** The cleaned body with its marks bounded along all of its text (see boundMarks). Works on sanitize-html's output. */
function boundMarksIn(html: string): string {
  return boundMarks(html.split(/(<[^>]*>)/), (index) => index % 2 === 1).join("");
}

/** Elements whose vertical padding and borders take up room in the layout; on inline ones they paint over what follows. */
const BOX_TAGS = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th", "table", "blockquote", "li", "ul", "ol"]);
/** A padding or border value that takes no room and paints nothing. */
const NOTHING = /^(?:0(?:px)?|none)(?:\s+(?:0(?:px)?|none))*$/i;
/** Kept only on BOX_TAGS, unless the value is NOTHING. */
const BOX_ONLY_PROPERTIES = new Set(["padding", "padding-top", "padding-bottom", "border", "border-top", "border-bottom", "border-left", "border-right"]);

/** The largest length the body may use anywhere, in px (and its equivalents). */
export const MAX_LENGTH_PX = 2000;

/** Allowed style properties: none that hide, position, layer, clip or set a height. */
const STYLE_PROPERTIES = [
  "color", "background", "background-color", "font-size", "font-weight", "font-style", "font-family", "text-align",
  "text-decoration", "line-height", "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left", "border", "border-top", "border-bottom",
  "border-left", "border-right", "border-collapse", "border-radius", "width", "max-width", "vertical-align", "display",
];
/** Plain words, numbers, colours and units; rgb()/hsl() colours are the only functions. */
const SAFE_STYLE_VALUE = /^[#(),.%\w\s'"-]{1,200}$/i;
/** The largest number allowed per unit (lengths capped at MAX_LENGTH_PX). */
const UNIT_MAX: Record<string, number> = { px: MAX_LENGTH_PX, pt: MAX_LENGTH_PX * 0.75, em: 100, rem: 100, ex: 200, ch: 200, "%": 100, "": MAX_LENGTH_PX };

/**
 * A style value the body may keep, or null: no function but a colour, no negative number, no unit outside
 * UNIT_MAX (viewport and print units included), and no number above its cap.
 */
function safeStyleValue(property: string, raw: string): string | null {
  const value = raw.trim();
  if (!SAFE_STYLE_VALUE.test(value)) return null;
  if (property === "display") return /^(?:block|inline-block)$/i.test(value) ? value : null;
  if (property === "font-family") return safeFontFamily(value);
  if (property === "text-decoration") return safeTextDecoration(value);
  // A font size never compounds through nesting (em and % would): absolute lengths and named sizes only, and
  // never above FONT_MAX_PX (a larger one is set to it; named sizes are at most 48px).
  if (property === "font-size") {
    if (!FONT_SIZE.test(value)) return null;
    const size = fontSizePx(value);
    if (size !== null && size > FONT_MAX_PX) return `${FONT_MAX_PX}px`;
  }
  for (const call of value.matchAll(/([a-z-]*)\s*\(/gi)) {
    if (!/^(?:rgb|rgba|hsl|hsla)$/i.test(call[1])) return null;
  }
  // Colours and font names are not lengths.
  const numbers = value.replace(/#[0-9a-f]{3,8}\b/gi, " ").replace(/'[^']*'|"[^"]*"/g, " ");
  if (/(?:^|[\s(,])-\s*[\d.]/.test(numbers) || /(?:^|[\s(,])\+/.test(numbers)) return null;
  for (const match of numbers.matchAll(/(\d*\.?\d+)([a-z%]*)/gi)) {
    const unit = match[2].toLowerCase();
    const cap = UNIT_MAX[unit];
    if (cap === undefined || Number(match[1]) > cap) return null;
  }
  if (property === "line-height") {
    // Never less than the text it holds, so glyphs and an inline background cannot spill out of their line
    // onto what follows: only "normal" or a plain factor of at least LINE_HEIGHT_MIN, which every child applies
    // to its own font size. A length (px, em, %) is inherited as a fixed size, so a child with larger text would spill.
    const factor = /^(\d*\.?\d+)$/.exec(value);
    if (value.toLowerCase() !== "normal" && !(factor && Number(factor[1]) >= LINE_HEIGHT_MIN)) return null;
  }
  return value;
}

/**
 * The only font families the body may name (compared without case or quotes): the ones whose painted height is
 * known to fit LINE_HEIGHT_MIN. Measured in Chromium, height ÷ size at line-height 1: from Times New Roman 1.11
 * to Verdana 1.22, with Open Sans the tallest at 1.36 (8px below its line at FONT_MAX_PX, inside the 40px between
 * body and footer). Garamond, Segoe UI, Calibri, Cambria and Lucida Sans were not installed to measure. A display
 * font (Zapfino measures 3.38, about 105px below its line) is not on the list, so its text falls back.
 */
const FONT_FAMILIES = new Set(
  [
    "Arial", "Helvetica", "Helvetica Neue", "Verdana", "Tahoma", "Trebuchet MS", "Georgia", "Times New Roman", "Times",
    "Garamond", "Courier New", "Courier", "Segoe UI", "Roboto", "Open Sans", "Lato", "Calibri", "Cambria", "Lucida Sans",
    "Lucida Grande", "system-ui", "-apple-system", "BlinkMacSystemFont", "sans-serif", "serif", "monospace",
  ].map((family) => family.toLowerCase()),
);

/** A font-family list with only FONT_FAMILIES kept (as written, in order), or null when none of them is. */
function safeFontFamily(value: string): string | null {
  const families = value.split(",").map((family) => family.trim());
  const kept = families.filter((family) => FONT_FAMILIES.has(family.replace(/^(['"])(.*)\1$/, "$2").trim().toLowerCase()));
  if (kept.length === 0) return null;
  return kept.length === families.length ? value : kept.join(",");
}

/** Words a text decoration may use: its lines (a line's thickness is never kept, so it cannot paint a block). */
const DECORATION_LINES = new Set(["none", "underline", "line-through", "overline"]);

/**
 * A text-decoration that is only lines and a colour (a name, #hex, rgb()/hsl()), or null: no number or length
 * outside a colour, so no thickness and no offset.
 */
function safeTextDecoration(value: string): string | null {
  const parts = value.match(/[a-z-]+\([^)]*\)|\S+/gi) ?? [];
  const ok = parts.every(
    (part) =>
      DECORATION_LINES.has(part.toLowerCase()) ||
      /^#[0-9a-f]{3,8}$/i.test(part) ||
      /^(?:rgb|rgba|hsl|hsla)\([\d\s.,%]*\)$/i.test(part) ||
      /^[a-z]+$/i.test(part),
  );
  return ok && parts.length > 0 ? value : null;
}

/** The style attribute with only the declarations the body may keep. */
function cleanStyle(style: string | undefined, tagName: string): string | undefined {
  if (!style) return undefined;
  const kept: string[] = [];
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    if (!STYLE_PROPERTIES.includes(property)) continue;
    // "!important" (common in pasted designs) is removed, and the value checked like any other: it bypasses nothing.
    const raw = declaration.slice(colon + 1).replace(/!\s*important\s*$/i, "").trim();
    // On an inline element only a value that paints nothing ("0", "none": an image's usual border:0).
    if (BOX_ONLY_PROPERTIES.has(property) && !BOX_TAGS.has(tagName) && !NOTHING.test(raw)) continue;
    const value = safeStyleValue(property, raw);
    if (value !== null) kept.push(`${property}:${value}`);
  }
  return kept.length ? kept.join(";") : undefined;
}

/** A size attribute (width, height, cellpadding…): a whole number (or a percentage up to 100) up to `max`. */
function cleanSize(value: string | undefined, max: number): string | undefined {
  const match = /^\s*(\d{1,6})\s*(%?)\s*$/.exec(value ?? "");
  if (!match) return undefined;
  if (match[2]) return Number(match[1]) <= 100 ? `${match[1]}%` : "100%";
  return String(Math.min(Number(match[1]), max));
}

/** Attribute caps: a height only on tables, cells and images; padding, spacing and borders small. */
const SIZE_CAPS: Record<string, number> = { width: MAX_LENGTH_PX, height: MAX_LENGTH_PX, cellpadding: 100, cellspacing: 100, border: 20 };
const HEIGHT_TAGS = new Set(["table", "td", "img"]);

/** The attributes ordinary email layouts use on tables and their cells. */
const TABLE_ATTRIBUTES = ["width", "height", "cellpadding", "cellspacing", "border", "bgcolor", "align", "valign"];

/** Each tag's style and size attributes, cleaned before the attribute list is applied. */
function cleanAttributes(tagName: string, attribs: sanitizeHtml.Attributes): sanitizeHtml.Tag {
  const next: sanitizeHtml.Attributes = { ...attribs };
  const style = cleanStyle(attribs.style, tagName.toLowerCase());
  if (style) next.style = style;
  else delete next.style;
  // A heading that would be larger than the text around it gets a fixed size, so nothing exceeds FONT_MAX_PX.
  const heading = HEADING_PX[tagName.toLowerCase()];
  if (heading && !/(?:^|;)font-size:/.test(next.style ?? "")) next.style = next.style ? `${next.style};font-size:${heading}` : `font-size:${heading}`;
  // Text shown from attributes (an image's alt text, a tooltip) is cut like the body's text.
  for (const name of ["alt", "title"]) if (typeof next[name] === "string") next[name] = cutMarks(next[name]);
  for (const [name, cap] of Object.entries(SIZE_CAPS)) {
    if (!(name in next)) continue;
    const size = name === "height" && !HEIGHT_TAGS.has(tagName) ? undefined : cleanSize(next[name], cap);
    if (size) next[name] = size;
    else delete next[name];
  }
  return { tagName, attribs: next };
}

/** Which table part may open inside which: a table only outside any table or inside a cell. */
const TABLE_PARENT: Record<string, Array<string | null>> = {
  table: [null, "td", "th"],
  tbody: ["table"],
  thead: ["table"],
  tfoot: ["table"],
  tr: ["table", "tbody", "thead", "tfoot"],
  td: ["tr"],
  th: ["tr"],
};

/**
 * Table parts in their proper places only: a row or cell outside a table, or a table opened where the browser
 * would close the one around it, is removed with its closing tag (its content stays). So the body cannot close
 * the table it is placed in. Works on sanitize-html's output, whose tags are lower-case and quoted.
 */
function balanceTables(html: string): string {
  const stack: Array<{ name: string; kept: boolean }> = [];
  const context = () => [...stack].reverse().find((entry) => entry.kept)?.name ?? null;
  return html.replace(/<(\/?)(table|tbody|thead|tfoot|tr|td|th)\b[^>]*>/g, (tag, slash: string, name: string) => {
    if (!slash) {
      const kept = TABLE_PARENT[name].includes(context());
      stack.push({ name, kept });
      return kept ? tag : "";
    }
    const at = stack.map((entry) => entry.name).lastIndexOf(name);
    if (at < 0) return "";
    const closed = stack.splice(at);
    return closed
      .reverse()
      .filter((entry) => entry.kept)
      .map((entry) => `</${entry.name}>`)
      .join("");
  });
}

/** The agent's email body, cleaned: ordinary rich text, links, images and tables; no scripts, style blocks, comments, hiding or overflow. */
export function cleanMarketingBody(html: string): string {
  const cleaned = sanitizeHtml(html, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags.filter((tag) => !["caption", "col", "colgroup"].includes(tag)),
      "img", "h1", "h2", "span", "center",
    ],
    allowedAttributes: {
      a: ["href", "title", "target"],
      img: ["src", "alt", "width", "height"],
      table: TABLE_ATTRIBUTES,
      tr: ["bgcolor", "align", "valign"],
      td: ["colspan", "rowspan", ...TABLE_ATTRIBUTES],
      th: ["colspan", "rowspan", ...TABLE_ATTRIBUTES],
      "*": ["style"],
    },
    transformTags: { "*": cleanAttributes },
    allowedStyles: { "*": Object.fromEntries(STYLE_PROPERTIES.map((property) => [property, [/^[^;]{1,200}$/]])) },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https", "http"] },
    allowProtocolRelative: false,
  });
  // Stacked combining marks paint far above and below their letter, and glyph ink is not clipped by the box:
  // bounded along the whole output (boundMarks), so nothing removed or empty between a letter and its marks splits a run.
  return boundMarksIn(balanceTables(cleaned));
}

export type MarketingEmail = { html: string; headers: Record<string, string> };

/** The footer's own colours, set inline on it. */
export const FOOTER_BACKGROUND = "#ffffff";
export const FOOTER_TEXT = "#555555";

/** The body with its footer, and the List-Unsubscribe headers, for one contact at one address. */
export async function prepareMarketingEmail(args: {
  keys: LinkKeys;
  org: Pick<Doc<"organizations">, "name" | "subdomain" | "physicalAddress">;
  contactId: string;
  address: string;
  html: string;
}): Promise<MarketingEmail> {
  const token = await signUnsubscribe(args.keys, args.contactId, args.address);
  const pageUrl = `${linkBaseUrl(args.org)}/unsubscribe/${token}`;
  const name = escapeHtml(args.org.name);
  const mailing = escapeHtml(args.org.physicalAddress?.trim() ?? "");
  const body = cleanMarketingBody(args.html);
  // Where clients do not clip, room under the body for marks that spill below its last line.
  const room = inkAllowance(body);
  // Two sibling tables: the body's, then the footer's, with its own solid background and colours set inline so
  // nothing inherited from or painted by the body can hide it.
  const html =
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" data-part="body">` +
    // The body in a block that clips what spills from it, in mail clients that honour overflow.
    `<tr><td${room ? ` style="padding-bottom:${room}px"` : ""}><div style="overflow:hidden">${body}</div></td></tr></table>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${FOOTER_BACKGROUND}" ` +
    `style="background:${FOOTER_BACKGROUND};margin-top:24px" data-part="footer">` +
    `<tr><td bgcolor="${FOOTER_BACKGROUND}" style="background:${FOOTER_BACKGROUND};padding:16px 0 8px 0;border-top:1px solid #dddddd;` +
    `font-family:Arial,sans-serif;font-size:12px;line-height:18px;color:${FOOTER_TEXT}">` +
    `${name} · ${mailing}<br>` +
    `${escapeHtml(footerReason(args.org.name))} ` +
    `<a href="${escapeHtml(pageUrl)}" style="color:${FOOTER_TEXT};text-decoration:underline">Unsubscribe</a> from these emails.` +
    `</td></tr></table>`;
  return {
    html,
    headers: {
      "List-Unsubscribe": `<${oneClickUrl(token)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
