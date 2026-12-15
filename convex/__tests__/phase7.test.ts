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
      type: "newConstruction",
      destinationUrl: "https://example.com/new-homes",
    });

    expect(qrId).toBeDefined();

    const qr = await asOrgA.query(api.qrcodes.get, { id: qrId });
    expect(qr).not.toBeNull();
    expect(qr!.type).toBe("newConstruction");
    expect(qr!.destinationUrl).toBe("https://example.com/new-homes");
    expect(qr!.scanCount).toBe(0);
    expect(qr!.code).toBeTruthy();
    await expect(asOrgA.mutation(api.qrcodes.create, { type: "openHouse", destinationUrl: "https://example.com/open-house" })).rejects.toThrow(
      "An open house code has to belong to a property, so it cannot be made here.",
    );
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
      type: "newConstruction",
      destinationUrl: "https://example.com/new-homes",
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
      type: "newConstruction",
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
    ).rejects.toThrow("This newsletter is gone.");
  });
});
