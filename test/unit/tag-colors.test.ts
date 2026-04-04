import { describe, it, expect } from "vitest";
import { getTagColor, getTagBadgeClasses } from "../../src/lib/tag-colors";

describe("tag-colors:getTagColor", () => {
  it("should return the same color for the same tag name", () => {
    const colorA = getTagColor("buyer");
    const colorB = getTagColor("buyer");
    expect(colorA).toEqual(colorB);
  });

  it("should return consistent results across multiple calls", () => {
    const tags = ["buyer", "seller", "hot-lead", "past-client", "investor"];
    for (const tag of tags) {
      const first = getTagColor(tag);
      const second = getTagColor(tag);
      expect(first).toEqual(second);
    }
  });

  it("should return different colors for sufficiently different tags", () => {
    // Not guaranteed for any pair, but statistically likely for a large enough set
    const colors = new Set<string>();
    const tags = [
      "buyer",
      "seller",
      "investor",
      "referral",
      "vip",
      "cold-lead",
      "hot-lead",
      "relocation",
      "first-time",
      "luxury",
    ];
    for (const tag of tags) {
      colors.add(JSON.stringify(getTagColor(tag)));
    }
    // With 10 tags and 17 palette entries, we should get at least 2 distinct colors
    expect(colors.size).toBeGreaterThan(1);
  });

  it("should return an object with bg, text, and border properties", () => {
    const color = getTagColor("test-tag");
    expect(color).toHaveProperty("bg");
    expect(color).toHaveProperty("text");
    expect(color).toHaveProperty("border");
    expect(color.bg).toMatch(/^bg-/);
    expect(color.text).toMatch(/^text-/);
    expect(color.border).toMatch(/^border-/);
  });
});

describe("tag-colors:getTagBadgeClasses", () => {
  it("should return a string containing bg, text, and border classes", () => {
    const classes = getTagBadgeClasses("buyer");
    expect(classes).toContain("bg-");
    expect(classes).toContain("text-");
    expect(classes).toContain("border");
  });
});
