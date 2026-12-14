import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../_generated/api";
import {
  BRAND_READS_PER_HOUR,
  brandColors,
  imageInfo,
  isPrivateAddress,
  startsLikeSvg,
  readPage,
  websiteAddress,
} from "../lib/brandWebsite";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** Every name resolves to a public address unless a test says otherwise. */
const dns = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: dns.lookup, default: { lookup: dns.lookup } }));
/** The real request connects to the checked address; here it goes to the stubbed fetch, and the address is noted. */
const pins = vi.hoisted(() => [] as string[]);
vi.mock("../lib/pinnedFetch", () => ({
  pinnedFetch: (url: string, init: { headers: Record<string, string> }, address: { address: string }) => {
    pins.push(address.address);
    return fetch(url, { headers: init.headers });
  },
}));

/** A PNG header of the given size, padded to look like a real file. */
function png(width: number, height: number, pad = 64): Uint8Array {
  const bytes = new Uint8Array(33 + pad);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

const SITE = "https://janesmith.com/";
const PAGE = `<!doctype html><html><head>
<meta name="theme-color" content="#1F3A5F">
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora">
<link rel="stylesheet" href="/css/site.css">
<meta property="og:image" content="https://janesmith.com/share.jpg">
<style>:root{--wp--preset--color--vivid-red:#cf2e2e;--wp--preset--color--vivid-cyan-blue:#0693e3}.btn{background:#c9a24b}</style>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
  {"@type":"RealEstateAgent","name":"Jane Smith","telephone":"(239) 555-0142","email":"jane@janesmith.com",
   "worksFor":{"@type":"Organization","name":"Gulf Coast &amp; Bay Realty"}}]}</script>
<script>var ignore = "<img class='logo' src='/evil.png'>";</script>
</head><body>
<header><nav><a class="site-logo" href="/"><img src="/img/jane-logo.png" alt="Jane Smith Realty"></a></nav></header>
<p style="color:#c9a24b">Call me</p>
<a href="tel:+12395550142">Call</a> <a href="mailto:hello@janesmith.com?subject=Hi">Email</a>
<footer><img src="/img/equal-housing-logo.png" alt="Equal Housing logo"></footer>
</body></html>`;
const SHEET = `.hero{background:#1f3a5f;color:#fff}.link{color:#c9a24b}.x{border-color:#C9A24B}`;

type Route = () => Response;
let routes: Record<string, Route> = {};
const fetchMock = vi.fn(async (url: string | URL) => {
  const route = routes[String(url)];
  return route ? route() : new Response("not here", { status: 404 });
});

const html = (body: string, headers: Record<string, string> = {}) => () =>
  new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const image = (bytes: Uint8Array, type = "image/png") => () =>
  new Response(bytes.slice(), { status: 200, headers: { "content-type": type } });
const moved = (location: string) => () => new Response(null, { status: 301, headers: { location } });

beforeEach(() => {
  routes = {};
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  dns.lookup.mockReset();
  dns.lookup.mockResolvedValue([{ address: "93.184.215.14", family: 4 }]);
  pins.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return {
    t,
    asA: t.withIdentity(makeIdentity("org_a")),
    asA2: t.withIdentity(makeIdentity("org_a", "user_a2")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const fetched = () => fetchMock.mock.calls.map(([url]) => String(url));

describe("bringing the agent's brand in from their website", () => {
  it("finds the logo, colours and plainly stated details on a sample page, and saves nothing", async () => {
    const { t, asA } = await setup();
    routes[SITE] = html(PAGE);
    routes["https://janesmith.com/css/site.css"] = () => new Response(SHEET, { headers: { "content-type": "text/css" } });
    routes["https://janesmith.com/img/jane-logo.png"] = image(png(400, 120));
    routes["https://janesmith.com/apple-touch-icon.png"] = image(png(180, 180));

    const result = await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" });
    expect(result).toMatchObject({
      ok: true,
      site: "janesmith.com",
      details: { phone: "(239) 555-0142", email: "jane@janesmith.com", brokerageName: "Gulf Coast & Bay Realty", website: "janesmith.com" },
      colors: ["#1f3a5f", "#c9a24b"],
      logo: { contentType: "image/png", from: "page" },
      pageCut: null,
      unchecked: [],
    });
    if (!result.ok || !result.logo) throw new Error("expected a logo");
    expect(imageInfo(new Uint8Array(result.logo.data))).toMatchObject({ width: 400, height: 120 });
    // Every request went to the address that was checked, not a second lookup.
    expect(pins.length).toBe(fetchMock.mock.calls.length);
    expect(new Set(pins)).toEqual(new Set(["93.184.215.14"]));
    // The font service's stylesheet, the favicon and the equal housing logo are never fetched.
    expect(fetched()).not.toContain("https://fonts.googleapis.com/css2?family=Lora");
    expect(fetched().some((url) => /favicon|equal-housing|evil/.test(url))).toBe(false);

    // Nothing is stored until the agent accepts on screen.
    await t.run(async (ctx) => {
      expect(await ctx.db.query("agentStyles").collect()).toEqual([]);
      expect(await ctx.db.system.query("_storage").collect()).toEqual([]);
    });
  });

  it("when time runs out after the page was read in full, names only the logo and colours as not checked", async () => {
    const { asA } = await setup();
    const realNow = Date.now.bind(Date);
    let ahead = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => realNow() + ahead);
    // The page answers at once; its picture and stylesheet take longer than the whole read may.
    routes[SITE] = html(`<header><img class="logo" src="/logo.png"></header><link rel="stylesheet" href="/site.css"><a href="tel:239-555-0100">Call</a>`);
    routes["https://janesmith.com/logo.png"] = () => {
      ahead = 10 * 60_000;
      return new Response("busy", { status: 503 });
    };
    routes["https://janesmith.com/site.css"] = () => {
      ahead = 10 * 60_000;
      return new Response(SHEET, { headers: { "content-type": "text/css" } });
    };
    try {
      expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({
        ok: true, details: { phone: "239-555-0100" }, logo: null, colors: [], pageCut: null, unchecked: ["logo", "colours"],
      });
    } finally {
      clock.mockRestore();
    }
  });

  it("falls back to the home-screen icon, never a tiny favicon, and says nothing when there is no logo at all", async () => {
    const { asA } = await setup();
    const page = `<html><head><link rel="icon" href="/favicon.png"><link rel="apple-touch-icon" href="/touch.png"></head><body></body></html>`;
    routes[SITE] = html(page);
    routes["https://janesmith.com/favicon.png"] = image(png(32, 32));
    routes["https://janesmith.com/touch.png"] = image(png(180, 180));
    expect(await asA.action(api.brandWebsiteActions.read, { address: "https://janesmith.com" })).toMatchObject({ ok: true, logo: { from: "icon" } });

    // A home-screen icon that is really a favicon is too small to print.
    routes["https://janesmith.com/touch.png"] = image(png(32, 32));
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({ ok: true, logo: null, colors: [] });
    expect(fetched()).not.toContain("https://janesmith.com/favicon.png");
  });

  it("refuses unsafe addresses of every kind without fetching anything or using up the hour's allowance", async () => {
    const { asA } = await setup();
    const unsafe = [
      "ftp://janesmith.com",
      "https://192.168.1.10/",
      "https://[::1]/",
      "https://2130706433/",
      "localhost",
      "https://printer.local/",
      "https://wiki.internal/",
      "https://janesmith.com:8443/",
      "https://jane:secret@janesmith.com/",
      "intranet",
      "",
    ];
    for (const address of unsafe) {
      const result = await asA.action(api.brandWebsiteActions.read, { address });
      expect(result.ok, address).toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    // A public name that leads to a private network is refused before anything is fetched.
    dns.lookup.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toEqual({
      ok: false, message: "That address leads to a private network, so it was not read.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows a safe redirect, but not one to an unsafe address, and not more than three", async () => {
    const { asA } = await setup();
    routes[SITE] = moved("https://www.janesmith.com/");
    routes["https://www.janesmith.com/"] = html("<html><body><a href='tel:2395550100'>Call</a></body></html>");
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({
      ok: true, site: "janesmith.com", details: { phone: "2395550100", website: "janesmith.com" },
    });

    fetchMock.mockClear();
    routes[SITE] = moved("http://localhost:3000/admin");
    const unsafe = await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" });
    expect(unsafe).toEqual({ ok: false, message: "Your website sent us on to an address that cannot be read safely, so it was not followed." });
    expect(fetched()).toEqual([SITE]);

    fetchMock.mockClear();
    routes[SITE] = moved("https://a.janesmith.com/");
    routes["https://a.janesmith.com/"] = moved("https://b.janesmith.com/");
    routes["https://b.janesmith.com/"] = moved("https://c.janesmith.com/");
    routes["https://c.janesmith.com/"] = moved("https://d.janesmith.com/");
    const loop = await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" });
    expect(loop).toMatchObject({ ok: false, message: expect.stringContaining("more than 3 times") });
    expect(fetched()).toHaveLength(4);
  });

  it("refuses a page over 2 MB, and passes over a logo over 5 MB", async () => {
    const { asA } = await setup();
    routes[SITE] = html("<html></html>", { "content-length": String(3 * 1024 * 1024) });
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({
      ok: false, message: expect.stringContaining("larger than 2 MB"),
    });
    // A page that does not say its size is cut off as it arrives.
    routes[SITE] = html(`<html>${"x".repeat(2 * 1024 * 1024 + 10)}</html>`);
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({
      ok: false, message: expect.stringContaining("larger than 2 MB"),
    });

    routes[SITE] = html(`<html><header><img class="logo" src="/big-logo.png"></header></html>`);
    routes["https://janesmith.com/big-logo.png"] = image(png(800, 800, 5 * 1024 * 1024 + 100));
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({ ok: true, logo: null });
  });

  it("only keeps real pictures: a page that calls itself a PNG is not one", async () => {
    const { asA } = await setup();
    routes[SITE] = html(`<html><header><img class="logo" src="/logo.png"></header></html>`);
    routes["https://janesmith.com/logo.png"] = () => new Response("<html>not a picture</html>", { headers: { "content-type": "image/png" } });
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({ ok: true, logo: null });
  });

  it("tries a busy site again, but not a missing page", async () => {
    const { asA } = await setup();
    let calls = 0;
    routes[SITE] = () => (++calls === 1 ? new Response("busy", { status: 503 }) : new Response("<html></html>", { headers: { "content-type": "text/html" } }));
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({ ok: true });
    expect(calls).toBe(2);

    fetchMock.mockClear();
    routes[SITE] = () => new Response("gone", { status: 404 });
    expect(await asA.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toEqual({
      ok: false, message: "Your website answered that this page does not exist. Check the address.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("allows about ten reads an hour per workspace, and another workspace keeps its own allowance", async () => {
    const { t, asA, asA2, asB } = await setup();
    // The colleague may edit: someone who can only look reads nothing and uses up none of the reads (team.test.ts).
    await t.run(async (ctx) => {
      const org = await ctx.db.query("organizations").withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", "org_a")).unique();
      await ctx.db.insert("users", { organizationId: org!._id, clerkUserId: "user_a2", role: "agent", name: "Colleague", email: "a2@example.test", createdAt: 1 });
    });
    routes[SITE] = html("<html></html>");
    for (let read = 0; read < BRAND_READS_PER_HOUR; read++) {
      const who = read % 2 ? asA2 : asA;
      expect((await who.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).ok).toBe(true);
    }
    // A colleague in the same workspace shares the allowance.
    expect(await asA2.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).toMatchObject({
      ok: false, message: expect.stringContaining(`${BRAND_READS_PER_HOUR} times this hour`),
    });
    expect((await asB.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).ok).toBe(true);
  });

  it("needs a signed-in agent in a workspace", async () => {
    const { t } = await setup();
    await expect(t.action(api.brandWebsiteActions.read, { address: "janesmith.com" })).rejects.toThrow(/Not authenticated/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("keeping colours the agent accepted", () => {
  it("changes only the caller's colours, never their fonts, another person's or another workspace's", async () => {
    const { t, asA, asA2, asB } = await setup();
    await asA.mutation(api.personalize.save, { accentColor: "#111111", fontStyle: "bold", postLayout: "overlay", name: "Sam" });
    await asB.mutation(api.personalize.save, { accentColor: "#222222" });

    await asA.mutation(api.personalize.applyColors, { accentColor: "#1F3A5F", secondColor: "#C9A24B" });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({
      accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "bold", postLayout: "overlay", name: "Sam",
    });
    // A second colour the same as the main one means "none".
    await asA.mutation(api.personalize.applyColors, { accentColor: "#1f3a5f", secondColor: "#1F3A5F" });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ secondColor: null });

    expect(await asB.query(api.personalize.get, {})).toMatchObject({ accentColor: "#222222", secondColor: null });
    expect(await asA2.query(api.personalize.get, {})).toMatchObject({ accentColor: "#17403a", saved: false });
    await expect(asA.mutation(api.personalize.applyColors, { accentColor: "red", secondColor: null })).rejects.toThrow(/Choose a colour/);
    await expect(t.mutation(api.personalize.applyColors, { accentColor: "#111111", secondColor: null })).rejects.toThrow();
  });
});

async function storeFile(t: ReturnType<typeof createTestConvex>, type: string) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([new Uint8Array(10)], { type }));
    // The real backend records the upload's Content-Type; convex-test does not.
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(storageId, { contentType: type });
    return storageId;
  });
}
const fileExists = (t: ReturnType<typeof createTestConvex>, id: string) =>
  t.run(async (ctx) => (await ctx.db.system.get("_storage", id as never)) !== null);

describe("filling Personalize from the website after a yes", () => {
  it("fills only what is still empty when it saves, so a value saved meanwhile (another tab) is kept", async () => {
    const { t, asA, asB } = await setup();
    await asA.mutation(api.personalize.save, { name: "Sam", phone: "", email: "", brokerageName: "", website: "", accentColor: "#17403a" });
    // Another tab saves a phone while the pop-up is open.
    await asA.mutation(api.personalize.fillDetails, { phone: "239-555-0100" });
    const logo = await storeFile(t, "image/png");
    const result = await asA.mutation(api.personalize.fillFromWebsite, {
      details: { phone: "(239) 555-0142", email: "jane@janesmith.com", brokerageName: "Gulf Coast Realty", website: "janesmith.com" },
      logoStorageId: logo,
    });
    // The email and brokerage shown come from the sign-in and the workspace, so they count as filled in too.
    expect(result).toEqual({ saved: ["website", "logo"], kept: ["brokerageName", "phone", "email"] });
    const after = await asA.query(api.personalize.get, {});
    expect(after).toMatchObject({ phone: "239-555-0100", email: "test@example.com", brokerageName: "Test Org", website: "janesmith.com", name: "Sam" });
    expect(after.logoUrl).toBeTruthy();
    // Another workspace is untouched.
    expect(await asB.query(api.personalize.get, {})).toMatchObject({ phone: "", email: "test@example.com", logoUrl: null });
  });

  it("never replaces a stored logo, and never deletes the file it was given", async () => {
    const { t, asA } = await setup();
    const mine = await storeFile(t, "image/png");
    await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: mine });
    const fromSite = await storeFile(t, "image/png");
    expect(await asA.mutation(api.personalize.fillFromWebsite, { details: {}, logoStorageId: fromSite })).toEqual({ saved: [], kept: ["logo"] });
    expect(await fileExists(t, mine)).toBe(true);
    expect(await fileExists(t, fromSite)).toBe(true);
  });

  it("fills colours unless the agent made them their own: a Save that only wrote the starting green does not count", async () => {
    const { t, asA, asA2 } = await setup();
    const colors = { accentColor: "#1F3A5F", secondColor: "#C9A24B" };
    // Never saved: filled, and marked as chosen.
    expect(await asA2.mutation(api.personalize.fillFromWebsite, { details: {}, colors })).toEqual({ saved: ["colours"], kept: [] });
    expect(await asA2.query(api.personalize.get, {})).toMatchObject({ accentColor: "#1f3a5f", secondColor: "#c9a24b", colorsChosen: true });

    // Saving only a phone writes the starting green, but the colours are still not the agent's own.
    await asA.mutation(api.personalize.save, { phone: "239-555-0100", accentColor: "#17403a", secondColor: null });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ colorsChosen: false });
    expect(await asA.mutation(api.personalize.fillFromWebsite, { details: {}, colors })).toEqual({ saved: ["colours"], kept: [] });

    // Deep green picked on purpose, then saved: theirs, never replaced.
    await asA.mutation(api.personalize.save, { accentColor: "#17403a", secondColor: null, colorsChosen: true });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ accentColor: "#17403a", colorsChosen: true });
    expect(await asA.mutation(api.personalize.fillFromWebsite, { details: {}, colors })).toEqual({ saved: [], kept: ["colours"] });
    // A later Save without the mark does not take it away.
    await asA.mutation(api.personalize.save, { phone: "239-555-0101", accentColor: "#17403a", secondColor: null });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ colorsChosen: true });

    // Colours other than the starting ones (saved by any path, even with no mark) are the agent's own.
    await t.run(async (ctx) => {
      const row = await ctx.db.query("agentStyles").collect();
      for (const style of row) if (style.clerkUserId !== "user_a2") await ctx.db.patch(style._id, { colorsChosen: undefined, accentColor: "#7a1f2b" });
    });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ colorsChosen: true });
    expect(await asA.mutation(api.personalize.fillFromWebsite, { details: {}, colors })).toEqual({ saved: [], kept: ["colours"] });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ accentColor: "#7a1f2b" });
  });

  it("marks colours as chosen when the agent accepts the logo's colours or a look from old posts", async () => {
    const { asA, asA2 } = await setup();
    await asA.mutation(api.personalize.applyColors, { accentColor: "#17403a", secondColor: null });
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ colorsChosen: true });
    await asA2.mutation(api.personalize.applyLook, { accentColor: "#17403a", secondColor: null, fontStyle: "clean", postLayout: "band" });
    expect(await asA2.query(api.personalize.get, {})).toMatchObject({ colorsChosen: true });
  });
});

