/**
 * Feature gating by subscription tier.
 *
 * Features are always VISIBLE in navigation (never hidden).
 * Gated features show an upgrade modal when clicked.
 */

type Tier = "solo" | "team" | "brokerage";

interface Feature {
  name: string;
  description: string;
  minTier: Tier;
}

const TIER_HIERARCHY: Record<Tier, number> = {
  solo: 1,
  team: 2,
  brokerage: 3,
};

/**
 * All tier-gated features.
 */
export const GATED_FEATURES: Record<string, Feature> = {
  customDomain: {
    name: "Custom Domain",
    description:
      "Use your own domain for your branded website. Available on Team and Brokerage plans, or as a $10/mo add-on for Solo.",
    minTier: "team",
  },
  teamMembers: {
    name: "Team Management",
    description:
      "Add team members with roles and permissions. Available on Team and Brokerage plans.",
    minTier: "team",
  },
  leadRouting: {
    name: "Lead Routing",
    description:
      "Automatically route leads to team members based on rules. Available on Team and Brokerage plans.",
    minTier: "team",
  },
  sharedPipelines: {
    name: "Shared Pipelines",
    description:
      "Collaborate on transaction pipelines with your team. Available on Team and Brokerage plans.",
    minTier: "team",
  },
  brokerageReporting: {
    name: "Brokerage Reporting",
    description:
      "Advanced reporting across all agents. Available on Brokerage plan.",
    minTier: "brokerage",
  },
  apiAccess: {
    name: "API Access",
    description:
      "Access the platform API for custom integrations. Available on Brokerage plan.",
    minTier: "brokerage",
  },
  whiteLabel: {
    name: "White Label",
    description:
      "Remove all platform branding. Available on Brokerage plan.",
    minTier: "brokerage",
  },
};

/**
 * Check if a tier has access to a feature.
 */
export function hasFeatureAccess(
  currentTier: Tier,
  featureKey: string
): boolean {
  const feature = GATED_FEATURES[featureKey];
  if (!feature) return true; // Unknown features are accessible

  return TIER_HIERARCHY[currentTier] >= TIER_HIERARCHY[feature.minTier];
}

/**
 * Check if an org is in trial (gets Team-tier access).
 */
export function getEffectiveTier(
  tier: Tier,
  status: string
): Tier {
  if (status === "trialing") return "team"; // Trial grants Team access
  return tier;
}
