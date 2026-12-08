import { describe, expect, it } from "vitest";
import { FLYER_DESCRIPTION_CHARS, flyerContent, flyerGaps, agentLinesOf } from "@/lib/flyer-content";

const FULL = {
  address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909",
  listPrice: 389000, beds: 3, baths: 2.5, sqft: 1712, yearBuilt: 2006, propertyType: "Single family",
  headline: "Bright home", description: "A fine home.", sellingPoints: ["Lanai", " ", "a", "b", "c", "d", "e", "f"],
};
const AGENT = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty", licenseNumber: "SL1" };

describe("what goes on a property flyer", () => {
  it("lays out the price, facts, copy and agent from a complete property", () => {
    expect(flyerContent(FULL, AGENT)).toEqual({
      price: "$389,000",
      address: "3609 Valle Santa Cir",
      cityLine: "Cape Coral, FL 33909",
      facts: ["3 beds", "2.5 baths", "1,712 sq ft", "Built 2006", "Single family"],
      headline: "Bright home",
      description: "A fine home.",
      points: ["Lanai", "a", "b", "c", "d", "e"],
      agentLines: ["Sam Agent · Sample Realty", "(239) 555-0100 · sam@example.com", "License SL1"],
      smallPrint: "",
      accentColor: "#17403a",
      secondColor: "#17403a",
      textColor: "#17403a",
      fontStyle: "clean",
      layout: "classic",
      photoCount: 4,
      showHeadshot: true,
      showLogo: true,
      openHouseLine: "",
      qrLink: "",
      descriptionCut: false,
      textScale: 1,
      photoScale: 1,
      ribbon: "",
      copy: null,
      fileName: "3609-Valle-Santa-Cir-flyer.pdf",
    });
  });

  it("leaves out whatever is not known instead of printing blanks", () => {
    const content = flyerContent({ address: "9 Bay St", beds: 1 }, null);
    expect(content).toMatchObject({ price: null, cityLine: "", facts: ["1 bed"], headline: "", description: "", points: [], agentLines: [] });
  });

  it("prints the title, office phone and office address when the agent has them, each on a line that stays short", () => {
    const agent = { name: "Derek Williamson", title: "Listing Agent", brokerageName: "Pacific Real Estate Solutions", phone: "(206) 555-4455", website: "https://www.pacrealsolutions.com/", licenseNumber: "SL1" };
    // Without an office phone the contact details stay on one line, as before.
    expect(agentLinesOf(agent)).toEqual([
      "Derek Williamson, Listing Agent · Pacific Real Estate Solutions",
      "(206) 555-4455 · www.pacrealsolutions.com",
      "License SL1",
    ]);
    expect(agentLinesOf({ ...agent, officePhone: "(206) 555-5232", officeAddress: " 8800 Waterfront Dr, Suite 100, Seattle, WA 98109 " })).toEqual([
      "Derek Williamson, Listing Agent · Pacific Real Estate Solutions",
      "(206) 555-4455 · Office (206) 555-5232",
      "www.pacrealsolutions.com",
      "8800 Waterfront Dr, Suite 100, Seattle, WA 98109",
      "License SL1",
    ]);
    expect(agentLinesOf(null)).toEqual([]);
  });

  it("A7: prints a US phone as (201) 555-0102 however it was typed, the office phone too; anything else as typed; never changes what is saved", () => {
    const line = (phone: string, officePhone?: string) => agentLinesOf({ phone, officePhone })[0];
    expect(line("+12015550102")).toBe("(201) 555-0102");
    expect(line("2015550102")).toBe("(201) 555-0102");
    expect(line(" 1 201 555 0102 ")).toBe("(201) 555-0102");
    expect(line("201.555.0102")).toBe("(201) 555-0102");
    expect(line("+12015550102", "+1 (239) 555-0199")).toBe("(201) 555-0102 · Office (239) 555-0199");
    // Another country, a short number, an extension: as typed.
    expect(line("+44 20 7946 0958")).toBe("+44 20 7946 0958");
    expect(line("555-0102")).toBe("555-0102");
    expect(line("239-555-0100 ext 12")).toBe("239-555-0100 ext 12");
    // The flyer gets the same lines, and the agent passed in is left as it was.
    const agent = { ...AGENT, phone: "+12015550102" };
    expect(flyerContent(FULL, agent).agentLines[1]).toBe("(201) 555-0102 · sam@example.com");
    expect(agent.phone).toBe("+12015550102");
  });

  it("cuts a long description at the end of a sentence so it fits the page", () => {
    const long = "This sentence is about the home. ".repeat(60);
    const { description } = flyerContent({ address: "9 Bay St", description: long }, null);
    expect(description.length).toBeLessThanOrEqual(FLYER_DESCRIPTION_CHARS);
    expect(description.endsWith("home.")).toBe(true);
  });

  it("follows the agent's Personalize choices: colour, website, small print and hiding the price", () => {
    const content = flyerContent(FULL, {
      ...AGENT, website: "https://samagent.com/", accentColor: "#1f3a5f", flyerShowPrice: false, flyerSmallPrint: " Equal Housing Opportunity. ",
    });
    expect(content).toMatchObject({ price: null, accentColor: "#1f3a5f", smallPrint: "Equal Housing Opportunity." });
    expect(content.agentLines[1]).toBe("(239) 555-0100 · sam@example.com · samagent.com");
    // A colour that is not a colour never reaches the PDF.
    expect(flyerContent(FULL, { accentColor: "red" }).accentColor).toBe("#17403a");
    // The look from the Design section reaches the flyer, and a pale colour is darkened for words on white.
    const pale = flyerContent(FULL, { accentColor: "#F2D36B", secondColor: "#1F3A5F", fontStyle: "elegant" });
    expect(pale).toMatchObject({ accentColor: "#f2d36b", secondColor: "#1f3a5f", fontStyle: "elegant" });
    expect(pale.textColor).not.toBe("#f2d36b");
    expect(flyerContent(FULL, { fontStyle: "comic" }).fontStyle).toBe("clean");
    // Hiding the price is a choice, so it is not reported as missing.
    expect(flyerGaps({ address: "9 Bay St", beds: 1, baths: 1, description: "D" }, 2, { phone: "1", flyerShowPrice: false })).toEqual([]);
  });

  it("says what would make the flyer better", () => {
    expect(flyerGaps(FULL, 4, AGENT)).toEqual([]);
    expect(flyerGaps({ address: "9 Bay St" }, 0, { name: "Sam" })).toEqual([
      "photos", "the asking price", "a description", "beds and baths", "your phone number (add it in Personalize)",
    ]);
  });
});