describe("another workspace's files", () => {
  /** Org B's film, poster, reel and deal document, each a real stored file. */
  async function filesOfB(t: ReturnType<typeof createTestConvex>, orgB: Awaited<ReturnType<typeof createTestOrg>>) {
    const film = await storeFile(t, "video/mp4");
    const poster = await storeFile(t, "image/jpeg");
    const reel = await storeFile(t, "video/mp4");
    const deal = await storeFile(t, "image/jpeg");
    const contactId = await createTestContact(t, orgB);
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("properties", {
        organizationId: orgB, address: "1 Palm Way", stage: "marketing", stageChangedAt: now, photoCount: 0, photosReadCount: 0, createdAt: now,
        video: {
          slug: "b-1", state: "ready", phase: "making", run: 1, photosTotal: 0, photosSent: 0, photosAdded: 0, updatedAt: now,
          filmStorageId: film, posterStorageId: poster, reels: [{ storageId: reel, label: "Tall", seconds: 20 }],
        },
      } as never);
      const transactionId = await ctx.db.insert("transactions", {
        organizationId: orgB, contactId, propertyAddress: "1 Palm Way", type: "seller", status: "active", createdAt: now,
      } as never);
      await ctx.db.insert("transactionDocuments", {
        organizationId: orgB, transactionId, name: "Contract", url: "https://files.test/deal", storageId: deal, category: "contract", uploadedAt: now,
      });
    });
    return { film, poster, reel, deal };
  }

  it("cannot be deleted or adopted as a logo through either path", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const asA = t.withIdentity(makeIdentity("org_a"));
    const files = await filesOfB(t, orgB);

    for (const [name, id] of Object.entries(files)) {
      const set = await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: id });
      expect(set.ok, name).toBe(false);
      const fill = await asA.mutation(api.personalize.fillFromWebsite, { details: {}, logoStorageId: id });
      expect(fill.saved, name).toEqual([]);
      expect(await fileExists(t, id), name).toBe(true);
    }
    // The ones that can be looked up are refused as in use.
    for (const id of [files.film, files.poster, files.deal]) {
      expect(await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: id })).toEqual({
        ok: false, message: "That file is already in use. Choose the picture again.",
      });
    }
    expect(await asA.query(api.personalize.get, {})).toMatchObject({ logoUrl: null });

    // With a logo of their own already, a file they name is neither used nor deleted.
    const mine = await storeFile(t, "image/png");
    await asA.mutation(api.personalize.setDesignImage, { kind: "logo", storageId: mine });
    for (const id of Object.values(files)) {
      expect(await asA.mutation(api.personalize.fillFromWebsite, { details: {}, logoStorageId: id })).toEqual({ saved: [], kept: ["logo"] });
      expect(await fileExists(t, id)).toBe(true);
    }
  });
});

