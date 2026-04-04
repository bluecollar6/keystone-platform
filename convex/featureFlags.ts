import { type QueryCtx } from "./_generated/server";
import { type Id } from "./_generated/dataModel";

/**
 * Check whether a feature flag is enabled for a given organization.
 *
 * Scope logic:
 * - global: enabled for everyone
 * - tier: enabled for orgs on matching tiers
 * - org: enabled for specific org IDs
 * - percentage: enabled for a percentage of orgs (deterministic hash)
 */
export async function isFeatureEnabled(
  ctx: QueryCtx,
  orgId: Id<"organizations">,
  featureName: string
): Promise<boolean> {
  const flag = await ctx.db
    .query("featureFlags")
    .withIndex("by_name", (q) => q.eq("name", featureName))
    .unique();

  if (!flag || !flag.isEnabled) {
    return false;
  }

  switch (flag.scope) {
    case "global":
      return true;

    case "tier": {
      if (!flag.tiers || flag.tiers.length === 0) return false;
      const org = await ctx.db.get(orgId);
      if (!org) return false;
      return flag.tiers.includes(org.tier);
    }

    case "org":
      return flag.orgIds?.includes(orgId) ?? false;

    case "percentage": {
      if (flag.percentage === undefined) return false;
      // Deterministic: hash the orgId to get a stable 0-99 value
      const hash = simpleHash(orgId);
      return hash < flag.percentage;
    }

    default:
      return false;
  }
}

/**
 * Simple deterministic hash that maps a string to 0-99.
 * Used for percentage-based feature flag rollouts.
 */
function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32-bit integer
  }
  return Math.abs(hash) % 100;
}
