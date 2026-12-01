import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

// ─── QR Codes ──────────────────────────────────────────────────────────────

describe("qrcodes:create", () => {
  it("should create a QR code with the correct type", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const qrId = await asOrgA.mutation(api.qrcodes.create, {
      type: "openHouse",
      destinationUrl: "https://example.com/open-house-signup",
    });

    expect(qrId).toBeDefined();

    const qr = await asOrgA.query(api.qrcodes.get, { id: qrId });
    expect(qr).not.toBeNull();
    expect(qr!.type).toBe("openHouse");
    expect(qr!.destinationUrl).toBe("https://example.com/open-house-signup");
    expect(qr!.scanCount).toBe(0);
    expect(qr!.code).toBeTruthy();
  });
});

describe("qrcodes:list", () => {
  it("should return QR codes for the authenticated org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    await asOrgA.mutation(api.qrcodes.create, {
      type: "contact",
      destinationUrl: "https://example.com/contact",
    });
    await asOrgA.mutation(api.qrcodes.create, {
      type: "openHouse",
      destinationUrl: "https://example.com/open-house",
    });

    const all = await asOrgA.query(api.qrcodes.list, {});
    expect(all).toHaveLength(2);

    const filtered = await asOrgA.query(api.qrcodes.list, {
      type: "contact",
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].type).toBe("contact");
  });
});

describe("qrcodes:incrementScanCount", () => {
  it("should increase the scanCount by 1", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const qrId = await asOrgA.mutation(api.qrcodes.create, {
      type: "newConstruction",
      destinationUrl: "https://example.com/listing",
    });

    // Read the code value
    const qr = await asOrgA.query(api.qrcodes.get, { id: qrId });
    expect(qr!.scanCount).toBe(0);

    // Increment via internal mutation
    await t.mutation(internal.qrcodes.incrementScanCount, {
      code: qr!.code,
    });

    const updated = await asOrgA.query(api.qrcodes.get, { id: qrId });
    expect(updated!.scanCount).toBe(1);

    // Increment again
    await t.mutation(internal.qrcodes.incrementScanCount, {
      code: qr!.code,
    });

    const updatedAgain = await asOrgA.query(api.qrcodes.get, { id: qrId });
    expect(updatedAgain!.scanCount).toBe(2);
  });
});

// ─── Open House Registration ────────────────────────────────────────────────

describe("openHouse:register", () => {
  it("should create a new contact and log activity", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const result = await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: orgId,
      name: "Jane Visitor",
      email: "jane@example.com",
      phone: "555-123-4567",
      propertyAddress: "123 Main St",
      buyingTimeline: "3-6 months",
      preApproved: true,
    });

    expect(result).toEqual({ success: true });

    // Verify contact was created
    const contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(1);
    expect(contacts[0].primaryName).toBe("Jane Visitor");
    expect(contacts[0].primaryEmail).toBe("jane@example.com");
    expect(contacts[0].source).toBe("openHouse");
    expect(contacts[0].tags).toContain("Open House");

    // Verify activity was logged
    const activities = await t.run(async (ctx) => {
      return await ctx.db
        .query("contactActivity")
        .withIndex("by_contactId", (q) =>
          q.eq("contactId", contacts[0]._id)
        )
        .collect();
    });
    expect(activities).toHaveLength(1);
    expect(activities[0].activityType).toBe("open_house_visit");
    expect(activities[0].metadata.propertyAddress).toBe("123 Main St");
  });

  it("should merge with existing contact when email matches", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    // Create an existing contact
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Jane Existing",
      primaryEmail: "jane@example.com",
      tags: ["buyer"],
    });

    // Register at open house with the same email
    const result = await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: orgId,
      name: "Jane Visitor",
      email: "jane@example.com",
      phone: "555-999-0000",
    });

    expect(result).toEqual({ success: true });

    // Should still be just one contact (merged, not duplicated)
    const contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(1);
    // Original name preserved (update only adds tags)
    expect(contacts[0].primaryName).toBe("Jane Existing");
    // Open House tag added
    expect(contacts[0].tags).toContain("buyer");
    expect(contacts[0].tags).toContain("Open House");
  });

  it("should silently ignore honeypot-filled submissions", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const result = await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: orgId,
      name: "Bot Visitor",
      email: "bot@spam.com",
      phone: "000-000-0000",
      honeypot: "I am a bot",
    });

    expect(result).toEqual({ success: true });

    // No contact should have been created
    const contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(0);
  });
});

