import { describe, expect, it } from "vitest";
import { flyerContent, flyerLayoutOf, flyerSpecOf } from "@/lib/flyer-content";
import { cleanFlyerCopy, copyDescriptionRoom, copyPhotoCount, copyPointsRoom } from "../../convex/lib/flyerCopy";

const block = (kind: string, x: number, y: number, w: number, h: number, more: Record<string, unknown> = {}) => ({
  kind, x, y, w, h, color: "dark", align: "left", size: 0, ...more,
});
const COPY = {
  accentColor: "#5B2333", secondColor: "#D9B26F", fontStyle: "elegant", summary: "  Your flyer has   a column.  ",
  blocks: [
    block("panel", 0, 0, 0.36, 1, { color: "accent" }),
    block("photo", 0.36, 0, 0.64, 0.42),
    block("photo", 0.36, 0.43, 0.3, 0.15),
    block("address", 0.04, 0.1, 0.28, 0.14, { color: "white", size: 22 }),
    block("points", 0.04, 0.44, 0.28, 0.2, { color: "white", size: 10 }),
    block("description", 0.4, 0.6, 0.56, 0.2, { size: 10.5 }),
    block("agent", 0.04, 0.8, 0.29, 0.1, { color: "white", size: 11 }),
  ],
};
const HOME = {
  address: "3609 Valle Santa Cir", city: "Cape Coral", listPrice: 389000, beds: 3, baths: 2,
  headline: "Canal-front pool home", description: "A bright home on a wide canal. ".repeat(60), sellingPoints: ["a", "b", "c", "d", "e", "f", "g", "h"],
};
const AGENT = { name: "Sam Agent", brokerageName: "Sample Realty", accentColor: "#17403a", fontStyle: "clean" };

describe("a layout copied from an agent's own flyer", () => {
  it("is tidied: colours lower-cased, numbers in range, one of each piece, and no more photos than a flyer holds", () => {
    const copy = cleanFlyerCopy({
      ...COPY,
      blocks: [
        ...COPY.blocks,
        block("address", 0.5, 0.5, 0.2, 0.1, { size: 20 }),
        block("price", -1, 2, 9, 9, { size: 500, color: "purple", align: "justify" }),
        block("sticker", 0, 0, 1, 1),
        ...Array.from({ length: 10 }, () => block("photo", 0, 0, 0.1, 0.1)),
        null,
      ],
    })!;
    expect(copy).toMatchObject({ accentColor: "#5b2333", secondColor: "#d9b26f", fontStyle: "elegant", summary: "Your flyer has a column." });
    expect(copy.blocks.filter((item) => item.kind === "address")).toHaveLength(1);
    expect(copyPhotoCount(copy)).toBe(7);
    expect(copy.blocks.some((item) => (item.kind as string) === "sticker")).toBe(false);
    const price = copy.blocks.find((item) => item.kind === "price")!;
    expect(price).toMatchObject({ x: 0, y: 0.97, color: "dark", align: "left", size: 44 });
    for (const item of copy.blocks) {
      expect(item.x + item.w).toBeLessThanOrEqual(1.001);
      expect(item.y + item.h).toBeLessThanOrEqual(1.001);
    }
  });

  it("is refused without a photo, the address or the agent's details, or without a real colour", () => {
    for (const missing of ["photo", "address", "agent"]) {
      expect(cleanFlyerCopy({ ...COPY, blocks: COPY.blocks.filter((item) => item.kind !== missing) }), missing).toBeNull();
    }
    expect(cleanFlyerCopy({ ...COPY, accentColor: "wine" })).toBeNull();
    for (const bad of [null, "x", {}, { blocks: "none" }]) expect(cleanFlyerCopy(bad)).toBeNull();
    // An unknown lettering style falls back to a plain one; a second colour the same as the first is dropped.
    expect(cleanFlyerCopy({ ...COPY, fontStyle: "gothic", secondColor: "#5b2333" })).toMatchObject({ fontStyle: "clean", secondColor: undefined });
  });

  it("works out how much description and how many bullet points fit its boxes, less when the words are larger", () => {
    const copy = cleanFlyerCopy(COPY)!;
    expect(copyDescriptionRoom(copy)).toBeGreaterThan(300);
    expect(copyDescriptionRoom(copy, 1.14)).toBeLessThan(copyDescriptionRoom(copy));
    expect(copyPointsRoom(copy)).toBeGreaterThanOrEqual(6);
    const bare = cleanFlyerCopy({ ...COPY, blocks: COPY.blocks.filter((item) => !["description", "points"].includes(item.kind)) })!;
    expect(copyDescriptionRoom(bare)).toBe(0);
    expect(copyPointsRoom(bare)).toBe(0);
  });

  it("draws a flyer in the copied layout with its colours and lettering, holding only what its boxes have room for", () => {
    const agent = { ...AGENT, flyerCopy: COPY, flyerLayout: "custom" };
    const content = flyerContent(HOME, agent);
    expect(content).toMatchObject({ layout: "custom", photoCount: 2, accentColor: "#5b2333", secondColor: "#d9b26f", fontStyle: "elegant", descriptionCut: true });
    expect(content.copy?.blocks).toHaveLength(7);
    expect(content.description.length).toBeLessThanOrEqual(copyDescriptionRoom(content.copy!));
    expect(content.points.length).toBe(copyPointsRoom(content.copy!));
    expect(flyerSpecOf(agent)).toMatchObject({ name: "My flyer", photos: 2 });
    // This flyer's own colour still wins, and a ready-made design can still be chosen for one flyer.
    expect(flyerContent(HOME, agent, { color: "#1f3a5f" }).accentColor).toBe("#1f3a5f");
    expect(flyerContent(HOME, agent, { layout: "showcase" })).toMatchObject({ layout: "showcase", copy: null, accentColor: "#17403a", fontStyle: "clean" });
  });

  it("leaves the description out, without calling it cut, when the layout has no place for one", () => {
    const bare = { ...COPY, blocks: COPY.blocks.filter((item) => item.kind !== "description") };
    expect(flyerContent(HOME, { ...AGENT, flyerCopy: bare }, { layout: "custom" })).toMatchObject({ description: "", descriptionCut: false });
  });

  it("falls back to a ready-made design when there is no copied layout, or it is not usable", () => {
    expect(flyerLayoutOf({ ...AGENT, flyerLayout: "custom" })).toBe("classic");
    expect(flyerLayoutOf(AGENT, { layout: "custom" })).toBe("classic");
    expect(flyerContent(HOME, { ...AGENT, flyerCopy: { blocks: [] } }, { layout: "custom" })).toMatchObject({ layout: "classic", copy: null });
  });
});
