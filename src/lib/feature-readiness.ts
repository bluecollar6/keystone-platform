/** Public UI switch; never an authorization or provider-configuration bypass.
 * Defaults to Jennifer's focused test scope. Restart dev / rebuild after changes.
 */
export const developmentFeaturesEnabled =
  process.env.NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES === "true";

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

export function isFeatureRouteAvailable(
  pathname: string,
  includeDevelopment = developmentFeaturesEnabled,
) {
  if (includeDevelopment) return true;
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/dashboard" || path.startsWith("/dashboard/")) {
    return (
      (READY_DASHBOARD_ROUTES as readonly string[]).includes(path) ||
      /^\/dashboard\/(contacts|properties)\/[^/]+$/.test(path)
    );
  }
  return !["/admin", "/portal", "/qr", "/features", "/pricing"].some(
    (root) => path === root || path.startsWith(root + "/"),
  );
}