// ─── Newsletters ────────────────────────────────────────────────────────────

describe("newsletters:create/update/remove", () => {
  it("should create a draft newsletter", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const nlId = await asOrgA.mutation(api.newsletters.create, {
      name: "Monthly Update",
      subject: "Your market update for April",
    });

    expect(nlId).toBeDefined();

    const nl = await asOrgA.query(api.newsletters.get, { id: nlId });
    expect(nl).not.toBeNull();
    expect(nl!.name).toBe("Monthly Update");
    expect(nl!.subject).toBe("Your market update for April");
    expect(nl!.status).toBe("draft");
  });

  it("should update a draft newsletter", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const nlId = await asOrgA.mutation(api.newsletters.create, {
      name: "Draft NL",
      subject: "Old Subject",
    });

    await asOrgA.mutation(api.newsletters.update, {
      id: nlId,
      subject: "New Subject",
      body: "<p>Hello world</p>",
    });

    const updated = await asOrgA.query(api.newsletters.get, { id: nlId });
    expect(updated!.subject).toBe("New Subject");
    expect(updated!.body).toBe("<p>Hello world</p>");
  });

  it("should delete a draft newsletter", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const nlId = await asOrgA.mutation(api.newsletters.create, {
      name: "To Delete",
      subject: "Bye",
    });

    await asOrgA.mutation(api.newsletters.remove, { id: nlId });

    const deleted = await asOrgA.query(api.newsletters.get, { id: nlId });
    expect(deleted).toBeNull();
  });
});

// ─── Multi-Tenant Isolation ─────────────────────────────────────────────────

describe("phase7:multi-tenant isolation", () => {
  it("Org A cannot see Org B QR codes", async () => {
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

    await asOrgA.mutation(api.qrcodes.create, {
      type: "contact",
      destinationUrl: "https://org-a.example.com",
    });
    await asOrgB.mutation(api.qrcodes.create, {
      type: "openHouse",
      destinationUrl: "https://org-b.example.com",
    });

    const orgACodes = await asOrgA.query(api.qrcodes.list, {});
    expect(orgACodes).toHaveLength(1);
    expect(orgACodes[0].destinationUrl).toBe("https://org-a.example.com");

    const orgBCodes = await asOrgB.query(api.qrcodes.list, {});
    expect(orgBCodes).toHaveLength(1);
    expect(orgBCodes[0].destinationUrl).toBe("https://org-b.example.com");
  });

  it("Org A cannot get Org B QR code by ID", async () => {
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

    const orgBQrId = await asOrgB.mutation(api.qrcodes.create, {
      type: "contact",
      destinationUrl: "https://secret.example.com",
    });

    const result = await asOrgA.query(api.qrcodes.get, { id: orgBQrId });
    expect(result).toBeNull();
  });

  it("Org A cannot delete Org B QR code", async () => {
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

    const orgBQrId = await asOrgB.mutation(api.qrcodes.create, {
      type: "contact",
      destinationUrl: "https://secret.example.com",
    });

    await expect(
      asOrgA.mutation(api.qrcodes.remove, { id: orgBQrId })
    ).rejects.toThrow("QR code not found");
  });

  it("Org A cannot see Org B newsletters", async () => {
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

    await asOrgA.mutation(api.newsletters.create, {
      name: "Org A Newsletter",
      subject: "Org A Subject",
    });
    await asOrgB.mutation(api.newsletters.create, {
      name: "Org B Newsletter",
      subject: "Org B Subject",
    });

    const orgAList = await asOrgA.query(api.newsletters.list, {});
    expect(orgAList).toHaveLength(1);
    expect(orgAList[0].name).toBe("Org A Newsletter");

    const orgBList = await asOrgB.query(api.newsletters.list, {});
    expect(orgBList).toHaveLength(1);
    expect(orgBList[0].name).toBe("Org B Newsletter");
  });

  it("Org A cannot update Org B newsletter", async () => {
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

    const orgBNlId = await asOrgB.mutation(api.newsletters.create, {
      name: "Secret Newsletter",
      subject: "Secret",
    });

    await expect(
      asOrgA.mutation(api.newsletters.update, {
        id: orgBNlId,
        name: "Hacked",
      })
    ).rejects.toThrow("Newsletter not found");
  });
});
