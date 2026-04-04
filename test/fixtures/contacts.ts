import { type Id } from "../../convex/_generated/dataModel";

/**
 * Sample contacts for testing. organizationId must be set dynamically
 * since it depends on the test database state.
 */

export function createTestContacts(orgId: Id<"organizations">) {
  return {
    contactAlice: {
      organizationId: orgId,
      primaryName: "Alice Johnson",
      primaryEmail: "alice@example.com",
      primaryPhone: "(239) 555-0101",
      source: "website" as const,
      tags: ["buyer", "hot-lead"],
      notes: "Looking for a 3BR in Naples.",
      createdAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
    },
    contactBob: {
      organizationId: orgId,
      primaryName: "Bob Martinez",
      spouseName: "Linda Martinez",
      primaryEmail: "bob@example.com",
      spouseEmail: "linda@example.com",
      primaryPhone: "(239) 555-0202",
      spousePhone: "(239) 555-0203",
      source: "referral" as const,
      tags: ["seller", "past-client"],
      mailingAddress: {
        street: "1234 Palm Dr",
        city: "Fort Myers",
        state: "FL",
        zip: "33901",
      },
      createdAt: Date.now() - 30 * 24 * 60 * 60 * 1000,
    },
    contactCarla: {
      organizationId: orgId,
      primaryName: "Carla Smith",
      primaryEmail: "carla@example.com",
      primaryPhone: "(941) 555-0303",
      source: "openHouse" as const,
      tags: ["buyer"],
      notes: "Met at Pelican Bay open house.",
      createdAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
    },
    contactDeleted: {
      organizationId: orgId,
      primaryName: "Deleted Contact",
      primaryEmail: "deleted@example.com",
      source: "manual" as const,
      deletedAt: Date.now() - 1 * 24 * 60 * 60 * 1000,
      createdAt: Date.now() - 14 * 24 * 60 * 60 * 1000,
    },
  };
}
