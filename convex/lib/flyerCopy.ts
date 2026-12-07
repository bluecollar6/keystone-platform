/**
 * A flyer layout copied from an agent's own past flyer.
 *
 * The assistant looks at the flyer once and writes down where each piece sits
 * on the page (as fractions of the page, so 0.5 is half way), its colours and
 * its lettering. Every later flyer is drawn in that arrangement with the new
 * listing's photos and words. The old flyer's own photos, wording and artwork
 * are never kept.
 *
 * Pure data and pure functions, shared by the server and the browser.
 */

import { FONT_STYLES, type FontStyle, isHex } from "./look";

/** What one flyer reading costs, about. Shown on the button before it is pressed. */
export const FLYER_COPY_ESTIMATE_USD = 0.08;
export const FLYER_COPY_MAX_BYTES = 4 * 1024 * 1024;
export const FLYER_COPY_MAX_BLOCKS = 40;
export const FLYER_COPY_MAX_PHOTOS = 7;

/** US Letter, in points. */
export const PAGE_WIDTH = 612;
export const PAGE_HEIGHT = 792;

export const COPY_KINDS = [
  "photo", "panel", "address", "price", "facts", "headline", "description", "points", "agent", "logo", "headshot", "qr", "label",
] as const;
export type CopyKind = (typeof COPY_KINDS)[number];
/** The pieces that hold words. */
export const COPY_TEXT_KINDS: readonly CopyKind[] = ["address", "price", "facts", "headline", "description", "points", "agent", "label"];
export const COPY_COLORS = ["dark", "white", "accent", "second", "light"] as const;
export type CopyColor = (typeof COPY_COLORS)[number];
export const COPY_ALIGNS = ["left", "center", "right"] as const;
export type CopyAlign = (typeof COPY_ALIGNS)[number];

export type CopyBlock = {
  kind: CopyKind;
  /** Left edge, top edge, width and height, each as a fraction of the page. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** For a panel, the colour it is filled with. For words, the colour they are printed in. */
  color: CopyColor;
  align: CopyAlign;
  /** For words: the height of the lettering in points. */
  size: number;
};

export type FlyerCopy = {
  blocks: CopyBlock[];
  accentColor: string;
  secondColor?: string;
  fontStyle: FontStyle;
  /** Two short sentences to the agent about what was copied. */
  summary: string;
};

const clamp = (value: unknown, low: number, high: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
const round = (value: number) => Math.round(value * 1000) / 1000;
const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  (list as readonly unknown[]).includes(value) ? (value as T) : fallback;

/** Smallest and largest lettering for each piece, in points, so a misread size never ruins the page. */
const SIZE_LIMITS: Partial<Record<CopyKind, [number, number, number]>> = {
  address: [12, 40, 20],
  price: [12, 44, 22],
  facts: [8, 18, 11],
  headline: [10, 30, 14],
  description: [8, 14, 10.5],
  points: [8, 14, 10.5],
  agent: [8, 16, 11],
  label: [9, 30, 13],
};

/**
 * Check and tidy a layout before it is kept or drawn: whatever wrote it (the
 * assistant, or a browser sending it back), every number is forced into range.
 * Null when it is not a usable flyer: there must be a place for a photo, the
 * address and the agent's details (which carry the brokerage name).
 */
export function cleanFlyerCopy(raw: unknown): FlyerCopy | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  if (!Array.isArray(input.blocks) || !isHex(input.accentColor)) return null;
  const blocks: CopyBlock[] = [];
  const seen = new Set<CopyKind>();
  let photos = 0;
  for (const item of input.blocks.slice(0, FLYER_COPY_MAX_BLOCKS * 2)) {
    if (!item || typeof item !== "object") continue;
    const block = item as Record<string, unknown>;
    if (!(COPY_KINDS as readonly unknown[]).includes(block.kind)) continue;
    const kind = block.kind as CopyKind;
    // One of each piece, except photos and coloured panels.
    if (kind === "photo") {
      if (photos >= FLYER_COPY_MAX_PHOTOS) continue;
      photos++;
    } else if (kind !== "panel") {
      if (seen.has(kind)) continue;
      seen.add(kind);
    }
    const x = clamp(block.x, 0, 0.97, 0);
    const y = clamp(block.y, 0, 0.97, 0);
    const w = clamp(block.w, 0.03, 1 - x, 0.2);
    const h = clamp(block.h, 0.015, 1 - y, 0.05);
    const limits = SIZE_LIMITS[kind];
    blocks.push({
      kind,
      x: round(x), y: round(y), w: round(w), h: round(h),
      color: oneOf(COPY_COLORS, block.color, kind === "panel" ? "accent" : "dark"),
      align: oneOf(COPY_ALIGNS, block.align, "left"),
      size: limits ? Math.round(clamp(block.size, limits[0], limits[1], limits[2]) * 2) / 2 : 0,
    });
    if (blocks.length >= FLYER_COPY_MAX_BLOCKS) break;
  }
  if (!photos || !seen.has("address") || !seen.has("agent")) return null;
  const accentColor = input.accentColor.toLowerCase();
  const second = isHex(input.secondColor) ? input.secondColor.toLowerCase() : undefined;
  return {
    blocks,
    accentColor,
    secondColor: second === accentColor ? undefined : second,
    fontStyle: oneOf(FONT_STYLES, input.fontStyle, "clean"),
    summary: typeof input.summary === "string" ? input.summary.replace(/\s+/g, " ").trim().slice(0, 400) : "",
  };
}

