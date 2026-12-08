import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

describe("Phase 1: Contacts CRUD", () => {
  describe("contacts.create with all fields", () => {
    it("should create a contact with all fields and return it via get", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const contactId = await asOrgA.mutation(api.contacts.create, {
        primaryName: "Alice Johnson",
        spouseName: "Bob Johnson",
        primaryEmail: "alice@example.com",
        spouseEmail: "bob@example.com",
        primaryPhone: "555-1234",
        spousePhone: "555-5678",
        mailingAddress: {
          street: "123 Main St",
          city: "Cape Coral",
          state: "FL",
          zip: "33914",
        },
        secondaryAddress: {
          street: "456 Oak Ave",
          city: "Fort Myers",
          state: "FL",
          zip: "33901",
        },
        source: "referral",
        tags: ["Buyer", "SOI"],
        notes: "Referred by John",
      });

      expect(contactId).toBeDefined();

      const contact = await asOrgA.query(api.contacts.get, { id: contactId });
      expect(contact).not.toBeNull();
      expect(contact!.primaryName).toBe("Alice Johnson");
      expect(contact!.spouseName).toBe("Bob Johnson");
      expect(contact!.primaryEmail).toBe("alice@example.com");
      expect(contact!.spouseEmail).toBe("bob@example.com");
      expect(contact!.primaryPhone).toBe("555-1234");
      expect(contact!.spousePhone).toBe("555-5678");
      expect(contact!.mailingAddress).toEqual({
        street: "123 Main St",
        city: "Cape Coral",
        state: "FL",
        zip: "33914",
      });
      expect(contact!.secondaryAddress).toEqual({
        street: "456 Oak Ave",
        city: "Fort Myers",
        state: "FL",
        zip: "33901",
      });
      expect(contact!.source).toBe("referral");
      expect(contact!.tags).toEqual(["Buyer", "SOI"]);
      expect(contact!.notes).toBe("Referred by John");
      expect(contact!.createdAt).toBeGreaterThan(0);
    });
  });

  describe("contacts.update", () => {
    it("should modify only the specified fields", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const contactId = await asOrgA.mutation(api.contacts.create, {
        primaryName: "Jane Doe",
        primaryEmail: "jane@example.com",
        primaryPhone: "555-0000",
        source: "website",
        tags: ["Lead"],
      });

      await asOrgA.mutation(api.contacts.update, {
        id: contactId,
        primaryName: "Jane Smith",
        tags: ["Buyer", "Past Client"],
      });

      const updated = await asOrgA.query(api.contacts.get, { id: contactId });
      expect(updated!.primaryName).toBe("Jane Smith");
      expect(updated!.tags).toEqual(["Buyer", "Past Client"]);
      // Unchanged fields should remain
      expect(updated!.primaryEmail).toBe("jane@example.com");
      expect(updated!.primaryPhone).toBe("555-0000");
      expect(updated!.source).toBe("website");
    });
  });

  describe("contacts.remove (soft delete)", () => {
    it("should set deletedAt and exclude from list and get", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const contactId = await asOrgA.mutation(api.contacts.create, {
        primaryName: "To Delete",
        primaryEmail: "delete@example.com",
      });

      await asOrgA.mutation(api.contacts.remove, { id: contactId });

      // Should not appear in list
      const contacts = await asOrgA.query(api.contacts.list, {});
      expect(contacts).toHaveLength(0);

      // get should return null
      const deleted = await asOrgA.query(api.contacts.get, { id: contactId });
      expect(deleted).toBeNull();

      // Verify deletedAt is set in the raw DB
      await t.run(async (ctx) => {
        const raw = await ctx.db.get(contactId);
        expect(raw).not.toBeNull();
        expect(raw!.deletedAt).toBeGreaterThan(0);
      });
    });
  });

  describe("contacts.toggleUnsubscribe", () => {
    it("should toggle unsubscribed flag on and off", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const contactId = await asOrgA.mutation(api.contacts.create, {
        primaryName: "Toggle Test",
      });

      // First toggle: should become true
      const result1 = await asOrgA.mutation(api.contacts.toggleUnsubscribe, {
        id: contactId,
      });
      expect(result1.unsubscribed).toBe(true);

      // Second toggle: refused; switching back on needs a written reason, through emailOptOut.restart
      await expect(
        asOrgA.mutation(api.contacts.toggleUnsubscribe, { id: contactId }),
      ).rejects.toThrow("Use “They asked to get emails again” on the contact's page, with a reason.");
      await asOrgA.mutation(api.emailOptOut.restart, {
        contactId,
        reason: "They asked on a call",
      });
      const contact = await t.run((ctx) => ctx.db.get(contactId));
      expect(contact?.unsubscribed).toBe(false);
    });
  });

  describe("contacts.updateTags", () => {
    it("should replace tags on a contact", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const contactId = await asOrgA.mutation(api.contacts.create, {
        primaryName: "Tag Test",
        tags: ["Lead", "Buyer"],
      });

      await asOrgA.mutation(api.contacts.updateTags, {
        id: contactId,
        tags: ["Seller", "SOI"],
      });

      const updated = await asOrgA.query(api.contacts.get, { id: contactId });
      expect(updated!.tags).toEqual(["Seller", "SOI"]);
    });
  });
});

