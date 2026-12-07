import { loadBitmap } from "@/lib/design-image";
import { pictureColors, sharedColors } from "@/lib/look-palette";
import { luminance } from "../../convex/lib/look";

/**
 * The main and second colour of an agent's logo, measured in the browser with
 * the same colour counting "Match the look of your old posts" uses. Free, and
 * nothing leaves the browser.
 */

export type LogoColours = { main: string; second: string | null };

const distance = (a: string, b: string) => {
  const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const [x, y] = [parts(a), parts(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

/**
 * The colours of a logo from its RGBA pixels. See-through, white, black and
 * grey pixels are not counted (that is how the colour counting works), and the
 * palest tints are left out too. The second colour must look clearly
 * different from the first. Null when the logo has no colour at all.
 */
export function coloursOfLogo(pixels: Uint8ClampedArray | number[]): LogoColours | null {
  const found = sharedColors([pictureColors(pixels)], 8).filter((hex) => luminance(hex) <= 0.8);
  const main = found[0];
  if (!main) return null;
  return { main, second: found.find((hex) => distance(hex, main) >= 60) ?? null };
}

/** Measure the logo at a stored address. "unreadable" when the picture could not be loaded or drawn. */
export async function measureLogoColours(url: string): Promise<LogoColours | null | "unreadable"> {
  const bitmap = await loadBitmap(url);
  if (!bitmap || typeof document === "undefined") return "unreadable";
  try {
    // A small copy is plenty for counting colours, and keeps it quick.
    const scale = Math.min(1, 128 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "unreadable";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return coloursOfLogo(context.getImageData(0, 0, canvas.width, canvas.height).data);
  } catch {
    return "unreadable";
  } finally {
    bitmap.close();
  }
}
