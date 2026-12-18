import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OLD_PAGES,
  SCREEN_ADDRESSES,
  SWITCHES,
  featureOn,
  isFeatureRouteAvailable,
  oldPageShown,
  screenOf,
  type SwitchKey,
} from "@/lib/feature-readiness";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
const ready = [
  "/dashboard",
  "/dashboard/contacts",
  "/dashboard/contacts/import",
  "/dashboard/contacts/sample-id",
  "/dashboard/properties",
  "/dashboard/properties/sample-id",
  "/dashboard/tasks",
  "/dashboard/settings",
  "/dashboard/settings/tags",
  "/dashboard/onboarding",
];
/** The screens switched on, each once a new person had used it in a real browser and nothing on it was untrue. */
const ON: SwitchKey[] = ["templates", "campaigns", "transactions", "taskLinkTransaction", "blog", "social", "showings", "settingsIntegrations", "contactTabs"];
/** Their addresses, open now to everyone. */
const opened = [
  "/dashboard/templates",
  "/dashboard/templates/new",
  "/dashboard/templates/sample",
  "/dashboard/campaigns",
  "/dashboard/campaigns/new",
  "/dashboard/campaigns/sample",
  "/dashboard/transactions",
  "/dashboard/transactions/new",
  "/dashboard/transactions/sample",
  "/dashboard/blog",
  "/dashboard/blog/new",
  "/dashboard/blog/sample",
  "/dashboard/social",
  "/dashboard/showings",
  "/dashboard/settings/integrations",
];
const withheld = [
  "/dashboard/newsletters",
  "/dashboard/qrcodes",
  "/dashboard/audiences",
  "/dashboard/alerts",
  "/dashboard/settings/billing",
  "/dashboard/settings/team",
  "/dashboard/settings/domain",
  "/dashboard/settings/website",
  "/admin",
  "/admin/organizations",
  "/portal",
  "/portal/account/favorites",
  "/qr/sample",
  "/open-house/sample",
  "/pricing",
  "/features",
];
it.each(ready)(
  "retains ready route %s with development features off",
  (path) => {
    expect(isFeatureRouteAvailable(path, false)).toBe(true);
    expect(isFeatureRouteAvailable(path + "/", false)).toBe(true);
  },
);
it.each(withheld)(
  "blocks direct access to withheld route %s until enabled",
  (path) => {
    expect(isFeatureRouteAvailable(path, false)).toBe(false);
    expect(isFeatureRouteAvailable(path, true)).toBe(true);
  },
);
it.each(opened)("opens switched-on route %s to everyone", (path) => {
  expect(isFeatureRouteAvailable(path, false)).toBe(true);
  expect(isFeatureRouteAvailable(path + "/", false)).toBe(true);
  expect(isFeatureRouteAvailable(path, true)).toBe(true);
});
describe("H0 (a): a switch per hidden screen and piece", () => {
  const keys = Object.keys(SWITCHES) as SwitchKey[];
  const allOff = Object.fromEntries(keys.map((key) => [key, false])) as Record<SwitchKey, boolean>;
  const screens = Object.entries(SCREEN_ADDRESSES) as [SwitchKey, string[]][];

  it("exactly Templates, Campaigns, Deals, the task form's deal link, Blog, Planned posts, Showings, Connections and the contact page's tabs are on; every other switch is off, so nothing else shows that did not show before", () => {
    expect(SWITCHES).toEqual({ ...allOff, ...Object.fromEntries(ON.map((key) => [key, true])) });
    for (const key of keys) expect(featureOn(key, SWITCHES, false)).toBe(ON.includes(key));
    for (const [key, roots] of screens) {
      for (const root of roots) {
        expect(isFeatureRouteAvailable(root, false)).toBe(ON.includes(key));
        expect(isFeatureRouteAvailable(`${root}/sample`, false)).toBe(ON.includes(key));
      }
    }
    for (const page of OLD_PAGES) expect(oldPageShown(page, false)).toBe(false);
  });

  it("every opened address belongs to a screen that is on", () => {
    for (const path of opened) expect(ON).toContain(screenOf(path));
  });

  it("every hidden address has a screen switch", () => {
    for (const path of withheld) expect(screenOf(path.replace(/\/+$/, ""))).not.toBeNull();
  });

  it("for developers everything is on, as before: every switch, address and old page", () => {
    for (const key of keys) expect(featureOn(key, allOff, true)).toBe(true);
    for (const [, roots] of screens) for (const root of roots) expect(isFeatureRouteAvailable(root, true, allOff)).toBe(true);
    for (const page of OLD_PAGES) expect(oldPageShown(page, true)).toBe(true);
  });

  it("one screen switched on opens exactly its own addresses and nothing else", () => {
    for (const [key, roots] of screens) {
      const one = { ...allOff, [key]: true };
      for (const root of roots) expect(isFeatureRouteAvailable(`${root}/sample`, false, one)).toBe(true);
      for (const [other, otherRoots] of screens) {
        if (other === key) continue;
        for (const root of otherRoots) expect(isFeatureRouteAvailable(root, false, one)).toBe(false);
      }
      for (const path of ready) expect(isFeatureRouteAvailable(path, false, one)).toBe(true);
      expect(isFeatureRouteAvailable("/dashboard/future-feature", false, one)).toBe(false);
    }
  });

  it("no switch shows an old page: the old pages are not switches", () => {
    for (const page of OLD_PAGES) expect(keys).not.toContain(page);
    // Settings: the finished page owns its address; no screen switch does.
    expect(screenOf("/dashboard/settings")).toBeNull();
    expect(screenOf("/dashboard")).toBeNull();
  });
});

