import { describe, expect, it } from "vitest";
import { flyerContent, flyerGaps } from "@/lib/flyer-content";
import { checkAd } from "../../convex/lib/adCheck";
import { FLYER_LAYOUTS, FLYER_LAYOUT_SPECS, FLYER_MAX_PHOTOS, cleanFlyerEdits, cleanLink, flyerDescriptionRoom } from "../../convex/lib/flyer";

const HOME = {
  address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", listPrice: 389000, beds: 3, baths: 2.5, sqft: 1712, yearBuilt: 2006,
  headline: "Listing headline", description: "Listing words about the home. ".repeat(60), sellingPoints: ["a", "b", "c", "d", "e", "f", "g", "h"],
};
const AGENT = { name: "Sam Agent", phone: "239-555-0100", brokerageName: "Sample Realty" };
const check = (text: string, facts = HOME) => checkAd({ texts: [text], facts, brokerageName: "Sample Realty" });

describe("a flyer the agent has edited", () => {
  it("uses the agent's words, layout and switches in place of the listing's", () => {
    const content = flyerContent(HOME, AGENT, {
      layout: "showcase", headline: "My headline", description: "My words.", points: ["Dock", "Lanai"],
      show: { price: false, headshot: false }, openHouseLine: " Saturday 1 to 4 pm ", qrLink: "samagent.com/x",
    });
    expect(content).toMatchObject({
      layout: "showcase", photoCount: 1, headline: "My headline", description: "My words.", points: ["Dock", "Lanai"],
      price: null, showHeadshot: false, showLogo: true, openHouseLine: "Saturday 1 to 4 pm", qrLink: "https://samagent.com/x", descriptionCut: false,
    });
  });

  it("holds what each layout has room for, and says when the description was cut", () => {
    for (const layout of FLYER_LAYOUTS) {
      const spec = FLYER_LAYOUT_SPECS[layout];
      const content = flyerContent(HOME, AGENT, { layout });
      expect(content.description.length).toBeLessThanOrEqual(spec.descriptionChars);
      expect(content.points).toHaveLength(Math.min(spec.points, 8));
      expect(content.photoCount).toBe(spec.photos);
      expect(spec.photos).toBeLessThanOrEqual(FLYER_MAX_PHOTOS);
      expect(content.descriptionCut).toBe(true);
    }
    expect(flyerContent({ ...HOME, description: "Short." }, AGENT, { layout: "gallery" }).descriptionCut).toBe(false);
  });

  it("starts from the agent's usual flyer, and this flyer's own choice wins", () => {
    const usual = { ...AGENT, flyerLayout: "story", flyerShowDefaults: { points: false, logo: false } };
    expect(flyerContent(HOME, usual)).toMatchObject({ layout: "story", points: [], showLogo: false, showHeadshot: true });
    expect(flyerContent(HOME, usual, { layout: "classic", show: { points: true } })).toMatchObject({ layout: "classic", showLogo: false });
    expect(flyerContent(HOME, usual, { show: { points: true } }).points.length).toBeGreaterThan(0);
    // A layout that does not exist never reaches the page.
    expect(flyerContent(HOME, { ...AGENT, flyerLayout: "poster" }).layout).toBe("classic");
  });

  it("takes this flyer's own colour, sizes and photo label, and larger sizes leave room for less description", () => {
    expect(flyerContent(HOME, AGENT)).toMatchObject({ textScale: 1, photoScale: 1, ribbon: "" });
    const own = flyerContent(HOME, { ...AGENT, accentColor: "#17403a" }, { color: "#7a1f2b", textSize: "large", photoSize: "small", ribbon: "price_change" });
    expect(own).toMatchObject({ accentColor: "#7a1f2b", textScale: 1.14, photoScale: 0.84, ribbon: "NEW PRICE" });
    expect(flyerContent(HOME, AGENT, { color: "red" }).accentColor).toBe(flyerContent(HOME, AGENT).accentColor);
    // The agent's usual sizes are the start; this flyer's own choice wins.
    const usual = { ...AGENT, flyerTextSize: "small", flyerPhotoSize: "large" };
    expect(flyerContent(HOME, usual)).toMatchObject({ textScale: 0.9, photoScale: 1.14 });
    expect(flyerContent(HOME, usual, { photoSize: "medium" })).toMatchObject({ textScale: 0.9, photoScale: 1 });
    for (const layout of FLYER_LAYOUTS) {
      expect(flyerDescriptionRoom(layout, "large", "large")).toBeLessThan(flyerDescriptionRoom(layout));
      expect(flyerDescriptionRoom(layout, "small", "small")).toBeGreaterThan(flyerDescriptionRoom(layout));
      expect(flyerContent(HOME, AGENT, { layout, textSize: "large", photoSize: "large" }).description.length).toBeLessThanOrEqual(flyerDescriptionRoom(layout, "large", "large"));
    }
  });

  it("an emptied headline stays empty, and a description typed on the flyer counts as having one", () => {
    expect(flyerContent(HOME, AGENT, { headline: "" }).headline).toBe("");
    expect(flyerGaps({ address: "9 Bay St", beds: 1, baths: 1, listPrice: 1 }, 2, AGENT, { description: "Typed here." })).toEqual([]);
    expect(flyerGaps({ address: "9 Bay St", beds: 1, baths: 1 }, 2, AGENT, { show: { price: false }, description: "x" })).toEqual([]);
  });

  it("tidies what is saved and only keeps a real web address", () => {
    expect(cleanLink("samagent.com/12-palm")).toBe("https://samagent.com/12-palm");
    expect(cleanLink("http://x.co/a")).toBe("http://x.co/a");
    for (const bad of ["", "not a link", "localhost", "ftp//x", undefined]) expect(cleanLink(bad)).toBeNull();
    expect(cleanFlyerEdits({ layout: "poster" as never, points: [" a ", ""], show: {}, headline: undefined })).toEqual({
      layout: undefined, photoIds: undefined, headline: undefined, description: undefined, points: ["a"], show: undefined, openHouseLine: undefined, qrLink: undefined,
      color: undefined, textSize: undefined, photoSize: undefined, ribbon: undefined,
    });
    expect(cleanFlyerEdits({ color: " #7A1F2B ", textSize: "huge" as never, photoSize: "small", ribbon: "sold" })).toMatchObject({
      color: "#7a1f2b", textSize: undefined, photoSize: "small", ribbon: "sold",
    });
  });
});

