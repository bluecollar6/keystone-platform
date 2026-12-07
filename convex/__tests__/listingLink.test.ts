import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import { LISTING_IMPORTS_PER_HOUR } from "../lib/propertyStages";
import { looksBlocked, readableListingLink } from "../lib/listingPage";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const ZILLOW = "https://www.zillow.com/homedetails/3609-Valle-Santa-Cir-Cape-Coral-FL-33909/103186753_zpid/";

const home = {
  zpid: 103186753, price: 389900, bedrooms: 4, bathrooms: 3, livingArea: 2032, homeType: "SINGLE_FAMILY",
  streetAddress: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zipcode: "33909",
  originalPhotos: ["a", "b", "c"].map((n) => ({ url: `https://photos.zillowstatic.com/fp/${n.repeat(16)}-uncropped_scaled_within_1536_1152.jpg` })),
};
const PAGE = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { property: home } })}</script></body></html>`;
const WALL = `<html><head><title>Access denied</title></head><body><div id="px-captcha"></div></body></html>`;

/** What the outside world answers: the listing site, and the video maker's relay. */
const web = { site: vi.fn(), relay: vi.fn() };
const page = (html: string, url = ZILLOW, status = 200) => ({ ok: status < 400, status, url, text: async () => html });

beforeEach(() => {
  web.site.mockReset();
  web.relay.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) =>
    String(url).startsWith("https://video.example/") ? web.relay(url, init) : web.site(url, init),
  ));
  process.env.VIDEO_MAKER_URL = "https://video.example/";
  process.env.VIDEO_MAKER_PASSWORD = "secret";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.VIDEO_MAKER_URL;
  delete process.env.VIDEO_MAKER_PASSWORD;
});

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  return { t, asA: t.withIdentity(makeIdentity("org_a")) };
}

describe("reading a pasted listing link", () => {
  it("gives this home's facts and photo addresses straight from the site", async () => {
    const { asA } = await setup();
    web.site.mockResolvedValue(page(PAGE));
    const result = await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true });
    expect(result).toEqual({
      ok: true,
      wholeGallery: true,
      facts: {
        address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", propertyType: "Single family",
        listPrice: "389900", beds: "4", baths: "3", sqft: "2032",
      },
      photoUrls: ["a", "b", "c"].map((n) => `https://photos.zillowstatic.com/fp/${n.repeat(16)}-uncropped_scaled_within_1536_1152.jpg`),
    });
    expect(web.site).toHaveBeenCalledTimes(1);
    expect(web.relay).not.toHaveBeenCalled();
  });

  it("asks through the video maker when the site answers with a wall or a refusal", async () => {
    const { asA } = await setup();
    web.site.mockResolvedValue(page(WALL));
    web.relay.mockResolvedValue({ ok: true, status: 200, json: async () => ({ html: PAGE, url: ZILLOW }) });
    const walled = await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true });
    expect(walled).toMatchObject({ ok: true, wholeGallery: true });
    const [url, init] = web.relay.mock.calls[0];
    expect(url).toBe("https://video.example/api/listing/page");
    expect(init.headers["x-app-password"]).toBe("secret");
    expect(JSON.parse(init.body)).toEqual({ url: ZILLOW });

    web.site.mockResolvedValue(page("", ZILLOW, 403));
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toMatchObject({ ok: true });
  });

  it("says so plainly when neither way gets the page", async () => {
    const { asA } = await setup();
    web.site.mockRejectedValue(new TypeError("fetch failed"));
    web.relay.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: "zillow.com blocked the automated request (403)." }) });
    const result = await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true });
    expect(result).toEqual({ ok: false, message: expect.stringContaining("Zillow would not let its page be opened just now") });
  });

  it("does not blame the site when the second way of reading is not there", async () => {
    const { asA } = await setup();
    web.site.mockResolvedValue(page(WALL));
    const unavailable = {
      ok: false,
      message: "Reading listing links is not available right now. Use the steps below instead: they bring in the same details and photos.",
    };

    // Switched off: the request never gets an answer.
    web.relay.mockRejectedValue(new TypeError("fetch failed"));
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toEqual(unavailable);

    // Too slow to answer.
    web.relay.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toEqual(unavailable);

    // Failing, busy, turning us away (wrong password) or too old to know the request: still ours, not the site's.
    for (const status of [500, 502, 503, 401, 404, 429]) {
      web.relay.mockResolvedValue({ ok: false, status, json: async () => ({ error: "Something went wrong." }) });
      expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toEqual(unavailable);
    }

    // Only its answer that the site blocked the page blames the site.
    web.relay.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: "zillow.com blocked the automated request (403)." }) });
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toEqual({
      ok: false, message: expect.stringContaining("Zillow would not let its page be opened just now"),
    });

    // Not set up at all.
    delete process.env.VIDEO_MAKER_URL;
    web.relay.mockReset();
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toEqual(unavailable);
    expect(web.relay).not.toHaveBeenCalled();

    // Nothing on the agent's screen names the machinery behind it.
    expect(unavailable.message).not.toMatch(/video maker|mac/i);
  });

  it("opens nothing without the agent's tick, for a site it does not know, or for someone signed out", async () => {
    const { t, asA } = await setup();
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: false })).toEqual({
      ok: false, message: "Tick the box to confirm this is your own listing first.",
    });
    for (const url of [
      "https://example.com/zillow.com/homedetails/1_zpid/", "http://www.zillow.com/homedetails/1_zpid/",
      "https://zillow.com.evil.example/homedetails/1_zpid/", "https://user@www.zillow.com/homedetails/1_zpid/",
      "https://169.254.169.254/latest/meta-data/", "javascript:alert(1)", "not a link",
    ]) {
      expect(await asA.action(api.listingLinkActions.read, { url, ownListing: true })).toMatchObject({ ok: false });
    }
    await expect(t.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).rejects.toThrow();
    await expect(
      t.withIdentity(makeIdentity("org_missing")).action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true }),
    ).rejects.toThrow();
    expect(web.site).not.toHaveBeenCalled();
    expect(web.relay).not.toHaveBeenCalled();
  });

  it("does not read a page the site redirected somewhere else", async () => {
    const { asA } = await setup();
    web.site.mockResolvedValue(page(PAGE, "https://elsewhere.example/landing"));
    web.relay.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: "no" }) });
    expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toMatchObject({ ok: false });
  });

  it("stops at the hourly import limit for the workspace", async () => {
    const { asA } = await setup();
    web.site.mockResolvedValue(page(PAGE));
    for (let i = 0; i < LISTING_IMPORTS_PER_HOUR; i++) {
      expect(await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true })).toMatchObject({ ok: true });
    }
    const refused = await asA.action(api.listingLinkActions.read, { url: ZILLOW, ownListing: true });
    expect(refused).toEqual({ ok: false, message: expect.stringContaining(`${LISTING_IMPORTS_PER_HOUR} imports this hour`) });
    expect(web.site).toHaveBeenCalledTimes(LISTING_IMPORTS_PER_HOUR);
  });
});

describe("which links may be opened", () => {
  it("knows the listing sites, on https only, and a wall when it sees one", () => {
    expect(readableListingLink(` ${ZILLOW}#photos `)).toEqual({ url: ZILLOW, site: "Zillow" });
    expect(readableListingLink("https://www.redfin.com/FL/Cape-Coral/3609-Valle-Santa-Cir-33909/home/1")?.site).toBe("Redfin");
    expect(readableListingLink("https://www.realtor.com/realestateandhomes-detail/x_M1-2")?.site).toBe("Realtor.com");
    expect(readableListingLink("https://www.zillow.com:8443/homedetails/1_zpid/")).toBeNull();
    expect(readableListingLink("https://notzillow.com/homedetails/1_zpid/")).toBeNull();
    expect(looksBlocked(WALL)).toBe(true);
    expect(looksBlocked(PAGE)).toBe(false);
  });
});
