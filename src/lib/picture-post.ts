import type { FlyerAgent, FlyerProperty } from "@/lib/flyer-content";
import { LOOK_FONTS, cssFont, type Face } from "@/lib/look-fonts";
import { inkOn, luminance, type Look } from "../../convex/lib/look";
import { displayPhone } from "../../convex/lib/openHouseVisits";
import type { SocialOccasion } from "../../convex/lib/propertyStages";

/**
 * Still picture posts for Facebook and Instagram, in the agent's look.
 *
 * Two halves. `picturePostContent` decides the words, and can be tested.
 * `drawPicturePost` paints them on a canvas in the browser, so a picture costs
 * nothing to make and can be made again whenever something changes.
 */

export const PICTURE_LABELS: Record<SocialOccasion, string> = {
  just_listed: "Just listed",
  open_house: "Open house",
  price_change: "New price",
  under_contract: "Under contract",
  sold: "Sold",
};

export const PICTURE_SIZES = {
  square: { width: 1080, height: 1080, name: "Square", use: "Facebook and Instagram feed" },
  tall: { width: 1080, height: 1350, name: "Tall", use: "Instagram feed, fills more of the screen" },
} as const;
export type PictureSize = keyof typeof PICTURE_SIZES;

/** The line typed for the picture: a day and time, a new price. Kept short so it stays readable. */
export const PICTURE_LINE_CHARS = 60;

export type PicturePostContent = {
  label: string;
  address: string;
  /** City and the facts on one line: "Cape Coral, FL · 3 bed · 2 bath · 1,712 sq ft". */
  sub: string;
  /** The large line: the asking price, or the new price on a price change. */
  big: string | null;
  /** The smaller line under it: the open house day and time, or a short note. */
  small: string | null;
  agentName: string;
  /** The brokerage, then the phone number. Drawn on one line when they fit, otherwise one under the other. */
  agentLines: string[];
  fileName: (size: PictureSize) => string;
};

export function picturePostContent(
  property: FlyerProperty,
  agent: FlyerAgent | null,
  occasion: SocialOccasion,
  line?: string,
): PicturePostContent {
  const note = line?.replace(/\s+/g, " ").trim().slice(0, PICTURE_LINE_CHARS) || null;
  const price =
    typeof property.listPrice === "number" && agent?.flyerShowPrice !== false
      ? `$${property.listPrice.toLocaleString("en-US")}`
      : null;
  const facts = [
    property.beds ? `${property.beds} bed` : null,
    property.baths ? `${property.baths} bath` : null,
    property.sqft ? `${property.sqft.toLocaleString("en-US")} sq ft` : null,
  ].filter(Boolean);
  const city = [property.city, property.state].filter(Boolean).join(", ");
  // An asking price belongs on a listing that is for sale. Once it has changed,
  // gone under contract or sold, the old figure would mislead.
  const asking = occasion === "just_listed" || occasion === "open_house" ? price : null;
  const slug = property.address.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "property";
  return {
    label: PICTURE_LABELS[occasion],
    address: property.address,
    sub: [city, ...facts].filter(Boolean).join(" · "),
    big: occasion === "price_change" ? note : asking,
    small: occasion === "price_change" ? null : note,
    agentName: agent?.name?.trim() ?? "",
    // The phone prints as the flyer's does: "(239) 555-0100" for a US number, anything else as typed.
    agentLines: [agent?.brokerageName?.trim() ?? "", displayPhone(agent?.phone?.trim() ?? "")].filter(Boolean),
    fileName: (size) => `${slug}-${occasion.replace(/_/g, "-")}-${size}.png`,
  };
}

/** What would make the picture better, in the agent's words. Empty when it has everything. */
export function picturePostGaps(photoCount: number, agent: FlyerAgent | null): string[] {
  return [
    photoCount === 0 ? "a photo" : null,
    !agent?.brokerageName?.trim() ? "your brokerage name (add it in Personalize)" : null,
    !agent?.phone?.trim() ? "your phone number (add it in Personalize)" : null,
  ].filter((gap): gap is string => Boolean(gap));
}

// ─── Drawing ────────────────────────────────────────────────────────

type Picture = CanvasImageSource & { width: number; height: number };
export type PictureAssets = { photo: Picture | null; headshot: Picture | null; logo: Picture | null };

const DARK = "#16211f";
const GREY = "#4a5856";
const EDGE = 48;
const FOOTER = 176;
/** Space above and below the words in a block of colour. */
const PAD = 52;

