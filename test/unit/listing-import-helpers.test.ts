import { describe, expect, it, vi } from "vitest";
import { isLink, parseListingLink } from "@/lib/listing-link";
import { factsFromSavedPage, fetchPhotos, isSavedPage, photosFromSavedPage, photoUrlsFromHtml } from "@/lib/listing-photos";

describe("reading an address out of a pasted listing link", () => {
  it("reads Zillow links, including the one that was saved as an address by mistake", () => {
    expect(
      parseListingLink("https://www.zillow.com/homedetails/3609-Valle-Santa-Cir-Cape-Coral-FL-33909/103186753_zpid/?utm_source=nativeshare_activation_v1"),
    ).toEqual({ address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", site: "Zillow" });
    expect(parseListingLink("https://www.zillow.com/homedetails/1827-SE-11th-Ter-Cape-Coral-FL-33990/1_zpid/")).toMatchObject({
      address: "1827 SE 11th Ter", city: "Cape Coral",
    });
    expect(parseListingLink("https://www.zillow.com/homedetails/4501-SW-9th-Pl-APT-204-Cape-Coral-FL-33914/2_zpid/")).toMatchObject({
      address: "4501 SW 9th Pl APT 204", city: "Cape Coral", zip: "33914",
    });
    expect(parseListingLink("https://www.zillow.com/homedetails/120-Main-St-SW-Fort-Myers-FL-33901/3_zpid/")).toMatchObject({
      address: "120 Main St SW", city: "Fort Myers",
    });
  });

  it("reads Realtor.com and Redfin links", () => {
    expect(parseListingLink("https://www.realtor.com/realestateandhomes-detail/3609-Valle-Santa-Cir_Cape-Coral_FL_33909_M12345-67890")).toEqual({
      address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", site: "Realtor.com",
    });
    expect(parseListingLink("https://www.redfin.com/FL/Cape-Coral/3609-Valle-Santa-Cir-33909/home/61234567")).toEqual({
      address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", site: "Redfin",
    });
  });

  it("knows a link it cannot read from text that is not a link", () => {
    expect(parseListingLink("https://www.homes.com/property/abc/")).toEqual({ site: "Homes" });
    expect(parseListingLink("https://www.zillow.com/cape-coral-fl/")).toEqual({ site: "Zillow" });
    expect(parseListingLink("12 Palm Way, see https://example.com")).toBeNull();
    expect(isLink("  https://www.zillow.com/x  ")).toBe(true);
    expect(isLink("12 Palm Way")).toBe(false);
  });
});

describe("photos from a pasted listing page", () => {
  it("finds the listing photos in copied HTML, largest version, without icons or duplicates", () => {
    const html = `<div><img src="https://photos.example.com/a-small.jpg" srcset="https://photos.example.com/a-small.jpg 384w, https://photos.example.com/a-big.jpg 1536w">
      <picture><source srcset="https://photos.example.com/b-big.webp 1344w"><img src="https://photos.example.com/b-small.jpg"></picture>
      <img src="https://photos.example.com/c.jpg"><img src="https://photos.example.com/c.jpg">
      <img src="https://cdn.example.com/site-logo.png"><img src="https://cdn.example.com/x.svg">
      <img src="https://cdn.example.com/thumb.jpg" width="48"><img src="/relative.jpg"><img src="data:image/png;base64,AAAA"></div>`;
    expect(photoUrlsFromHtml(html)).toEqual([
      "https://photos.example.com/a-big.jpg", "https://photos.example.com/b-big.webp", "https://photos.example.com/c.jpg",
    ]);
    expect(photoUrlsFromHtml("")).toEqual([]);
    expect(photoUrlsFromHtml("plain text, no pictures")).toEqual([]);
  });

  it("copies what the site allows and counts what it does not", async () => {
    const good = new Blob([new Uint8Array(20_000)], { type: "image/jpeg" });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("blocked")) throw new TypeError("Failed to fetch");
      if (url.includes("tiny")) return { ok: true, blob: async () => new Blob([new Uint8Array(100)], { type: "image/jpeg" }) };
      return { ok: true, blob: async () => good };
    }));
    const result = await fetchPhotos(["https://p/a.jpg", "https://p/blocked.jpg", "https://p/tiny.jpg"], 1_000_000);
    expect(result.photos.map((file) => file.name)).toEqual(["listing-photo-1.jpg"]);
    expect(result.skipped).toBe(2);
    vi.unstubAllGlobals();
  });
});

