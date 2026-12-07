/**
 * The property flyer: its layouts, and the changes an agent can make to one
 * property's flyer without touching the approved listing.
 *
 * Pure data and pure functions, shared by the server (saving) and the browser
 * (the flyer editor and the PDF).
 */

/** The ready-made designs, in the order the editor offers them. */
export const FLYER_LAYOUTS = ["showcase", "classic", "gallery", "story"] as const;
export type ReadyLayout = (typeof FLYER_LAYOUTS)[number];
/** "custom" is the agent's own layout, copied from one of their past flyers (see lib/flyerCopy). */
export type FlyerLayout = ReadyLayout | "custom";
export const DEFAULT_FLYER_LAYOUT: ReadyLayout = "classic";

export const FLYER_LAYOUT_SPECS: Record<
  ReadyLayout,
  { name: string; blurb: string; photos: number; descriptionChars: number; points: number }
> = {
  classic: { name: "Photo story", blurb: "One large photo, the words, three photos down the side", photos: 4, descriptionChars: 800, points: 6 },
  gallery: { name: "Photo gallery", blurb: "One large photo and six smaller ones, with a short description", photos: 7, descriptionChars: 320, points: 4 },
  showcase: { name: "Big photo", blurb: "One photo fills half the page, with a few lines under it", photos: 1, descriptionChars: 420, points: 4 },
  story: { name: "More words", blurb: "One photo and room for the whole description", photos: 1, descriptionChars: 1500, points: 8 },
};

export const FLYER_HEADLINE_CHARS = 110;
export const FLYER_POINT_CHARS = 70;
/** The longest description any layout holds; more than this is never worth saving. */
export const FLYER_TEXT_MAX = 2000;
export const FLYER_LINE_CHARS = 70;
export const FLYER_LINK_CHARS = 300;
export const FLYER_MAX_PHOTOS = 7;

/** The three sizes the words and the large photo come in. */
export const FLYER_SIZES = ["small", "medium", "large"] as const;
export type FlyerSize = (typeof FLYER_SIZES)[number];
export const FLYER_SIZE_LABELS: Record<FlyerSize, string> = { small: "Small", medium: "Medium", large: "Large" };
/** How much larger or smaller the words print. */
export const FLYER_TEXT_SCALE: Record<FlyerSize, number> = { small: 0.9, medium: 1, large: 1.14 };
/** How much taller or shorter the large photo is. */
export const FLYER_PHOTO_SCALE: Record<FlyerSize, number> = { small: 0.84, medium: 1, large: 1.14 };
export function isFlyerSize(value: unknown): value is FlyerSize {
  return (FLYER_SIZES as readonly unknown[]).includes(value);
}

/** A label printed over the corner of the large photo. */
export const FLYER_RIBBONS = ["just_listed", "open_house", "price_change", "sold"] as const;
export type FlyerRibbon = (typeof FLYER_RIBBONS)[number];
export const FLYER_RIBBON_LABELS: Record<FlyerRibbon, string> = {
  just_listed: "Just listed",
  open_house: "Open house",
  price_change: "New price",
  sold: "Just sold",
};
export function isFlyerRibbon(value: unknown): value is FlyerRibbon {
  return (FLYER_RIBBONS as readonly unknown[]).includes(value);
}

/**
 * About how much description a design holds at a text and photo size. Larger
 * words or a taller photo leave room for less.
 */
export function flyerDescriptionRoom(layout: ReadyLayout, textSize: FlyerSize = "medium", photoSize: FlyerSize = "medium"): number {
  const text = FLYER_TEXT_SCALE[textSize];
  const photo = { small: 1.15, medium: 1, large: 0.72 }[photoSize];
  return Math.round((FLYER_LAYOUT_SPECS[layout].descriptionChars * photo) / (text * text) / 10) * 10;
}

/** The pieces of a flyer that can be switched on or off. Unset means "as usual". */
export type FlyerShow = { price?: boolean; points?: boolean; headshot?: boolean; logo?: boolean };
export const FLYER_SHOW_KEYS = ["price", "points", "headshot", "logo"] as const;

/** One property's flyer, as the agent left it. Every field is optional: unset means "from the listing". */
export type FlyerEdits = {
  layout?: FlyerLayout;
  /** The photos to use, in order; the first is the large one. */
  photoIds?: string[];
  headline?: string;
  description?: string;
  points?: string[];
  show?: FlyerShow;
  /** "Saturday 14 June, 1 to 4 pm". Printed as an open house banner when present. */
  openHouseLine?: string;
  /** The listing's web address, printed as a QR code when present. */
  qrLink?: string;
  /** This flyer's own main colour, as "#rrggbb". Unset means the agent's colour from Personalize. */
  color?: string;
  textSize?: FlyerSize;
  photoSize?: FlyerSize;
  ribbon?: FlyerRibbon;
};

export function isFlyerLayout(value: unknown): value is FlyerLayout {
  return value === "custom" || (FLYER_LAYOUTS as readonly unknown[]).includes(value);
}

/** A web address a phone can open, or null. "samagent.com/12-palm" is given its https://. */
export function cleanLink(value: string | undefined): string | null {
  const text = value?.trim() ?? "";
  if (!text || /\s/.test(text) || text.length > FLYER_LINK_CHARS) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

const oneLine = (value: string | undefined, max: number) => value?.replace(/\s+/g, " ").trim().slice(0, max) || undefined;

/** Tidy what the editor sends before it is stored: trimmed, capped, and nothing empty kept. */
export function cleanFlyerEdits<T extends FlyerEdits>(edits: T): T {
  const points = edits.points?.map((point) => oneLine(point, FLYER_POINT_CHARS)).filter((point): point is string => Boolean(point)).slice(0, 8);
  const show = edits.show
    ? Object.fromEntries(FLYER_SHOW_KEYS.flatMap((key) => (typeof edits.show?.[key] === "boolean" ? [[key, edits.show[key]]] : [])))
    : {};
  return {
    ...edits,
    layout: isFlyerLayout(edits.layout) ? edits.layout : undefined,
    photoIds: edits.photoIds?.length ? [...new Set(edits.photoIds)].slice(0, FLYER_MAX_PHOTOS) : undefined,
    // An empty headline or description is a choice ("leave it off"), so "" is kept; undefined means "from the listing".
    headline: edits.headline === undefined ? undefined : (oneLine(edits.headline, FLYER_HEADLINE_CHARS) ?? ""),
    description: edits.description === undefined ? undefined : edits.description.trim().slice(0, FLYER_TEXT_MAX),
    points: edits.points === undefined ? undefined : points,
    show: Object.keys(show).length ? show : undefined,
    openHouseLine: oneLine(edits.openHouseLine, FLYER_LINE_CHARS),
    qrLink: cleanLink(edits.qrLink) ?? undefined,
    color: typeof edits.color === "string" && /^#[0-9a-f]{6}$/i.test(edits.color.trim()) ? edits.color.trim().toLowerCase() : undefined,
    textSize: isFlyerSize(edits.textSize) ? edits.textSize : undefined,
    photoSize: isFlyerSize(edits.photoSize) ? edits.photoSize : undefined,
    ribbon: isFlyerRibbon(edits.ribbon) ? edits.ribbon : undefined,
  };
}
