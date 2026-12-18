import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// The dashboard's top menu as four areas (Today, People, Properties, Marketing), each with its screens in a second row.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function navigation(development: boolean) {
  vi.stubEnv("NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES", development ? "true" : "false");
  vi.resetModules();
  return await import("@/lib/navigation");
}

const shape = (areas: { key: string; label: string; href: string; screens: { label: string }[] }[]) =>
  areas.map((area) => [area.key, area.label, area.href, area.screens.map((screen) => screen.label)]);

describe("the four areas", () => {
  it("with only the screens that are on, each area opening at its first screen", async () => {
    const { NAVIGATION_AREAS, UTILITY_LINKS } = await navigation(false);
    expect(shape(NAVIGATION_AREAS)).toEqual([
      ["today", "Today", "/dashboard", []],
      ["people", "People", "/dashboard/contacts", ["Contacts", "Tasks", "Campaigns", "Email templates"]],
      ["properties", "Properties", "/dashboard/properties", ["Properties", "Showings", "Deals", "Content"]],
      ["marketing", "Marketing", "/dashboard/social", ["Planned posts", "Blog"]],
    ]);
    expect(UTILITY_LINKS).toEqual([
      { href: "/dashboard/personalize", label: "Personalize" },
      { href: "/dashboard/settings", label: "Settings" },
    ]);
  });

  it("with everything on, the hidden screens join their areas; Settings stays the small word at the right", async () => {
    const { NAVIGATION_AREAS, UTILITY_LINKS } = await navigation(true);
    expect(shape(NAVIGATION_AREAS)).toEqual([
      ["today", "Today", "/dashboard", []],
      ["people", "People", "/dashboard/contacts", ["Contacts", "Tasks", "Campaigns", "Email templates", "Newsletters", "Notifications"]],
      ["properties", "Properties", "/dashboard/properties", ["Properties", "Showings", "Deals", "Content"]],
      ["marketing", "Marketing", "/dashboard/social", ["Planned posts", "Blog", "QR codes", "Audiences"]],
    ]);
    expect(UTILITY_LINKS.map((link) => link.label)).toEqual(["Personalize", "Settings"]);
  });

  it("drops an area whose screens are all off, and opens an area at its first screen that is on", async () => {
    const { buildAreas } = await navigation(false);
    const marketing = ["/dashboard/social", "/dashboard/blog", "/dashboard/qrcodes", "/dashboard/audiences"];
    const areas = buildAreas((href) => !marketing.includes(href) && href !== "/dashboard/contacts");
    expect(shape(areas)).toEqual([
      ["today", "Today", "/dashboard", []],
      ["people", "People", "/dashboard/tasks", ["Tasks", "Campaigns", "Email templates", "Newsletters", "Notifications"]],
      ["properties", "Properties", "/dashboard/properties", ["Properties", "Showings", "Deals", "Content"]],
    ]);
  });
});

describe("the area comes from the address", () => {
  it.each([
    ["/dashboard", null],
    ["/dashboard/contacts", "people"],
    ["/dashboard/contacts/import", "people"],
    ["/dashboard/contacts/abc123", "people"],
    ["/dashboard/tasks", "people"],
    ["/dashboard/campaigns/new", "people"],
    ["/dashboard/templates/abc", "people"],
    ["/dashboard/newsletters/abc", "people"],
    ["/dashboard/alerts", "people"],
    ["/dashboard/properties/abc", "properties"],
    ["/dashboard/showings", "properties"],
    ["/dashboard/transactions/abc", "properties"],
    ["/dashboard/transactions/new", "properties"],
    ["/dashboard/content", "properties"],
    ["/dashboard/social", "marketing"],
    ["/dashboard/blog/new", "marketing"],
    ["/dashboard/qrcodes", "marketing"],
    ["/dashboard/audiences", "marketing"],
    ["/dashboard/personalize", null],
    ["/dashboard/settings", null],
    ["/dashboard/settings/team", null],
    ["/dashboard/onboarding", null],
    ["/dashboard/contactsheet", null],
    ["/dashboard/not-a-screen", null],
  ])("%s is %s", async (pathname, area) => {
    const { areaOf } = await navigation(true);
    expect(areaOf(pathname)).toBe(area);
  });

  it("every dashboard page is placed: in an area, or on the short list of pages with no second row", async () => {
    const { areaOf } = await navigation(true);
    const root = path.resolve(__dirname, "../../src/app/(dashboard)");
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name === "page.tsx") pages.push("/" + path.relative(root, dir).split(path.sep).join("/"));
      }
    };
    walk(root);
    expect(pages.length).toBeGreaterThan(30);
    const noRow = (page: string) =>
      page === "/dashboard" ||
      page === "/dashboard/onboarding" ||
      page === "/dashboard/personalize" ||
      page === "/dashboard/settings" ||
      page.startsWith("/dashboard/settings/");
    const unplaced = pages.filter((page) => !noRow(page) && areaOf(page.replace(/\[[^\]]+\]/g, "sample-id")) === null);
    expect(unplaced).toEqual([]);
  });
});
