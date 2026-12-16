import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * The edge of a box people type in can be seen: at least 3 to 1 against the page and a card (WCAG 1.4.11), in a colour
 * of the Heritage palette, the same in DESIGN.md. A disabled box keeps its pale fill: it does not darken with the edge.
 */

const root = join(__dirname, "../..");
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const token = (name: string) => {
  const found = css.match(new RegExp(`(?:^|[\\s;])--${name}:\\s*(#[0-9a-fA-F]{6})`, "m"));
  if (!found) throw new Error(`--${name} not found`);
  return found[1].toLowerCase();
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

it("a box's edge is at least 3 to 1 on the page and on a card", () => {
  for (const background of [token("background"), token("card")]) {
    expect(contrast(token("input"), background)).toBeGreaterThanOrEqual(3);
  }
});

it("it is a colour already in the palette, and DESIGN.md says the same one", () => {
  expect(token("color-outline")).toBe(token("input"));
  const design = readFileSync(join(root, "DESIGN.md"), "utf8");
  expect(design).toMatch(new RegExp(`^\\s*input: "${token("input")}"`, "im"));
});

it("a disabled box is filled with sand, not with the darker edge colour", () => {
  for (const file of ["input.tsx", "textarea.tsx", "input-group.tsx"]) {
    const source = readFileSync(join(root, "src/components/ui", file), "utf8");
    expect(source, file).toMatch(/(?<![\w:-])(?:has-)?disabled:bg-sand/);
  }
  // Nor anything else in light: only the dark look (not used) fills with it.
  for (const file of ["input.tsx", "textarea.tsx", "input-group.tsx", "select.tsx", "native-select.tsx", "checkbox.tsx", "radio-group.tsx", "button.tsx"]) {
    const source = readFileSync(join(root, "src/components/ui", file), "utf8");
    expect(source, file).not.toMatch(/(?<![\w:-])(?!dark:)(?:[a-z-]+:)*bg-input/);
  }
});
