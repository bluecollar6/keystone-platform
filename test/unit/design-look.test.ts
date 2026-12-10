import { describe, expect, it } from "vitest";
import { LOOK_FONTS, cssFont } from "@/lib/look-fonts";
import { pictureColors, sharedColors } from "@/lib/look-palette";
import { picturePostContent, picturePostGaps } from "@/lib/picture-post";
import { FONT_STYLES, inkOn, lookOf, readableOnWhite } from "../../convex/lib/look";
import { existsSync } from "node:fs";
import path from "node:path";

const HOME = { address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", listPrice: 389000, beds: 3, baths: 2.5, sqft: 1712 };
const AGENT = { name: "Sam Agent", phone: "239-555-0100", brokerageName: "Sample Realty" };

/** RGBA pixels: `[colour, how many]` pairs. */
function pixels(...runs: [[number, number, number], number][]): number[] {
  return runs.flatMap(([[r, g, b], count]) => Array.from({ length: count }, () => [r, g, b, 255]).flat());
}

describe("the look", () => {
  it("is always complete, whatever was saved", () => {
    expect(lookOf(null)).toEqual({ accentColor: "#17403a", secondColor: "#17403a", fontStyle: "clean", postLayout: "band" });
    expect(lookOf({ accentColor: "#1F3A5F", secondColor: "gold", fontStyle: "comic", postLayout: "frame" })).toEqual({
      accentColor: "#1f3a5f", secondColor: "#1f3a5f", fontStyle: "clean", postLayout: "frame",
    });
  });

  it("picks words that can be read on a colour, and darkens a pale colour for words on white", () => {
    expect(inkOn("#111111")).toBe("#ffffff");
    expect(inkOn("#f2d36b")).toBe("#16211f");
    expect(readableOnWhite("#1f3a5f")).toBe("#1f3a5f");
    expect(inkOn(readableOnWhite("#f2d36b"))).toBe("#ffffff");
  });

  it("has lettering for every font style, and every font file it names is in the site", () => {
    for (const style of FONT_STYLES) {
      const fonts = LOOK_FONTS[style];
      for (const face of [fonts.heading, fonts.body, fonts.bodyBold]) {
        if (face.file) expect(existsSync(path.join(process.cwd(), "public", face.file))).toBe(true);
        else expect(face.pdfBuiltIn).toBeTruthy();
      }
    }
    expect(cssFont(LOOK_FONTS.elegant.heading, 40)).toBe('700 40px "EV Playfair", Georgia, "Times New Roman", Times, serif');
  });
});

describe("what goes on a picture post", () => {
  it("shows the asking price on a just-listed picture, with the agent and brokerage", () => {
    const content = picturePostContent(HOME, AGENT, "just_listed");
    expect(content).toMatchObject({
      label: "Just listed",
      address: "3609 Valle Santa Cir",
      sub: "Cape Coral, FL · 3 bed · 2.5 bath · 1,712 sq ft",
      big: "$389,000",
      small: null,
      agentName: "Sam Agent",
      agentLines: ["Sample Realty", "(239) 555-0100"],
    });
    expect(content.fileName("tall")).toBe("3609-Valle-Santa-Cir-just-listed-tall.png");
  });

  it("E-b: prints a US phone as (239) 555-0100 whatever way it was typed, and any other number as typed", () => {
    const lines = (phone: string) => picturePostContent(HOME, { ...AGENT, phone }, "just_listed").agentLines;
    expect(lines("+12395550100")).toEqual(["Sample Realty", "(239) 555-0100"]);
    expect(lines(" 2395550100 ")).toEqual(["Sample Realty", "(239) 555-0100"]);
    expect(lines("+44 20 7946 0958")).toEqual(["Sample Realty", "+44 20 7946 0958"]);
    expect(lines("")).toEqual(["Sample Realty"]);
  });

  it("puts the open house day and time under the price", () => {
    expect(picturePostContent(HOME, AGENT, "open_house", "  Saturday 14 June,\n1 to 4 pm ")).toMatchObject({
      label: "Open house", big: "$389,000", small: "Saturday 14 June, 1 to 4 pm",
    });
  });

  it("never shows the old asking price once it has changed, gone under contract or sold", () => {
    expect(picturePostContent(HOME, AGENT, "price_change", "Now $379,000")).toMatchObject({ label: "New price", big: "Now $379,000", small: null });
    expect(picturePostContent(HOME, AGENT, "under_contract")).toMatchObject({ big: null, small: null });
    expect(picturePostContent(HOME, AGENT, "sold", "Thank you to my sellers")).toMatchObject({ big: null, small: "Thank you to my sellers" });
  });

  it("follows the choice to hide the price, and leaves out what is not known", () => {
    expect(picturePostContent(HOME, { ...AGENT, flyerShowPrice: false }, "just_listed").big).toBeNull();
    expect(picturePostContent({ address: "9 Bay St" }, null, "just_listed")).toMatchObject({ sub: "", big: null, agentName: "", agentLines: [] });
  });

  it("says what would make the picture better (a missing brokerage name stops the download instead, A24)", () => {
    expect(picturePostGaps(3, AGENT)).toEqual([]);
    expect(picturePostGaps(0, { name: "Sam" })).toEqual([
      "a photo", "your phone number (add it in Personalize)",
    ]);
  });
});

describe("measuring the colours of old posts", () => {
  const navy: [number, number, number] = [31, 58, 95];
  const gold: [number, number, number] = [201, 162, 75];

  it("ignores white, black and grey, and anything that covers very little", () => {
    const found = pictureColors(pixels([[255, 255, 255], 500], [[0, 0, 0], 200], [[128, 128, 128], 200], [navy, 99], [[200, 30, 30], 1]));
    expect([...found.values()]).toHaveLength(1);
    expect(sharedColors([found])).toEqual(["#1f3a5f"]);
  });

  it("ranks colours seen in most pictures first, and drops colours seen in only one", () => {
    const first = pictureColors(pixels([navy, 300], [gold, 100], [[60, 160, 60], 600]));
    const second = pictureColors(pixels([navy, 300], [gold, 100], [[90, 150, 220], 600]));
    const third = pictureColors(pixels([navy, 400], [[220, 120, 60], 600]));
    // The grass, sky and sunset each fill most of one picture, but only the brand colours repeat.
    expect(sharedColors([first, second, third])).toEqual(["#1f3a5f", "#c9a24b"]);
  });
});