function cover(ctx: CanvasRenderingContext2D, image: Picture, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

/** The largest size, between `px` and `min`, at which the text fits; then the text, cut with "…" if it still does not. */
function fit(ctx: CanvasRenderingContext2D, text: string, face: Face, px: number, min: number, maxWidth: number) {
  let size = px;
  ctx.font = cssFont(face, size);
  while (size > min && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = cssFont(face, size);
  }
  let shown = text;
  while (shown.length > 4 && ctx.measureText(shown).width > maxWidth) {
    shown = `${shown.slice(0, -2).trimEnd()}…`;
  }
  return { text: shown, px: size };
}

/** A long line as two, broken at the space nearest the middle, when it will not fit at its smallest size. */
function twoLines(ctx: CanvasRenderingContext2D, text: string, face: Face, min: number, maxWidth: number): string[] {
  ctx.font = cssFont(face, min);
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const middle = text.length / 2;
  let at = -1;
  for (let index = text.indexOf(" "); index !== -1; index = text.indexOf(" ", index + 1)) {
    if (at === -1 || Math.abs(index - middle) < Math.abs(at - middle)) at = index;
  }
  return at === -1 ? [text] : [text.slice(0, at), text.slice(at + 1)];
}

type Line = { text: string; face: Face; px: number; min: number; color: string; gap: number; spaced?: boolean };

function spacing(ctx: CanvasRenderingContext2D, value: string) {
  // Not every browser can space letters on a canvas; the label is fine without it.
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = value;
}

/** Draw lines one under another, as a block centred (or bottom-aligned) in a box. Returns where the block started. */
function block(
  ctx: CanvasRenderingContext2D,
  lines: Line[],
  box: { x: number; y: number; w: number; h: number },
  align: "left" | "center",
  vertical: "middle" | "bottom",
): number {
  const fitted = lines.map((line) => {
    spacing(ctx, line.spaced ? "4px" : "0px");
    return { ...line, ...fit(ctx, line.text, line.face, line.px, line.min, box.w) };
  });
  const height = fitted.reduce((sum, line, index) => sum + line.px * 1.12 + (index < fitted.length - 1 ? line.gap : 0), 0);
  const top = vertical === "middle" ? box.y + (box.h - height) / 2 : box.y + box.h - height;
  let y = top;
  ctx.textBaseline = "top";
  ctx.textAlign = align;
  for (const line of fitted) {
    spacing(ctx, line.spaced ? "4px" : "0px");
    ctx.font = cssFont(line.face, line.px);
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, align === "center" ? box.x + box.w / 2 : box.x, y);
    y += line.px * 1.12 + line.gap;
  }
  spacing(ctx, "0px");
  return top;
}

/** How tall a block of lines is at its full sizes. Lines only ever shrink, so this is the most room it needs. */
function tallest(lines: Line[]): number {
  return lines.reduce((sum, line, index) => sum + line.px * 1.12 + (index < lines.length - 1 ? line.gap : 0), 0);
}

function pill(ctx: CanvasRenderingContext2D, text: string, face: Face, x: number, y: number, background: string) {
  spacing(ctx, "4px");
  ctx.font = cssFont(face, 36);
  const width = ctx.measureText(text).width + 52;
  ctx.fillStyle = background;
  ctx.fillRect(x, y, width, 74);
  ctx.fillStyle = inkOn(background);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + 26, y + 39);
  spacing(ctx, "0px");
}

function footer(
  ctx: CanvasRenderingContext2D,
  width: number,
  top: number,
  content: PicturePostContent,
  look: Look,
  assets: PictureAssets,
) {
  const fonts = LOOK_FONTS[look.fontStyle];
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, top, width, FOOTER);
  ctx.fillStyle = look.secondColor;
  ctx.fillRect(0, top, width, 6);

  let right = width - EDGE;
  if (assets.logo) {
    const scale = Math.min(270 / assets.logo.width, 116 / assets.logo.height);
    const w = assets.logo.width * scale;
    const h = assets.logo.height * scale;
    ctx.drawImage(assets.logo, right - w, top + 6 + (FOOTER - 6 - h) / 2, w, h);
    right -= w + 28;
  }
  let left = EDGE;
  if (assets.headshot) {
    const size = 124;
    const cx = left + size / 2;
    const cy = top + 6 + (FOOTER - 6) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.clip();
    cover(ctx, assets.headshot, left, cy - size / 2, size, size);
    ctx.restore();
    left += size + 26;
  }
  const room = Math.max(right - left, 120);
  // The brokerage and phone share a line when they fit; a long brokerage name gets a line to itself.
  const joined = content.agentLines.join(" · ");
  ctx.font = cssFont(fonts.body, 26);
  const under = ctx.measureText(joined).width <= room ? [joined].filter(Boolean) : content.agentLines;
  const lines: Line[] = [
    ...(content.agentName ? [{ text: content.agentName, face: fonts.bodyBold, px: under.length > 1 ? 38 : 44, min: 28, color: DARK, gap: 8 }] : []),
    ...under.map((text, index) => ({ text, face: fonts.body, px: under.length > 1 ? 28 : 32, min: 22, color: GREY, gap: index < under.length - 1 ? 4 : 0 })),
  ];
  if (lines.length) block(ctx, lines, { x: left, y: top + 6, w: room, h: FOOTER - 6 }, "left", "middle");
}

/**
 * Paint one picture post. The canvas must already be the size asked for.
 * Fonts should be loaded first (`loadLookFonts`); if they are not, the
 * browser's own fonts are used and the picture is still complete.
 */