describe("Phase 1: Tags", () => {
  describe("tags.list", () => {
    it("should return predefined tags with counts", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      // Create contacts with various tags
      await asOrgA.mutation(api.contacts.create, {
        primaryName: "A",
        tags: ["Buyer", "SOI"],
      });
      await asOrgA.mutation(api.contacts.create, {
        primaryName: "B",
        tags: ["Buyer", "Lead"],
      });
      await asOrgA.mutation(api.contacts.create, {
        primaryName: "C",
        tags: ["Seller"],
      });

      const { tags } = await asOrgA.query(api.tags.list, {});

      // Should include all predefined tags
      const tagNames = tags.map((t: any) => t.name);
      expect(tagNames).toContain("SOI");
      expect(tagNames).toContain("Lead");
      expect(tagNames).toContain("Buyer");
      expect(tagNames).toContain("Seller");
      expect(tagNames).toContain("Open House");
      expect(tagNames).toContain("Investor");
      expect(tagNames).toContain("Past Client");

      // Check counts
      const buyerTag = tags.find((t: any) => t.name === "Buyer");
      expect(buyerTag!.count).toBe(2);

      const sellerTag = tags.find((t: any) => t.name === "Seller");
      expect(sellerTag!.count).toBe(1);

      const investorTag = tags.find((t: any) => t.name === "Investor");
      expect(investorTag!.count).toBe(0);
    });
  });

  describe("tags.rename", () => {
    it("should rename a tag across all contacts", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const c1 = await asOrgA.mutation(api.contacts.create, {
        primaryName: "A",
        tags: ["OldTag", "Buyer"],
      });
      const c2 = await asOrgA.mutation(api.contacts.create, {
        primaryName: "B",
        tags: ["OldTag"],
      });
      const c3 = await asOrgA.mutation(api.contacts.create, {
        primaryName: "C",
        tags: ["Buyer"],
      });

      const result = await asOrgA.mutation(api.tags.rename, {
        oldName: "OldTag",
        newName: "NewTag",
      });
      expect(result.updated).toBe(2);

      const contact1 = await asOrgA.query(api.contacts.get, { id: c1 });
      expect(contact1!.tags).toContain("NewTag");
      expect(contact1!.tags).not.toContain("OldTag");
      expect(contact1!.tags).toContain("Buyer");

      const contact2 = await asOrgA.query(api.contacts.get, { id: c2 });
      expect(contact2!.tags).toContain("NewTag");
      expect(contact2!.tags).not.toContain("OldTag");

      // c3 should be unchanged
      const contact3 = await asOrgA.query(api.contacts.get, { id: c3 });
      expect(contact3!.tags).toEqual(["Buyer"]);
    });
  });

  describe("tags.remove with reassignment", () => {
    it("should remove tag and reassign contacts to new tag", async () => {
      const t = createTestConvex();
      await createTestOrg(t, { clerkOrgId: "org_a" });
      const asOrgA = t.withIdentity(makeIdentity("org_a"));

      const c1 = await asOrgA.mutation(api.contacts.create, {
        primaryName: "A",
        tags: ["RemoveMe", "Buyer"],
      });
      const c2 = await asOrgA.mutation(api.contacts.create, {
        primaryName: "B",
        tags: ["RemoveMe"],
      });

      const result = await asOrgA.mutation(api.tags.remove, {
        tagName: "RemoveMe",
        reassignTo: "Reassigned",
      });
      expect(result.updated).toBe(2);

      const contact1 = await asOrgA.query(api.contacts.get, { id: c1 });
      expect(contact1!.tags).not.toContain("RemoveMe");
      expect(contact1!.tags).toContain("Reassigned");
      expect(contact1!.tags).toContain("Buyer");

      const contact2 = await asOrgA.query(api.contacts.get, { id: c2 });
      expect(contact2!.tags).not.toContain("RemoveMe");
      expect(contact2!.tags).toContain("Reassigned");
    });
  });
});

describe("Phase 1: Multi-tenant isolation", () => {
  it("Org A cannot read Org B contacts via list", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    await asOrgA.mutation(api.contacts.create, {
      primaryName: "A Contact",
    });
    await asOrgB.mutation(api.contacts.create, {
      primaryName: "B Contact",
    });

    const aContacts = await asOrgA.query(api.contacts.list, {});
    expect(aContacts).toHaveLength(1);
    expect(aContacts[0].primaryName).toBe("A Contact");

    const bContacts = await asOrgB.query(api.contacts.list, {});
    expect(bContacts).toHaveLength(1);
    expect(bContacts[0].primaryName).toBe("B Contact");
  });

  it("Org A cannot get Org B contact by ID", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const bContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret",
    });

    const result = await asOrgA.query(api.contacts.get, { id: bContactId });
    expect(result).toBeNull();
  });

  it("Org A cannot update Org B contact", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const bContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret",
    });

    await expect(
      asOrgA.mutation(api.contacts.update, {
        id: bContactId,
        primaryName: "Hacked",
      })
    ).rejects.toThrow("Contact not found");
  });

  it("Org A cannot delete Org B contact", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const bContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret",
    });

    await expect(
      asOrgA.mutation(api.contacts.remove, { id: bContactId })
    ).rejects.toThrow("Contact not found");
  });

  it("Org A tags operations do not affect Org B contacts", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "org-a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "org-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    await asOrgA.mutation(api.contacts.create, {
      primaryName: "A Contact",
      tags: ["SharedTag"],
    });
    const bContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "B Contact",
      tags: ["SharedTag"],
    });

    // Org A renames the tag
    await asOrgA.mutation(api.tags.rename, {
      oldName: "SharedTag",
      newName: "RenamedTag",
    });

    // Org B contact should still have the original tag
    const bContact = await asOrgB.query(api.contacts.get, { id: bContactId });
    expect(bContact!.tags).toContain("SharedTag");
    expect(bContact!.tags).not.toContain("RenamedTag");
  });
});
