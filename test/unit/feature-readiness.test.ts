import { afterEach, expect, it, vi } from "vitest";
import { isFeatureRouteAvailable } from "@/lib/feature-readiness";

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
const withheld = [
  "/dashboard/transactions",
  "/dashboard/transactions/sample",
  "/dashboard/templates",
  "/dashboard/templates/new",
  "/dashboard/templates/sample",
  "/dashboard/campaigns",
  "/dashboard/newsletters",
  "/dashboard/qrcodes",
  "/dashboard/social",
  "/dashboard/audiences",
  "/dashboard/flyers",
  "/dashboard/showings",
  "/dashboard/alerts",
  "/dashboard/debug",
  "/dashboard/settings/billing",
  "/dashboard/settings/team",
  "/dashboard/settings/domain",
  "/dashboard/settings/website",
  "/dashboard/settings/integrations",
  "/admin",
  "/admin/feature-flags",
  "/portal",
  "/portal/account/favorites",
  "/qr/sample",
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
  expect(beta.CORE_NAVIGATION.map((item) => item.label)).toEqual([
    "Today",
    "Properties",
    "Contacts",
    "Content",
    "Tasks",
    "Personalize",
    "Settings",
  ]);
  expect(beta.NAVIGATION_GROUPS).toEqual([]);
  vi.stubEnv("NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES", "true");
  vi.resetModules();
  const dev = await import("@/lib/navigation");
  expect(
    dev.CORE_NAVIGATION.some((item) => item.label === "Transactions"),
  ).toBe(true);
  expect(
    dev.NAVIGATION_GROUPS.some((group) => group.label === "Marketing"),
  ).toBe(true);
});