export function drawPicturePost(
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number },
  content: PicturePostContent,
  look: Look,
  assets: PictureAssets,
) {
  const { width, height } = size;
  const fonts = LOOK_FONTS[look.fontStyle];
  const main = height - FOOTER;
  const accent = look.accentColor;
  const ink = inkOn(accent);
  const address = fonts.upperHeadings ? content.address.toUpperCase() : content.address;
  const label = content.label.toUpperCase();
  // The second colour is used for the label where it can be told apart from the main one.
  const secondShows = look.secondColor !== accent && Math.abs(luminance(look.secondColor) - luminance(accent)) > 0.18;

  ctx.save();
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, height);

  // A long address is broken over two lines rather than cut short.
  const addressLines = twoLines(ctx, address, fonts.heading, 44, width - EDGE * 2);
  const words = (color: string, soft: string): Line[] =>
    [
      ...addressLines.map((text, index) => ({
        text,
        face: fonts.heading,
        px: addressLines.length > 1 ? 60 : 76,
        min: 40,
        color,
        gap: index < addressLines.length - 1 ? 2 : 14,
      })),
      content.sub ? { text: content.sub, face: fonts.body, px: 38, min: 28, color: soft, gap: content.big || content.small ? 26 : 0 } : null,
      content.big ? { text: content.big, face: fonts.heading, px: 72, min: 40, color, gap: content.small ? 12 : 0 } : null,
      content.small ? { text: content.small, face: fonts.bodyBold, px: 42, min: 28, color, gap: 0 } : null,
    ].filter((line): line is Line => line !== null);
  const soft = ink === "#ffffff" ? "rgba(255,255,255,0.86)" : "rgba(22,33,31,0.8)";

  if (look.postLayout === "overlay") {
    if (assets.photo) cover(ctx, assets.photo, 0, 0, width, main);
    const shade = ctx.createLinearGradient(0, main * 0.3, 0, main);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.84)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, main);
    pill(ctx, label, fonts.bodyBold, EDGE, EDGE, accent);
    const top = block(
      ctx,
      words("#ffffff", "rgba(255,255,255,0.9)"),
      { x: EDGE, y: 0, w: width - EDGE * 2, h: main - EDGE },
      "left",
      "bottom",
    );
    ctx.fillStyle = secondShows || luminance(look.secondColor) > 0.2 ? look.secondColor : "#ffffff";
    ctx.fillRect(EDGE, top - 30, 120, 8);
  } else if (look.postLayout === "frame") {
    const inset = 40;
    const lines: Line[] = [
      { text: label, face: fonts.bodyBold, px: 34, min: 26, color: secondShows ? look.secondColor : soft, gap: 18, spaced: true },
      ...words(ink, soft),
    ];
    // The photo takes all the room the words do not need.
    const photoHeight = Math.round(main - inset - tallest(lines) - PAD * 2);
    if (assets.photo) cover(ctx, assets.photo, inset, inset, width - inset * 2, photoHeight);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(inset, inset, width - inset * 2, photoHeight);
    const below = inset + photoHeight;
    block(ctx, lines, { x: EDGE, y: below, w: width - EDGE * 2, h: main - below }, "center", "middle");
  } else {
    const lines = words(ink, soft);
    const photoHeight = Math.round(main - tallest(lines) - PAD * 2);
    if (assets.photo) cover(ctx, assets.photo, 0, 0, width, photoHeight);
    else {
      // No photo yet: a quiet darker block, so the picture still reads as one.
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(0, 0, width, photoHeight);
    }
    pill(ctx, label, fonts.bodyBold, EDGE, EDGE, secondShows ? look.secondColor : accent);
    block(ctx, lines, { x: EDGE, y: photoHeight, w: width - EDGE * 2, h: main - photoHeight }, "left", "middle");
  }

  footer(ctx, width, main, content, look, assets);
  ctx.restore();
}

/**
 * A stand-in house photo for previews, drawn rather than downloaded, so the
 * Design section can show a look before the agent has added any property.
 */
export function samplePhoto(width = 1080, height = 720): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#8fc3e8");
  sky.addColorStop(0.7, "#dcecf5");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#7fa66a";
  ctx.fillRect(0, height * 0.74, width, height * 0.26);
  const x = width * 0.24;
  const w = width * 0.52;
  const y = height * 0.42;
  const h = height * 0.36;
  ctx.fillStyle = "#f3ede2";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#8a5a44";
  ctx.beginPath();
  ctx.moveTo(x - w * 0.06, y);
  ctx.lineTo(x + w / 2, y - h * 0.5);
  ctx.lineTo(x + w * 1.06, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#5d7f94";
  for (const offset of [0.12, 0.7]) ctx.fillRect(x + w * offset, y + h * 0.22, w * 0.18, h * 0.34);
  ctx.fillStyle = "#6b4a3a";
  ctx.fillRect(x + w * 0.44, y + h * 0.4, w * 0.12, h * 0.6);
  return canvas;
}
