import { describe, it, expect } from "vitest";
import {
  hasFeatureAccess,
  getEffectiveTier,
  GATED_FEATURES,
} from "../../src/lib/feature-gates";

describe("feature-gates:hasFeatureAccess", () => {
  it("solo cannot access team-tier features", () => {
    expect(hasFeatureAccess("solo", "customDomain")).toBe(false);
    expect(hasFeatureAccess("solo", "teamMembers")).toBe(false);
    expect(hasFeatureAccess("solo", "leadRouting")).toBe(false);
  });

  it("team can access team-tier features", () => {
    expect(hasFeatureAccess("team", "customDomain")).toBe(true);
    expect(hasFeatureAccess("team", "teamMembers")).toBe(true);
    expect(hasFeatureAccess("team", "leadRouting")).toBe(true);
  });

  it("team cannot access brokerage-tier features", () => {
    expect(hasFeatureAccess("team", "brokerageReporting")).toBe(false);
    expect(hasFeatureAccess("team", "apiAccess")).toBe(false);
    expect(hasFeatureAccess("team", "whiteLabel")).toBe(false);
  });

  it("brokerage can access all features", () => {
    for (const key of Object.keys(GATED_FEATURES)) {
      expect(hasFeatureAccess("brokerage", key)).toBe(true);
    }
  });

  it("unknown feature keys are accessible by all tiers", () => {
    expect(hasFeatureAccess("solo", "nonexistent_feature")).toBe(true);
    expect(hasFeatureAccess("team", "nonexistent_feature")).toBe(true);
    expect(hasFeatureAccess("brokerage", "nonexistent_feature")).toBe(true);
  });
});

describe("feature-gates:getEffectiveTier", () => {
  it("trial gets team-tier access regardless of plan tier", () => {
    expect(getEffectiveTier("solo", "trialing")).toBe("team");
  });

  it("active solo stays solo", () => {
    expect(getEffectiveTier("solo", "active")).toBe("solo");
  });

  it("active team stays team", () => {
    expect(getEffectiveTier("team", "active")).toBe("team");
  });

  it("active brokerage stays brokerage", () => {
    expect(getEffectiveTier("brokerage", "active")).toBe("brokerage");
  });

  it("trial with team tier still gets team (no downgrade)", () => {
    expect(getEffectiveTier("team", "trialing")).toBe("team");
  });

  it("past_due retains current tier", () => {
    expect(getEffectiveTier("team", "past_due")).toBe("team");
  });

  it("trial solo can access team features via effective tier", () => {
    const effective = getEffectiveTier("solo", "trialing");
    expect(hasFeatureAccess(effective, "customDomain")).toBe(true);
    expect(hasFeatureAccess(effective, "teamMembers")).toBe(true);
  });
});
