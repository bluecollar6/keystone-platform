/** Public UI switch; never an authorization or provider-configuration bypass.
 * Defaults to Jennifer's focused test scope. Restart dev / rebuild after changes.
 * For developers it turns everything on: every switch below, and the old pages.
 */
export const developmentFeaturesEnabled =
  process.env.NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES === "true";

/**
 * One switch per hidden screen and per hidden piece of a finished screen, all off. A screen is switched on here,
 * one at a time, once nothing on it is untrue. Plain TypeScript: the proxy reads it at the edge.
 */
export const SWITCHES = {
  // Screens (each owns the addresses in SCREEN_ADDRESSES).
  transactions: false,
  templates: false,
  campaigns: false,
  newsletters: false,
  qrcodes: false,
  social: false,
  blog: false,
  audiences: false,
  showings: false,
  alerts: false,
  settingsTeam: false,
  settingsBilling: false,
  settingsDomain: false,
  settingsWebsite: false,
  settingsTexting: false,
  settingsIntegrations: false,
  admin: false,
  portal: false,
  qr: false,
  /** The public page an open house's visitors sign in on (/open-house/<code>). */
  openHouseSignIn: false,
  features: false,
  pricing: false,
  /** The agent's own website on their subdomain or custom domain. */
  agentWebsite: false,
  // Pieces of finished screens.
  /** Contact page: the Household, Timeline, Activity and Deals tabs. */
  contactTabs: false,
  /** Contact page: Compose email. */
  contactCompose: false,
  /** Contact page: Compose SMS and what the contact agreed to about texts. */
  contactTexting: false,
  /** Contact page: the email and phone check badges. */
  verifyBadges: false,
  /** The behavioural score: on the contact page, as a Contacts sort, and in the import insights. */
  behaviouralScore: false,
  /** Import insights: the card with no birthdays this week, and the not-reached-in-90-days line. */
  importInsights: false,
  /** New and edit task: Link Transaction. */
  taskLinkTransaction: false,
} satisfies Record<string, boolean>;
export type SwitchKey = keyof typeof SWITCHES;

/** The addresses each screen switch owns: the address itself and everything under it. */
export const SCREEN_ADDRESSES = {
  transactions: ["/dashboard/transactions"],
  templates: ["/dashboard/templates"],
  campaigns: ["/dashboard/campaigns"],
  newsletters: ["/dashboard/newsletters"],
  qrcodes: ["/dashboard/qrcodes"],
  social: ["/dashboard/social"],
  blog: ["/dashboard/blog"],
  audiences: ["/dashboard/audiences"],
  showings: ["/dashboard/showings"],
  alerts: ["/dashboard/alerts"],
  settingsTeam: ["/dashboard/settings/team"],
  settingsBilling: ["/dashboard/settings/billing"],
  settingsDomain: ["/dashboard/settings/domain"],
  settingsWebsite: ["/dashboard/settings/website"],
  settingsTexting: ["/dashboard/settings/texting"],
  settingsIntegrations: ["/dashboard/settings/integrations"],
  admin: ["/admin"],
  portal: ["/portal"],
  qr: ["/qr"],
  openHouseSignIn: ["/open-house"],
  features: ["/features"],
  pricing: ["/pricing"],
} satisfies Partial<Record<SwitchKey, string[]>>;

/** On for developers (everything), or when its own switch is. */
export function featureOn(key: SwitchKey, switches: Record<SwitchKey, boolean> = SWITCHES, includeDevelopment = developmentFeaturesEnabled) {
  return includeDevelopment || switches[key];
}

/**
 * Older versions of finished pages, shown in place of the finished page only to developers. No switch above ever
 * shows them; they are to be removed once their useful parts are in the finished pages.
 */
export const OLD_PAGES = ["today", "settingsOverview", "onboarding", "marketingHome"] as const;
export type OldPage = (typeof OLD_PAGES)[number];
export function oldPageShown(_page: OldPage, includeDevelopment = developmentFeaturesEnabled) {
  return includeDevelopment;
}

export const READY_DASHBOARD_ROUTES = [
  "/dashboard",
  "/dashboard/properties",
  "/dashboard/contacts",
  "/dashboard/content",
  "/dashboard/contacts/import",
  "/dashboard/tasks",
  "/dashboard/personalize",
  "/dashboard/settings",
  "/dashboard/settings/tags",
  "/dashboard/onboarding",
] as const;

/** The screen switch that owns an address, if any. */
export function screenOf(path: string): SwitchKey | null {
  for (const [key, roots] of Object.entries(SCREEN_ADDRESSES) as [SwitchKey, string[]][]) {
    if (roots.some((root) => path === root || path.startsWith(root + "/"))) return key;
  }
  return null;
}

export function isFeatureRouteAvailable(
  pathname: string,
  includeDevelopment = developmentFeaturesEnabled,
  switches: Record<SwitchKey, boolean> = SWITCHES,
) {
  if (includeDevelopment) return true;
  const path = pathname.replace(/\/+$/, "") || "/";
  const screen = screenOf(path);
  if (path === "/dashboard" || path.startsWith("/dashboard/")) {
    return (
      (READY_DASHBOARD_ROUTES as readonly string[]).includes(path) ||
      /^\/dashboard\/(contacts|properties)\/[^/]+$/.test(path) ||
      (screen !== null && switches[screen])
    );
  }
  return screen === null || switches[screen];
}
