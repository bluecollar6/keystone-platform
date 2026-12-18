import { isFeatureRouteAvailable } from "./feature-readiness";

export type AreaKey = "today" | "people" | "properties" | "marketing";
export type NavigationLink = { href: string; label: string };
export type NavigationArea = { key: AreaKey; label: string; href: string; screens: NavigationLink[] };

// The top bar's four words, each with the screens of its second row. A screen that is switched off never shows,
// and an area left with no screens is not shown; Today has no second row.
const AREAS: { key: AreaKey; label: string; screens: NavigationLink[] }[] = [
  { key: "today", label: "Today", screens: [] },
  {
    key: "people",
    label: "People",
    screens: [
      { href: "/dashboard/contacts", label: "Contacts" },
      { href: "/dashboard/tasks", label: "Tasks" },
      { href: "/dashboard/campaigns", label: "Campaigns" },
      { href: "/dashboard/templates", label: "Email templates" },
      { href: "/dashboard/newsletters", label: "Newsletters" },
      { href: "/dashboard/alerts", label: "Notifications" },
    ],
  },
  {
    key: "properties",
    label: "Properties",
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
    screens: [
      { href: "/dashboard/social", label: "Planned posts" },
      { href: "/dashboard/blog", label: "Blog" },
      { href: "/dashboard/qrcodes", label: "QR codes" },
      { href: "/dashboard/audiences", label: "Audiences" },
    ],
  },
];

/** Each area's word, as the menu shows it; the page shell's eyebrow uses the same words. */
export const AREA_LABELS = Object.fromEntries(AREAS.map((area) => [area.key, area.label])) as Record<AreaKey, string>;

/** The areas with only the screens `available` lets through; each opens at its first screen. */
export function buildAreas(available: (href: string) => boolean): NavigationArea[] {
  return AREAS.flatMap((area) => {
    if (area.key === "today") return [{ ...area, href: "/dashboard" }];
    const screens = area.screens.filter((screen) => available(screen.href));
    return screens.length > 0 ? [{ ...area, href: screens[0].href, screens }] : [];
  });
}

export const NAVIGATION_AREAS = buildAreas((href) => isFeatureRouteAvailable(href));

// Small at the right of the top bar. Website, Team and Billing are reached from Settings.
export const UTILITY_LINKS: NavigationLink[] = [
  { href: "/dashboard/personalize", label: "Personalize" },
  { href: "/dashboard/settings", label: "Settings" },
].filter((item) => isFeatureRouteAvailable(item.href));

export function isNavigationActive(pathname: string, href: string) {
  return href === "/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(href + "/");
}

/**
 * The area a page belongs to, from its address: a contact page is People, a deal page is Properties.
 * Today, Personalize, Settings, onboarding and any address no area knows have none, so no second row shows.
 */
export function areaOf(pathname: string): AreaKey | null {
  const area = AREAS.find((each) => each.screens.some((screen) => isNavigationActive(pathname, screen.href)));
  return area ? area.key : null;
}