export const copyBlock = (copy: FlyerCopy, kind: CopyKind) => copy.blocks.find((block) => block.kind === kind) ?? null;
export const copyPhotoCount = (copy: FlyerCopy) => copy.blocks.filter((block) => block.kind === "photo").length;

/** About how many characters of description fit its box at a text scale. Zero when the layout has no description. */
export function copyDescriptionRoom(copy: FlyerCopy, textScale = 1): number {
  const block = copyBlock(copy, "description");
  if (!block) return 0;
  const size = block.size * textScale;
  const perLine = (block.w * PAGE_WIDTH) / (size * 0.5);
  const lines = Math.floor((block.h * PAGE_HEIGHT) / (size * 1.35));
  return Math.max(0, Math.round((perLine * lines * 0.92) / 10) * 10);
}

/** How many bullet points fit their box at a text scale. */
export function copyPointsRoom(copy: FlyerCopy, textScale = 1): number {
  const block = copyBlock(copy, "points");
  if (!block) return 0;
  return Math.max(0, Math.min(8, Math.floor((block.h * PAGE_HEIGHT) / (block.size * textScale * 1.5))));
}

// ─── The agent's own details, read off the same flyer ──────────────

/** What a flyer usually prints about its agent. Each can fill the matching line in Personalize. */
export const FLYER_DETAIL_FIELDS = ["name", "title", "phone", "officePhone", "email", "brokerageName", "officeAddress", "licenseNumber", "website"] as const;
export type FlyerDetailField = (typeof FLYER_DETAIL_FIELDS)[number];
export type FlyerDetails = Partial<Record<FlyerDetailField, string>>;

export const FLYER_DETAIL_LABELS: Record<FlyerDetailField, string> = {
  name: "Name",
  title: "Title",
  phone: "Phone",
  officePhone: "Office phone",
  officeAddress: "Office address",
  email: "Email",
  brokerageName: "Brokerage",
  licenseNumber: "Licence number",
  website: "Website",
};

const DETAIL_MAX: Record<FlyerDetailField, number> = {
  name: 120, title: 60, phone: 40, officePhone: 40, email: 200, brokerageName: 120, officeAddress: 200, licenseNumber: 60, website: 200,
};

/** True when a value is the right kind of thing for its line (an email has an @, a phone has digits). */
function detailLooksRight(field: FlyerDetailField, value: string): boolean {
  if (field === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (field === "phone" || field === "officePhone") return value.replace(/\D/g, "").length >= 7;
  if (field === "website") return /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(value);
  return true;
}

/**
 * The agent's details as the assistant read them off a flyer, tidied: one line
 * each, within the length Personalize allows, and anything that is not the
 * right kind of value left out. Never throws; an empty object when nothing was found.
 */
export function cleanFlyerDetails(raw: unknown): FlyerDetails {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const details: FlyerDetails = {};
  for (const field of FLYER_DETAIL_FIELDS) {
    const value = input[field];
    if (typeof value !== "string") continue;
    const clean = value.replace(/\s+/g, " ").trim().slice(0, DETAIL_MAX[field]);
    if (clean && detailLooksRight(field, clean)) details[field] = clean;
  }
  return details;
}