describe("reading a website page", () => {
  it("reads hostile pages, styles and pictures quickly, even in a warmed-up process", () => {
    // Warm up first, the way a busy server is: normal pages read many times.
    for (let round = 0; round < 30; round++) readPage(PAGE, SITE);
    const quick = (label: string, work: () => unknown, limit = 1000) => {
      const started = performance.now();
      work();
      expect(performance.now() - started, label).toBeLessThan(limit);
    };
    const size = 2 * 1024 * 1024;
    const fill = (piece: string) => piece.repeat(Math.ceil(size / piece.length)).slice(0, size);
    for (const piece of ["<script", "<style", "<!--", "<a", "<a href='x", '<img class="logo" src="', "<SCRIPT>x", "<a title=\"", "<p>x</p>"]) {
      for (const ending of ["", ">", "</script>"]) quick(`${piece}${ending}`, () => readPage(fill(piece) + ending, SITE));
    }
    // A page of many ordinary tags, all of them read.
    quick("ordinary tags", () => readPage(fill('<div class="x" style="color:#123456">y</div>'), SITE));
    // WordPress palette names with no colon, in a style block and as a stylesheet.
    const presets = "--wp--preset--".repeat(30_000);
    quick("presets in a style block", () => readPage(`<style>${presets}</style>`, SITE));
    quick("presets in a stylesheet", () => brandColors([presets, fill("a{color:#7a1f2b}")], null));
    // A "logo" that is a run of empty comments: the SVG check answers in milliseconds.
    quick("28 comments", () => imageInfo(new TextEncoder().encode("<!---->".repeat(28) + "x")), 50);
    quick("10,000 comments", () => imageInfo(new TextEncoder().encode("<!---->".repeat(10_000) + "<svg>")), 50);
  });

  it("recognises a drawing after any mix of headers and comments", () => {
    expect(startsLikeSvg('\ufeff <?xml version="1.0"?>\n<!-- made by hand --><!DOCTYPE svg><!----><svg viewBox="0 0 1 1">')).toBe(true);
    expect(startsLikeSvg("<svg/>")).toBe(true);
    expect(startsLikeSvg("<!---->".repeat(28) + "x")).toBe(false);
    expect(startsLikeSvg("<!-- never closed <svg>")).toBe(false);
    expect(startsLikeSvg("<html><svg>")).toBe(false);
  });

  it("does not let a > inside a quoted value end the tag early", () => {
    const brand = readPage(`<header>
      <img alt="Smith > Jones Realty" src="/logo-a.png" class="brand">
      <img x-show="count > 0" class="logo" src='/logo-b.png'>
    </header>
    <a title="a > b" href="tel:239-555-0100">Call</a>
    <SCRIPT type="x">document.write('<img class="logo" src="/fake.png">')</Script>`, SITE);
    expect(brand.logos.map((logo) => logo.url)).toEqual(["https://janesmith.com/logo-a.png", "https://janesmith.com/logo-b.png"]);
    expect(brand.details.phone).toBe("239-555-0100");
    expect(brand.cut).toBeNull();
  });

  it("says why a page was not read to the end: out of time, or too large", () => {
    const many = "<p>x</p>".repeat(5000);
    expect(readPage(many, SITE).cut).toBeNull();
    expect(readPage(many, SITE, Date.now() - 1).cut).toBe("slow");
    expect(readPage("<p>x</p>".repeat(50_001), SITE).cut).toBe("large");
  });

  it("is not tripped up by tags named like built-in object properties", () => {
    const brand = readPage(`<constructor><CONSTRUCTOR x><__proto__><toString>
      <header><img src="/logo.png" class="logo" alt="Jane Smith"></header>
      <a href="tel:239-555-0100">Call</a>`, SITE);
    expect(brand.logos[0]?.url).toBe("https://janesmith.com/logo.png");
    expect(brand.details.phone).toBe("239-555-0100");
    expect(brand.cut).toBeNull();
  });

  it("turns what the agent typed into a secure address", () => {
    expect(websiteAddress("JaneSmith.com")).toEqual({ url: "https://janesmith.com/" });
    expect(websiteAddress("http://www.janesmith.com/about#team")).toEqual({ url: "https://www.janesmith.com/about" });
    expect(websiteAddress("javascript:alert(1)").problem).toBeTruthy();
    expect(websiteAddress("jane smith").problem).toBeTruthy();
  });

  it("knows private network addresses", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    expect(isPrivateAddress("93.184.215.14")).toBe(false);
    expect(isPrivateAddress("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("cleans every value, and never takes a tag hidden in a script or a value with markup", () => {
    const page = `<script type="application/ld+json">{"@type":"Organization","name":"<b>Best</b> Realty\\u202e","telephone":"call me"}</script>
      <script>document.write('<img class="logo" src="/x.png">')</script>`;
    const brand = readPage(page, SITE);
    expect(brand.details).toEqual({ brokerageName: "Best Realty", website: "janesmith.com" });
    expect(brand.logos).toEqual([]);
  });

  it("ranks colours by use, ignores greys, near-white and the stock WordPress palette, and keeps the second colour distinct", () => {
    expect(brandColors([":root{--wp--preset--color--vivid-red:#cf2e2e}a{color:#cf2e2e}"], null)).toEqual([]);
    expect(brandColors(["a{color:#7a1f2b}b{color:#7b1f2c}p{color:#eeeeee;background:#fbf6ea}i{color:#7a1f2b}"], null)).toEqual(["#7a1f2b"]);
    expect(brandColors(["a{color:rgb(18, 63, 53)} b{fill:rgba(18,63,53,1)} c{color:rgba(200,0,0,0.1)}"], "#ffffff")).toEqual(["#123f35"]);
  });
});
