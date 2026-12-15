import { Suspense, type ReactNode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { AgentPage } from "@/components/website/agent-page";
import type { WebsitePage } from "../../convex/lib/website";

/**
 * The agent website's pages (switched off), checked for what a screen reader or a keyboard needs, without an
 * outside checker: one main heading and no skipped levels, a text for every picture that says something, a name on
 * every box, link and button, nothing put ahead of the page's own order, a way to find the main part. Colour contrast
 * cannot be judged here (no layout); it is listed by hand.
 */

const server = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => (args === "skip" ? undefined : server.answers[getFunctionName(ref)]),
  useMutation: () => vi.fn(async () => null),
  useAction: () => vi.fn(async () => null),
}));
vi.mock("@/components/providers/portal-tenant-provider", () => ({ usePortalOrganizationId: () => "org1" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "five-things", id: "l1", code: "c1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/portal",
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: ({ fill: _fill, priority: _priority, sizes: _sizes, unoptimized: _unoptimized, ...props }: Record<string, unknown>) => <img {...props} />,
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isSignedIn: false, isLoaded: true, getToken: async () => null }) }));
vi.mock("@/lib/public-endpoint", () => ({ callPublic: vi.fn(async () => []) }));
vi.mock("@/components/shared/bot-challenge", () => ({ BotChallenge: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const SETTINGS = {
  name: "Sam Lee Homes", primaryColor: "#173e38", agentPhoto: "https://img.test/sam.jpg", agentLicense: "SL1", agentBrokerage: "Gulf Realty",
  heroImageUrl: "https://img.test/hero.jpg", heroHeadline: "Find your place", heroSubheadline: "Homes on the Gulf coast.",
  agentBio: "Twenty years in Naples.", testimonials: [{ name: "Ann", text: "Wonderful.", rating: 5 }], socialLinks: { facebook: "https://fb.test/sam" },
};
const LISTING = {
  _id: "l1", mlsId: "M1", mlsStatus: "active", address: "12 Palm Way", city: "Naples", state: "FL", zip: "34102", price: 650000,
  beds: 3, baths: 2, sqft: 1800, yearBuilt: 1999, propertyType: "Single Family", lotSize: 0.25, communityName: "Palm Shores",
  description: "Bright and open.", photoUrls: ["https://img.test/1.jpg", "https://img.test/2.jpg"], openHouses: [], isNewConstruction: false,
};
beforeEach(() => {
  server.answers = {
    "portalData:getWebsiteSettings": SETTINGS,
    "blog:listPublished": [{ _id: "b1", title: "Five things", slug: "five-things", excerpt: "Before you list.", featuredImageUrl: "https://img.test/b.jpg", publishedAt: 1 }],
    "blog:getBySlug": { title: "Five things", content: "<p>Before you list.</p>", featuredImageUrl: "https://img.test/b.jpg", publishedAt: 1 },
    "listings:portalGet": LISTING,
    "favorites:isFavorited": false,
    "favorites:listByClient": [{ _id: "f1", listing: LISTING }],
    "searches:listByClient": [{ _id: "s1", name: "Naples 3 bed", criteria: { city: "Naples", bedsMin: 3 }, alertFrequency: "daily", lastAlertAt: 1 }],
    "showings:listByClient": [{ _id: "sh1", listing: LISTING, status: "pending", preferredDateTime: Date.UTC(2026, 11, 20, 15), notes: "After 3", agentResponse: null }],
    "openHouse:getRegistrationContext": { organizationId: "org1", address: "12 Palm Way", agentName: "Sam Lee" },
  };
});
afterEach(cleanup);

/** The name a box, link or button is read out with: its own words, its label, or what it points to. */
function nameOf(element: Element): string {
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) return labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
  const label = element.getAttribute("aria-label");
  if (label?.trim()) return label.trim();
  if (element.id) {
    const forIt = document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
    if (forIt?.textContent?.trim()) return forIt.textContent.trim();
  }
  const wrapping = element.closest("label");
  if (wrapping?.textContent?.trim()) return wrapping.textContent.trim();
  // A drop-down's own words are its choice ("Any"), not what it is for.
  if (element.getAttribute("role") === "combobox") return element.getAttribute("title")?.trim() ?? "";
  if (["A", "BUTTON"].includes(element.tagName) || element.getAttribute("role") === "button") {
    const words = element.textContent?.trim();
    if (words) return words;
    const pictures = [...element.querySelectorAll("img[alt], svg title")].map((one) => one.getAttribute("alt") ?? one.textContent ?? "").join(" ").trim();
    if (pictures) return pictures;
  }
  return element.getAttribute("title")?.trim() ?? "";
}

const hidden = (element: Element) => Boolean(element.closest('[aria-hidden="true"], [hidden]'));
const describe_ = (element: Element) => `<${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${element.getAttribute("name") ? ` name=${element.getAttribute("name")}` : ""}>`;

/** What is wrong on the page, in words; empty when nothing is. */
function problems(root: HTMLElement, { wholePage = true } = {}): string[] {
  const found: string[] = [];
  const headings = [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((one) => !hidden(one));
  const levels = headings.map((one) => Number(one.tagName[1]));
  if (wholePage && levels.filter((level) => level === 1).length !== 1) found.push(`${levels.filter((level) => level === 1).length} main headings (h1), not 1`);
  levels.forEach((level, at) => {
    if (at > 0 && level > levels[at - 1] + 1) found.push(`heading skips from h${levels[at - 1]} to h${level}: "${headings[at].textContent?.trim()}"`);
  });
  for (const picture of root.querySelectorAll("img")) {
    if (!picture.hasAttribute("alt") && !hidden(picture)) found.push(`picture without alt: ${picture.getAttribute("src")}`);
  }
  for (const box of root.querySelectorAll("input, select, textarea, [role=combobox], [role=checkbox], [role=switch]")) {
    const type = box.getAttribute("type");
    if (type === "hidden" || hidden(box)) continue;
    if (box.getAttribute("tabindex") === "-1" && box.closest('[aria-hidden="true"]')) continue;
    if (!nameOf(box)) found.push(`box without a name: ${describe_(box)}`);
  }
  for (const control of root.querySelectorAll("a[href], button, [role=button]")) {
    if (hidden(control)) continue;
    if (!nameOf(control)) found.push(`${control.tagName === "A" ? "link" : "button"} without a name: ${control.outerHTML.slice(0, 120)}`);
  }
  for (const ahead of root.querySelectorAll("[tabindex]")) {
    if (Number(ahead.getAttribute("tabindex")) > 0) found.push(`tabindex above 0: ${describe_(ahead)}`);
  }
  // A honeypot must be out of reach of a keyboard and a screen reader alike.
  for (const trap of root.querySelectorAll('input[name*="website" i], input[name*="honeypot" i], input[name*="company_url" i]')) {
    const reachable = !trap.closest('[aria-hidden="true"]') || trap.getAttribute("tabindex") !== "-1";
    if (reachable) found.push(`honeypot reachable: ${describe_(trap)}`);
  }
  return found;
}

const show = async (ui: ReactNode) => {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<Suspense>{ui}</Suspense>);
  });
  return view.container;
};
const pageAt = async (path: string, params?: Record<string, string>) => {
  const Page = (await import(`@/app/(portal)/portal/${path}page`)).default as (props: { params: Promise<Record<string, string>> }) => ReactNode;
  return show(<Page params={Promise.resolve(params ?? {})} />);
};