it("defaults new dashboard routes to withheld and preserves auth/legal", () => {
  expect(isFeatureRouteAvailable("/dashboard/future-feature", false)).toBe(
    false,
  );
  for (const path of ["/", "/sign-in", "/sign-up", "/privacy", "/terms"])
    expect(isFeatureRouteAvailable(path, false)).toBe(true);
});
it.each([undefined, "false", "TRUE", "1"])(
  "requires explicit lowercase true; received %s",
  async (value) => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES", value);
    vi.resetModules();
    expect(
      (await import("@/lib/feature-readiness")).developmentFeaturesEnabled,
    ).toBe(false);
  },
);
it("keeps desktop/mobile navigation derived from the same scope and restores full development navigation", async () => {
  vi.stubEnv("NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES", "false");
  vi.resetModules();
  const beta = await import("@/lib/navigation");
  // Four areas, each with only the screens that are on; Personalize and Settings small at the right.
  expect(beta.NAVIGATION_AREAS).toEqual([
    { key: "today", label: "Today", href: "/dashboard", screens: [] },
    {
      key: "people",
      label: "People",
      href: "/dashboard/contacts",
      screens: [
        { href: "/dashboard/contacts", label: "Contacts" },
        { href: "/dashboard/tasks", label: "Tasks" },
        { href: "/dashboard/campaigns", label: "Campaigns" },
        { href: "/dashboard/templates", label: "Email templates" },
      ],
    },
    {
      key: "properties",
      label: "Properties",
      href: "/dashboard/properties",
      screens: [
        { href: "/dashboard/properties", label: "Properties" },
        { href: "/dashboard/showings", label: "Showings" },
        { href: "/dashboard/transactions", label: "Deals" },
        { href: "/dashboard/content", label: "Content" },
      ],
    },
    {
      key: "marketing",
      label: "Marketing",
      href: "/dashboard/social",
      screens: [
        { href: "/dashboard/social", label: "Planned posts" },
        { href: "/dashboard/blog", label: "Blog" },
      ],
    },
  ]);
  expect(beta.UTILITY_LINKS.map((item) => item.label)).toEqual(["Personalize", "Settings"]);
  vi.stubEnv("NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES", "true");
  vi.resetModules();
  const dev = await import("@/lib/navigation");
  // Everything on: the hidden screens join their areas; Website, Team and Billing are reached from Settings.
  expect(dev.NAVIGATION_AREAS.map((area) => [area.label, area.screens.map((screen) => screen.label)])).toEqual([
    ["Today", []],
    ["People", ["Contacts", "Tasks", "Campaigns", "Email templates", "Newsletters", "Notifications"]],
    ["Properties", ["Properties", "Showings", "Deals", "Content"]],
    ["Marketing", ["Planned posts", "Blog", "QR codes", "Audiences"]],
  ]);
  expect(dev.UTILITY_LINKS.map((item) => item.label)).toEqual(["Personalize", "Settings"]);
});
