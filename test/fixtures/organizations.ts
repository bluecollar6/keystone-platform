export const TEST_ORG_A = {
  clerkOrgId: "org_test_a",
  name: "Test Realty A",
  ownerId: "user_test_owner_a",
  subdomain: "test-realty-a",
  tier: "solo" as const,
  status: "active" as const,
  createdAt: Date.now(),
};

export const TEST_ORG_B = {
  clerkOrgId: "org_test_b",
  name: "Test Realty B",
  ownerId: "user_test_owner_b",
  subdomain: "test-realty-b",
  tier: "team" as const,
  status: "active" as const,
  createdAt: Date.now(),
};

export const TEST_ORG_TRIAL = {
  clerkOrgId: "org_test_trial",
  name: "Trial Realty",
  ownerId: "user_test_owner_trial",
  subdomain: "trial-realty",
  tier: "solo" as const,
  status: "trialing" as const,
  trialEndsAt: Date.now() + 14 * 24 * 60 * 60 * 1000,
  createdAt: Date.now(),
};

export const TEST_ORG_BROKERAGE = {
  clerkOrgId: "org_test_brokerage",
  name: "Test Brokerage Corp",
  ownerId: "user_test_owner_brokerage",
  subdomain: "test-brokerage",
  tier: "brokerage" as const,
  status: "active" as const,
  createdAt: Date.now(),
};
