/**
 * The agent's look: the colours, fonts and picture layout chosen once in
 * Personalize and followed by everything Estate Vision makes for them.
 *
 * Pure data and pure functions, shared by the server (saving, the assistant)
 * and the browser (the Design section, flyers, picture posts).
 */

export const DEFAULT_ACCENT = "#17403a";

export const FONT_STYLES = ["clean", "classic", "elegant", "modern", "bold"] as const;
export type FontStyle = (typeof FONT_STYLES)[number];
export const DEFAULT_FONT_STYLE: FontStyle = "clean";

export const FONT_STYLE_LABELS: Record<FontStyle, { name: string; blurb: string }> = {
  clean: { name: "Clean", blurb: "Simple and easy to read" },
  classic: { name: "Classic", blurb: "Traditional, like a newspaper" },
  elegant: { name: "Elegant", blurb: "Graceful headings, for high-end homes" },
  modern: { name: "Modern", blurb: "Round and friendly" },
  bold: { name: "Bold", blurb: "Tall capital headings that stand out" },
};

export const POST_LAYOUTS = ["band", "overlay", "frame"] as const;
export type PostLayout = (typeof POST_LAYOUTS)[number];
export const DEFAULT_POST_LAYOUT: PostLayout = "band";

export const POST_LAYOUT_LABELS: Record<PostLayout, { name: string; blurb: string }> = {
  band: { name: "Colour band", blurb: "The photo on top, your colour underneath with the words" },
  overlay: { name: "Full photo", blurb: "The photo fills the picture, the words sit on it" },
  frame: { name: "Framed", blurb: "The photo inside a border of your colour" },
};

export const MAX_DESIGN_IMAGE_BYTES = 5 * 1024 * 1024;
/** Old posts the assistant looks at to learn a look. Fewer than the minimum is not enough to see a pattern. */
export const LOOK_MIN_POSTS = 3;
export const LOOK_MAX_POSTS = 10;
export const LOOK_POST_MAX_BYTES = 1024 * 1024;
/** What learning the look costs, rounded up, shown before any spend. Ten small pictures and a short answer. */
export const LOOK_ESTIMATE_USD = 0.15;
export const LOOKS_PER_HOUR = 5;

export function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** How light a colour looks, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or near-black, whichever can be read on this colour. */
export function inkOn(hex: string): "#ffffff" | "#16211f" {
  return luminance(hex) > 0.45 ? "#16211f" : "#ffffff";
}

/**
 * A colour that words can be printed in on white paper. A pale brand colour
 * (a soft gold, a light blue) is darkened until it can be read.
 */
export function readableOnWhite(hex: string): string {
  let [r, g, b] = channels(hex);
  let out = hex.toLowerCase();
  for (let step = 0; step < 12 && luminance(out) > 0.3; step++) {
    [r, g, b] = [r, g, b].map((value) => Math.round(value * 0.85));
    out = `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
  }
  return out;
}

export type Look = {
  accentColor: string;
  /** A second colour for small touches: the label on a picture, a rule on the flyer. */
  secondColor: string;
  fontStyle: FontStyle;
  postLayout: PostLayout;
};

/** Fill in whatever is missing or malformed, so drawing code never has to check. */
export function lookOf(saved: {
  accentColor?: string | null;
  secondColor?: string | null;
  fontStyle?: string | null;
  postLayout?: string | null;
} | null | undefined): Look {
  const accentColor = isHex(saved?.accentColor) ? saved.accentColor.toLowerCase() : DEFAULT_ACCENT;
  return {
    accentColor,
    secondColor: isHex(saved?.secondColor) ? saved.secondColor.toLowerCase() : accentColor,
    fontStyle: (FONT_STYLES as readonly string[]).includes(saved?.fontStyle ?? "")
      ? (saved?.fontStyle as FontStyle)
      : DEFAULT_FONT_STYLE,
    postLayout: (POST_LAYOUTS as readonly string[]).includes(saved?.postLayout ?? "")
      ? (saved?.postLayout as PostLayout)
      : DEFAULT_POST_LAYOUT,
  };
}
