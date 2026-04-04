import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

describe("contacts:create", () => {
  it("should create a contact and return it via list", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Alice Johnson",
      primaryEmail: "alice@example.com",
      source: "website",
      tags: ["buyer"],
    });

    expect(contactId).toBeDefined();

    const contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(1);
    expect(contacts[0].primaryName).toBe("Alice Johnson");
    expect(contacts[0].primaryEmail).toBe("alice@example.com");
    expect(contacts[0].tags).toEqual(["buyer"]);
  });
});

describe("contacts:update", () => {
  it("should update a contact's fields", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Bob Smith",
      primaryEmail: "bob@example.com",
    });

    await asOrgA.mutation(api.contacts.update, {
      id: contactId,
      primaryName: "Robert Smith",
      tags: ["seller"],
    });

    const updated = await asOrgA.query(api.contacts.get, { id: contactId });
    expect(updated).not.toBeNull();
    expect(updated!.primaryName).toBe("Robert Smith");
    expect(updated!.tags).toEqual(["seller"]);
  });
});

describe("contacts:remove", () => {
  it("should soft delete a contact so it is excluded from list", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Carla Smith",
      primaryEmail: "carla@example.com",
    });

    // Verify it appears in list before deletion
    let contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(1);

    await asOrgA.mutation(api.contacts.remove, { id: contactId });

    // Should no longer appear in list
    contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(0);

    // get should return null for soft-deleted contacts
    const deleted = await asOrgA.query(api.contacts.get, { id: contactId });
    expect(deleted).toBeNull();
  });
});

describe("contacts:multi-tenant isolation", () => {
  it("Org A cannot see Org B contacts", async () => {
    const t = createTestConvex();

    const orgAId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    const orgBId = await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    // Create contacts in each org
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Org A Contact",
      primaryEmail: "a@example.com",
    });
    await asOrgB.mutation(api.contacts.create, {
      primaryName: "Org B Contact",
      primaryEmail: "b@example.com",
    });

    // Each org should only see their own contacts
    const orgAContacts = await asOrgA.query(api.contacts.list, {});
    expect(orgAContacts).toHaveLength(1);
    expect(orgAContacts[0].primaryName).toBe("Org A Contact");

    const orgBContacts = await asOrgB.query(api.contacts.list, {});
    expect(orgBContacts).toHaveLength(1);
    expect(orgBContacts[0].primaryName).toBe("Org B Contact");
  });

  it("Org A cannot get Org B contact by ID", async () => {
    const t = createTestConvex();

    await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    const orgBId = await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const orgBContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret Contact",
      primaryEmail: "secret@example.com",
    });

    // Org A trying to get Org B's contact should return null
    const result = await asOrgA.query(api.contacts.get, { id: orgBContactId });
    expect(result).toBeNull();
  });

  it("Org A cannot update Org B contact", async () => {
    const t = createTestConvex();

    await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const orgBContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret Contact",
    });

    await expect(
      asOrgA.mutation(api.contacts.update, {
        id: orgBContactId,
        primaryName: "Hacked",
      })
    ).rejects.toThrow("Contact not found");
  });
});