describe("photos and facts from a listing page the agent saved", () => {
  const photo = (hash: string) => ({
    mixedSources: {
      jpeg: [
        { url: `https://photos.zillowstatic.com/fp/${hash}-cc_ft_384.jpg`, width: 384 },
        { url: `https://photos.zillowstatic.com/fp/${hash}-uncropped_scaled_within_1536_1152.jpg`, width: 1536 },
      ],
    },
  });
  const home = {
    zpid: 103186753, price: 389900, bedrooms: 4, bathrooms: 3, livingArea: 2032, homeType: "SINGLE_FAMILY",
    streetAddress: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zipcode: "33909",
    resoFacts: { yearBuilt: 2017 }, description: "A lakeview pool home.",
    originalPhotos: [photo("aaaaaaaaaaaaaaaa1"), photo("aaaaaaaaaaaaaaaa2"), photo("aaaaaaaaaaaaaaaa3")],
  };
  // Zillow nests the listing as JSON inside a string, beside the short photo lists of nearby homes.
  const data = {
    props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify({ query: { property: home, filler: "x".repeat(200) } }) } } },
    nearby: [{ zpid: 9, originalPhotos: [photo("bbbbbbbbbbbbbbbb1")] }],
  };
  const zillow = `<html><head><link rel="canonical" href="https://www.zillow.com/homedetails/3609-Valle-Santa-Cir/103186753_zpid/"/></head><body>
    <img src="https://photos.zillowstatic.com/fp/cccccccccccccccc1-cc_ft_384.jpg">
    <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;

  it("takes this home's whole gallery from Zillow's own list, largest size, and no other home's photos", () => {
    expect(photosFromSavedPage(zillow)).toEqual({
      whole: true,
      urls: [1, 2, 3].map((n) => `https://photos.zillowstatic.com/fp/aaaaaaaaaaaaaaaa${n}-uncropped_scaled_within_1536_1152.jpg`),
    });
  });

  it("reads the facts the page states, free", () => {
    expect(factsFromSavedPage(zillow)).toEqual({
      address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", propertyType: "Single family",
      listPrice: "389900", beds: "4", baths: "3", sqft: "2032", yearBuilt: "2017", description: "A lakeview pool home.",
    });
    expect(factsFromSavedPage("<html><body>No data here</body></html>")).toBeNull();
  });

  it("falls back to the page's listed and shown pictures on other sites, without logos, agents or saved-folder files", () => {
    const other = `<html><head><link rel="canonical" href="https://www.brokerage.example/listing/12"/>
      <meta property="og:image" content="https://cdn.brokerage.example/photos/front-1024x768.jpg">
      <script type="application/ld+json">{"@type":"SingleFamilyResidence","image":["https://cdn.brokerage.example/photos/front.jpg","https://cdn.brokerage.example/photos/kitchen.jpg"]}</script></head>
      <body><img src="/photos/pool.jpg"><img src="./listing_files/saved.jpg"><img src="https://cdn.brokerage.example/agents/sam.jpg">
      <img src="https://cdn.brokerage.example/site-logo.png"><img src="http://cdn.brokerage.example/photos/insecure.jpg"></body></html>`;
    expect(photosFromSavedPage(other)).toEqual({
      whole: false,
      urls: [
        "https://cdn.brokerage.example/photos/front.jpg", "https://cdn.brokerage.example/photos/kitchen.jpg",
        "https://www.brokerage.example/photos/pool.jpg",
      ],
    });
    expect(photosFromSavedPage("")).toEqual({ whole: false, urls: [] });
  });

  it("knows a saved page from a PDF or a screenshot", () => {
    expect(isSavedPage(new File(["x"], "Zillow.html", { type: "text/html" }))).toBe(true);
    expect(isSavedPage(new File(["x"], "listing.webarchive"))).toBe(true);
    expect(isSavedPage(new File(["x"], "sheet.pdf", { type: "application/pdf" }))).toBe(false);
  });
});