describe("the wording check", () => {
  it("finds nothing in plain words about the property", () => {
    expect(check("A three-bedroom home with 2.5 baths and 1,712 sq ft on a quiet street. Built in 2006. Offered at $389,000. HOA is $120 a month. Close to the beach and a jogging trail.")).toEqual([]);
    // "2 bathrooms" and a rounded size are fair ways to describe 2.5 baths and 1,712 square feet.
    expect(check("3 bedrooms, 2 bathrooms, about 1,700 square feet.")).toEqual([]);
  });

  it("stops an advert with no brokerage name", () => {
    expect(checkAd({ texts: ["A home."], facts: HOME, brokerageName: " " })).toMatchObject([{ kind: "brokerage", level: "stop" }]);
  });

  it("flags words about who the home suits or who lives nearby, with the reason", () => {
    const cases = [
      "Perfect for a young family", "Ideal for retirees", "Great for empty nesters", "No children", "Adults only building",
      "A family-friendly neighborhood", "In a safe neighbourhood", "An exclusive community", "Walking distance to the church",
      "A Christian community", "Able-bodied buyers", "Hispanic neighborhood", "A real man cave", "Bachelor pad",
    ];
    for (const text of cases) {
      const flags = check(text);
      expect(flags.length, text).toBeGreaterThan(0);
      expect(flags[0]).toMatchObject({ kind: "fair_housing", level: "look", why: expect.any(String) });
      expect(text.toLowerCase()).toContain(flags[0].found.toLowerCase());
    }
  });

  it("does not trip over ordinary property words", () => {
    for (const text of ["Family room with a fireplace", "Single family home", "Master bedroom suite", "Walk to the temple of shopping? No: walk to shops", "White cabinets and black counters", "A private pool", "Senior center nearby is 2 miles"]) {
      expect(check(text).filter((flag) => flag.kind === "fair_housing"), text).toEqual([]);
    }
  });

  it("flags numbers that disagree with the property's record", () => {
    expect(check("A four bedroom home")[0]).toMatchObject({ kind: "fact", found: "four bedroom", why: expect.stringContaining("record says 3") });
    expect(check("with 4 baths")[0]).toMatchObject({ kind: "fact", why: expect.stringContaining("2.5") });
    expect(check("2,400 square feet of living space")[0]).toMatchObject({ kind: "fact", why: expect.stringContaining("1,712") });
    expect(check("Built in 2019 and offered at $399,000").map((flag) => flag.found)).toEqual(["Built in 2019", "$399,000"]);
    expect(check("Now $1.2 million")[0]).toMatchObject({ kind: "fact", found: "$1.2 million" });
    // With nothing on record there is nothing to disagree with.
    expect(checkAd({ texts: ["A four bedroom home for $1"], facts: {}, brokerageName: "X" })).toEqual([]);
  });

  it("lists the same finding once however many pieces repeat it", () => {
    expect(checkAd({ texts: ["Perfect for families", "perfect for families", undefined], facts: {}, brokerageName: "X" })).toHaveLength(1);
  });
});
