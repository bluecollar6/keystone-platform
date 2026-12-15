import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Metadata } from "next";
import { getFunctionName } from "convex/server";
import { PLATFORM_NAME } from "@/lib/constants";

/**
 * What an agent website's pages tell a browser tab and a search engine: the agent's name and the page's own name,
 * only words the page itself shows, never an email, phone or licence, never a draft, and nothing indexed off a real,
 * live site. The backend is a stand-in: nothing is called.
 */

const state = vi.hoisted(() => ({
  host: "sam.realplatform.com",
  answers: {} as Record<string, (args: Record<string, unknown>) => unknown>,
  asked: [] as [string, unknown][],
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: state.host }) }));
vi.mock("convex/nextjs", () => ({
  fetchQuery: async (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => {
    const name = getFunctionName(ref);
    state.asked.push([name, args]);
    const answer = state.answers[name];
    if (!answer) throw new Error(`No stand-in for ${name}`);
    return answer(args);
  },
}));

const SAM = { _id: "org_sam", name: "Sam Lee Homes" };
/** Everything the public reads hold, private details included, so a test sees they never reach the metadata. */
const SETTINGS = {
  name: "Sam Lee Homes", primaryColor: "#000", agentPhoto: null, agentLicense: "SL3344556", agentBrokerage: "Gulf Realty",
  heroImageUrl: null, heroHeadline: "Find your place", heroSubheadline: "Homes on the Gulf coast, found with care.", socialLinks: null,
  email: "sam@private.test", phone: "239-555-0101",
};
const LISTING = { _id: "l1", mlsId: "M1", mlsStatus: "active", address: "12 Palm Way", city: "Naples", state: "FL", zip: "34102", price: 650000, beds: 3, baths: 2 };
const POST = { title: "Five things to know before you list", content: "<p>Call me at 239-555-0101</p>", publishedAt: 1 };

function serve(extra: Record<string, (args: Record<string, unknown>) => unknown> = {}) {
  state.answers = {
    "subdomains:getBySubdomain": ({ subdomain }) => (subdomain === "sam" ? SAM : null),
    "subdomains:getByCustomDomain": ({ domain }) => (domain === "www.samlee.test" ? SAM : null),
    "portalData:getWebsiteSettings": ({ organizationId }) => (organizationId === SAM._id ? SETTINGS : null),
    "blog:getBySlug": ({ organizationId, slug }) => (organizationId === SAM._id && slug === "five-things" ? POST : null),
    "listings:portalGet": ({ organizationId, id }) => (organizationId === SAM._id && id === "l1" ? LISTING : null),
    ...extra,
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://stand-in.convex.cloud");
  vi.stubEnv("NEXT_PUBLIC_PLATFORM_DOMAIN", "realplatform.com");
  vi.stubEnv("PORTAL_PREVIEW_SUBDOMAIN", "");
  state.host = "sam.realplatform.com";
  state.asked = [];
  serve();
});
afterEach(() => vi.unstubAllEnvs());

const site = async () => (await import("@/app/(portal)/layout")).generateMetadata();
const page = async (path: string, params?: Record<string, string>) => {
  const layout = (await import(`@/app/(portal)/portal/${path}/layout`)) as {
    generateMetadata?: (props: { params: Promise<Record<string, string>> }) => Promise<Metadata>;
    metadata?: Metadata;
  };
  return layout.generateMetadata ? layout.generateMetadata({ params: Promise.resolve(params ?? {}) }) : (layout.metadata as Metadata);
};
const indexed = (metadata: Metadata) => (metadata.robots as { index?: boolean } | undefined)?.index;
const words = (metadata: Metadata) => JSON.stringify(metadata);

describe("the whole site", () => {
  it("names the agent, with each page's name before it, from the subdomain or a proven own domain", async () => {
    for (const host of ["sam.realplatform.com", "www.samlee.test"]) {
      state.host = host;
      vi.resetModules();
      const metadata = await site();
      expect(metadata.title).toEqual({ default: "Sam Lee Homes", template: "%s · Sam Lee Homes" });
      expect(metadata.description).toBe("Homes on the Gulf coast, found with care.");
      expect(indexed(metadata)).toBe(true);
    }
  });

  it("without the agent's own line, says plainly what the site is", async () => {
    serve({ "portalData:getWebsiteSettings": () => ({ ...SETTINGS, heroSubheadline: null }) });
    expect((await site()).description).toBe("Homes for sale and how to reach Sam Lee Homes.");
  });

  it("an unknown or closed workspace gets the platform's name, no sales line, and is never indexed", async () => {
    state.host = "nobody.realplatform.com";
    const metadata = await site();
    expect(metadata.title).toBe(PLATFORM_NAME);
    expect(metadata.description).toBeNull();
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(state.asked.map(([name]) => name)).not.toContain("portalData:getWebsiteSettings");
  });

  it("off the live site, or on the preview workspace, nothing is indexed", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(indexed(await site())).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PORTAL_PREVIEW_SUBDOMAIN", "sam");
    state.host = "localhost";
    vi.resetModules();
    expect(indexed(await site())).not.toBe(true);
  });

  it("never carries the agent's email, phone, licence or brokerage", async () => {
    const all = [await site(), await page("about"), await page("contact"), await page("blog/[slug]", { slug: "five-things" })];
    for (const metadata of all) expect(words(metadata)).not.toMatch(/private\.test|555-0101|SL3344556|Gulf Realty/);
  });
});

