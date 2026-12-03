import { describe, expect, it, vi } from "vitest";
import { isLink, parseListingLink } from "@/lib/listing-link";
import { fetchPhotos, photoUrlsFromHtml } from "@/lib/listing-photos";
import { importButtonHref, importButtonSource, readIncomingListing } from "@/lib/import-button";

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

describe("the Send to Estate Vision browser button", () => {
  it("is valid JavaScript addressed to this app only", () => {
    const source = importButtonSource("https://app.example.com");
    expect(() => new Function(source)).not.toThrow();
    expect(source).toContain('"https://app.example.com"');
    expect(source).toContain("/dashboard/properties?receive=1");
    expect(importButtonHref("https://app.example.com").startsWith("javascript:")).toBe(true);
    expect(decodeURIComponent(importButtonHref("https://app.example.com").slice("javascript:".length))).toBe(source);
  });

  it("opens Estate Vision, then hands over the page text and the large photos when the tab says it is ready", async () => {
    document.body.innerHTML = `<main>${"Listing text for 12 Palm Way. ".repeat(80)}</main>
      <img id="big" src="https://cdn.example.com/a-small.jpg" srcset="https://cdn.example.com/a-small.jpg 400w, https://cdn.example.com/a-large.jpg 1536w">
      <img id="icon" src="https://cdn.example.com/logo.png">`;
    // jsdom has no layout, so give the page text the way a browser would.
    Object.defineProperty(document.querySelector("main"), "innerText", { value: document.querySelector("main")!.textContent });
    Object.defineProperty(document.getElementById("icon"), "naturalWidth", { value: 64 });
    const posted: { message: Record<string, unknown>; origin: string }[] = [];
    const open = vi.spyOn(window, "open").mockReturnValue({} as unknown as Window);
    // The test stands in for the Estate Vision tab: the "ready" message names this window as its source,
    // so the hand-over is posted back to it.
    const reply = vi.spyOn(window, "postMessage").mockImplementation(((message: Record<string, unknown>, origin: string) => {
      posted.push({ message, origin });
    }) as typeof window.postMessage);
    const photo = new Blob([new Uint8Array(20_000)], { type: "image/jpeg" });
    const fetched: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      fetched.push(url);
      return { ok: true, blob: async () => photo };
    }));

    new Function(importButtonSource("https://app.example.com"))();
    expect(open).toHaveBeenCalledWith("https://app.example.com/dashboard/properties?receive=1", "_blank");
    await vi.waitFor(() => expect(fetched).toEqual(["https://cdn.example.com/a-large.jpg"]));

    // A message from any other site is ignored; only the app's own tab is answered.
    window.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example.com", data: { type: "estate-vision-ready" }, source: window }));
    expect(posted).toHaveLength(0);
    window.dispatchEvent(new MessageEvent("message", { origin: "https://app.example.com", data: { type: "estate-vision-ready" }, source: window }));
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    // The reply goes to the tab that knocked, restricted to the app's origin.
    expect(posted[0].origin).toBe("https://app.example.com");
    expect(posted[0].message).toMatchObject({ type: "estate-vision-listing", v: 1, skipped: 0 });
    expect(posted[0].message.text).toContain("Listing text for 12 Palm Way.");
    expect(posted[0].message.photos).toHaveLength(1);
    vi.unstubAllGlobals();
    open.mockRestore();
    reply.mockRestore();
  });

  it("accepts only a well-formed hand-over, and only real image files", () => {
    const image = new Blob([new Uint8Array(10)], { type: "image/png" });
    const listing = readIncomingListing(
      { type: "estate-vision-listing", v: 1, text: "text", url: "https://www.zillow.com/homedetails/x/1_zpid/", skipped: 2,
        photos: [image, new Blob(["x"], { type: "text/html" }), "not a file", new Blob([new Uint8Array(50)], { type: "image/jpeg" })] },
      40,
    );
    expect(listing).toMatchObject({ text: "text", url: "https://www.zillow.com/homedetails/x/1_zpid/", skipped: 2 });
    expect(listing!.photos.map((file) => [file.name, file.type])).toEqual([["listing-photo-1.png", "image/png"]]);
    expect(readIncomingListing({ type: "something-else", v: 1, text: "x" }, 40)).toBeNull();
    expect(readIncomingListing({ type: "estate-vision-listing", v: 1 }, 40)).toBeNull();
    expect(readIncomingListing("hello", 40)).toBeNull();
    expect(readIncomingListing({ type: "estate-vision-listing", v: 1, text: "x", url: "javascript:alert(1)" }, 40)?.url).toBeUndefined();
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
