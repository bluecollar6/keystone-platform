import {
  isFeatureRouteAvailable,
  oldPageShown,
} from "./feature-readiness";

// Where Settings sits goes with the old Settings overview: the main row today, the More group with the old page.
const oldSettings = oldPageShown("settingsOverview");

export const CORE_NAVIGATION = [
  { href: "/dashboard", label: "Today" },
  { href: "/dashboard/properties", label: "Properties" },
  { href: "/dashboard/contacts", label: "Contacts" },
  { href: "/dashboard/content", label: "Content" },
  { href: "/dashboard/tasks", label: "Tasks" },
  { href: "/dashboard/personalize", label: "Personalize" },
  { href: "/dashboard/transactions", label: "Deals" },
  ...(!oldSettings
    ? [{ href: "/dashboard/settings", label: "Settings" }]
    : []),
].filter((item) => isFeatureRouteAvailable(item.href));
export const NAVIGATION_GROUPS = [
  // Named for what people look for: their emails. The other marketing screens have their own group, shown only once
  // one of them is switched on.
  {
    label: "Email",
    links: [
      { href: "/dashboard/campaigns", label: "Campaigns" },
      { href: "/dashboard/templates", label: "Email templates" },
      { href: "/dashboard/newsletters", label: "Newsletters" },
    ],
  },
  {
    label: "Marketing",
    links: [
      { href: "/dashboard/qrcodes", label: "QR codes" },
      { href: "/dashboard/social", label: "Planned posts" },
      { href: "/dashboard/blog", label: "Blog" },
      { href: "/dashboard/audiences", label: "Audiences" },
    ],
  },
  {
    label: "More",
    links: [
      { href: "/dashboard/showings", label: "Showings" },
      { href: "/dashboard/settings/website", label: "Website" },
      { href: "/dashboard/alerts", label: "Notifications" },
      { href: "/dashboard/settings", label: "Settings" },
    ],
  },
]
  .map((group) => ({
    ...group,
    links: group.links.filter(
      (item) =>
        isFeatureRouteAvailable(item.href) &&
        (oldSettings || item.href !== "/dashboard/settings"),
    ),
  }))
  .filter((group) => group.links.length > 0);
export function isNavigationActive(pathname: string, href: string) {
  return href === "/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(href + "/");
}