describe("each page", () => {
  it.each([
    ["about", "About"],
    ["contact", "Contact"],
    ["search", "Homes for sale"],
    ["blog", "Blog"],
  ])("%s is named for what it is", async (path, title) => {
    const metadata = await page(path);
    expect(metadata.title).toBe(title);
    expect(metadata.robots).toBeUndefined();
  });

  it("contact says what it is for", async () => {
    expect((await page("contact")).description).toBe("Send Sam Lee Homes a message.");
  });

  it.each([["account"], ["register"]])("%s is never indexed", async (path) => {
    expect((await page(path)).robots).toEqual({ index: false, follow: false });
  });

  it("a blog post is named by its title; a draft, a missing post, or another workspace's is 'not found' and never indexed", async () => {
    expect((await page("blog/[slug]", { slug: "five-things" })).title).toBe("Five things to know before you list");
    const missing = await page("blog/[slug]", { slug: "my-draft" });
    expect(missing.title).toBe("Post not found");
    expect(missing.robots).toEqual({ index: false, follow: false });
    expect(state.asked).toContainEqual(["blog:getBySlug", { organizationId: "org_sam", slug: "my-draft" }]);
  });

  it("a listing is named by its address with what the page shows; one not shown is 'not found' and never indexed", async () => {
    const listing = await page("listings/[id]", { id: "l1" });
    expect(listing.title).toBe("12 Palm Way, Naples");
    expect(listing.description).toBe("$650,000 · 3 beds · 2 baths · 12 Palm Way, Naples, FL 34102");
    expect(listing.robots).toBeUndefined();
    serve({ "listings:portalGet": () => { throw new Error("ArgumentValidationError"); } });
    const odd = await page("listings/[id]", { id: "not-an-id" });
    expect(odd.title).toBe("Listing not found");
    expect(odd.robots).toEqual({ index: false, follow: false });
    serve();
    expect((await page("listings/[id]", { id: "theirs" })).title).toBe("Listing not found");
    // The workspace is the one at this address, never one named in the link.
    expect(state.asked.filter(([name]) => name === "listings:portalGet").every(([, args]) => (args as { organizationId: string }).organizationId === "org_sam")).toBe(true);
  });

  it("on an unknown site, a post or listing is not looked up at all", async () => {
    state.host = "nobody.realplatform.com";
    expect((await page("listings/[id]", { id: "l1" })).title).toBe("Listing not found");
    expect((await page("blog/[slug]", { slug: "five-things" })).title).toBe("Post not found");
    expect(state.asked.map(([name]) => name)).not.toContain("listings:portalGet");
    expect(state.asked.map(([name]) => name)).not.toContain("blog:getBySlug");
  });
});
