import { describe, expect, it } from "vitest";
import { coloursOfLogo } from "@/lib/logo-colors";

/** RGBA pixels: `count` of each colour, given as [r, g, b, alpha]. */
function pixels(...parts: [number[], number][]): number[] {
  return parts.flatMap(([rgba, count]) => Array.from({ length: count }, () => rgba).flat());
}

describe("the colours of a logo", () => {
  it("takes the main and second colour from a colourful logo, ignoring the see-through and white background", () => {
    const logo = pixels([[0, 0, 0, 0], 500], [[255, 255, 255, 255], 300], [[122, 31, 43, 255], 120], [[201, 162, 75, 255], 40]);
    expect(coloursOfLogo(logo)).toEqual({ main: "#7a1f2b", second: "#c9a24b" });
  });

  it("finds no colour in a black, white or grey logo", () => {
    expect(coloursOfLogo(pixels([[0, 0, 0, 0], 400], [[12, 12, 12, 255], 200], [[255, 255, 255, 255], 100], [[128, 128, 128, 255], 50]))).toBeNull();
  });

  it("leaves out the palest tints, and a second shade too close to the first", () => {
    const logo = pixels([[250, 244, 228, 255], 400], [[31, 58, 95, 255], 200], [[36, 64, 100, 255], 60]);
    expect(coloursOfLogo(logo)).toEqual({ main: "#1f3a5f", second: null });
  });
});
