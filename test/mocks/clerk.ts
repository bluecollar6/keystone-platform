/**
 * Mock Clerk webhook payloads (Svix-signed events).
 */

export const MOCK_CLERK_ORGANIZATION_CREATED = {
  type: "organization.created",
  data: {
    id: "org_test_new",
    name: "New Realty Group",
    slug: "new-realty-group",
    created_at: Date.now(),
    updated_at: Date.now(),
    created_by: "user_test_creator",
    public_metadata: {},
    private_metadata: {},
    max_allowed_memberships: 5,
  },
  object: "event",
};

export const MOCK_CLERK_USER_CREATED = {
  type: "user.created",
  data: {
    id: "user_test_new",
    email_addresses: [
      {
        id: "idn_test_001",
        email_address: "newagent@example.com",
        verification: { status: "verified" },
      },
    ],
    primary_email_address_id: "idn_test_001",
    first_name: "New",
    last_name: "Agent",
    profile_image_url: "",
    created_at: Date.now(),
    updated_at: Date.now(),
  },
  object: "event",
};

export const MOCK_CLERK_ORGANIZATION_MEMBERSHIP_CREATED = {
  type: "organizationMembership.created",
  data: {
    id: "orgmem_test_001",
    organization: {
      id: "org_test_a",
      name: "Test Realty A",
      slug: "test-realty-a",
    },
    public_user_data: {
      user_id: "user_test_new",
      first_name: "New",
      last_name: "Agent",
      profile_image_url: "",
      identifier: "newagent@example.com",
    },
    role: "org:member",
    created_at: Date.now(),
    updated_at: Date.now(),
  },
  object: "event",
};
