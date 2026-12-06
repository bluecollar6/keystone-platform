import {
  developmentFeaturesEnabled,
  isFeatureRouteAvailable,
} from "./feature-readiness";

export const CORE_NAVIGATION = [
  { href: "/dashboard", label: "Today" },
  { href: "/dashboard/properties", label: "Properties" },
  { href: "/dashboard/contacts", label: "Contacts" },
  { href: "/dashboard/content", label: "Content" },
  { href: "/dashboard/tasks", label: "Tasks" },
  { href: "/dashboard/personalize", label: "Personalize" },
  { href: "/dashboard/transactions", label: "Transactions" },
  ...(!developmentFeaturesEnabled
    ? [{ href: "/dashboard/settings", label: "Settings" }]
    : []),
].filter((item) => isFeatureRouteAvailable(item.href));
export const NAVIGATION_GROUPS = [
  {
    label: "Marketing",
    links: [
      { href: "/dashboard/campaigns", label: "Campaigns" },
      { href: "/dashboard/templates", label: "Email templates" },
      { href: "/dashboard/newsletters", label: "Newsletters" },
      { href: "/dashboard/qrcodes", label: "QR codes" },
      { href: "/dashboard/social", label: "Social" },
      { href: "/dashboard/audiences", label: "Audiences" },
      { href: "/dashboard/flyers", label: "Property flyers" },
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
        (developmentFeaturesEnabled || item.href !== "/dashboard/settings"),
    ),
  }))
  .filter((group) => group.links.length > 0);
export function isNavigationActive(pathname: string, href: string) {
  return href === "/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(href + "/");
}