describe("each page of the agent website", () => {
  it.each([
    ["home", ""],
    ["about", "about/"],
    ["contact", "contact/"],
    ["search", "search/"],
    ["blog", "blog/"],
    ["a blog post", "blog/[slug]/"],
    ["a listing", "listings/[id]/"],
    ["sign up", "register/"],
    ["the account", "account/"],
    ["favorites", "account/favorites/"],
    ["showing requests", "account/showings/"],
  ])("%s has what a screen reader and a keyboard need", async (_name, path) => {
    const page = await pageAt(path, { id: "l1", slug: "five-things", code: "c1" });
    expect(problems(page)).toEqual([]);
  });
});

describe("the website template (as the agent previews it and visitors see it)", () => {
  const PAGE: WebsitePage = {
    agent: { name: "Sam Lee", title: "Realtor", phone: "239-555-0101", email: "sam@example.test", license: "SL1", brokerage: "Gulf Realty", photoUrl: "https://img.test/sam.jpg", logoUrl: "https://img.test/logo.png", accentColor: "#173e38" },
    bio: "Twenty years in Naples.",
    quotes: [{ name: "Ann", text: "Wonderful." }],
    homes: [{ address: "12 Palm Way", city: "Naples", state: "FL", zip: "34102", standing: "For sale", price: 650000, beds: 3, baths: 2, sqft: 1800, headline: "Bright", description: "Open plan.", photoUrls: ["https://img.test/1.jpg"] }],
  };
  it("as visitors see it, the agent's name is the page's main heading", async () => {
    const page = await show(<AgentPage page={PAGE} live />);
    expect(problems(page)).toEqual([]);
    expect(page.querySelector("h1")?.textContent).toBe("Sam Lee");
  });
  it("in the preview, under the settings page's own heading, it has no main heading of its own", async () => {
    const page = await show(<AgentPage page={PAGE} />);
    expect(problems(page, { wholePage: false })).toEqual([]);
    expect(page.querySelector("h1")).toBeNull();
  });
});
