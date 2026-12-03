import { describe, expect, it } from "vitest";
import { FLYER_DESCRIPTION_CHARS, flyerContent, flyerGaps } from "@/lib/flyer-content";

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
      agentLines: ["Sam Agent · Sample Realty", "239-555-0100 · sam@example.com", "License SL1"],
      fileName: "3609-Valle-Santa-Cir-flyer.pdf",
    });
  });

  it("leaves out whatever is not known instead of printing blanks", () => {
    const content = flyerContent({ address: "9 Bay St", beds: 1 }, null);
    expect(content).toMatchObject({ price: null, cityLine: "", facts: ["1 bed"], headline: "", description: "", points: [], agentLines: [] });
  });

  it("cuts a long description at the end of a sentence so it fits the page", () => {
    const long = "This sentence is about the home. ".repeat(60);
    const { description } = flyerContent({ address: "9 Bay St", description: long }, null);
    expect(description.length).toBeLessThanOrEqual(FLYER_DESCRIPTION_CHARS);
    expect(description.endsWith("home.")).toBe(true);
  });

  it("says what would make the flyer better", () => {
    expect(flyerGaps(FULL, 4, AGENT)).toEqual([]);
    expect(flyerGaps({ address: "9 Bay St" }, 0, { name: "Sam" })).toEqual([
      "photos", "the asking price", "an approved description", "beds and baths", "your phone number",
    ]);
  });
});
