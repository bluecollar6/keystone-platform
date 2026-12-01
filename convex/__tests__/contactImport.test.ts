import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

describe("contact import", () => {
  it("requires authentication and limits batch size", async () => {
    const t = createTestConvex();
    await expect(t.mutation(api.contactImport.importBatch, { contacts: [], duplicateAction: "skip" })).rejects.toThrow("Not authenticated");
    await createTestOrg(t, { clerkOrgId: "org_a" });
    await expect(t.withIdentity(makeIdentity("org_a")).mutation(api.contactImport.importBatch, { contacts: Array.from({ length: 101 }, () => ({ primaryName: "A" })), duplicateAction: "skip" })).rejects.toThrow("100");
  });
  it("stores addresses and deduplicates normalized email and phone within the same batch", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const user = t.withIdentity(makeIdentity("org_a"));
    const address = { street: "1 Main", city: "Boston", state: "MA", zip: "02110" };
    const result = await user.mutation(api.contactImport.importBatch, {
      duplicateAction: "skip", contacts: [
        { primaryName: "Jane Example", primaryEmail: " Jane@EXAMPLE.test ", primaryPhone: "+1 (555) 123-4567", mailingAddress: address, secondaryAddress: address, tags: ["SOI"] },
        { primaryName: "Duplicate Email", primaryEmail: "jane@example.test" },
        { primaryName: "Duplicate Phone", primaryPhone: "5551234567" },
      ],
    });
    expect(result).toMatchObject({ created: 1, skipped: 2, errors: [] });
    const contacts = await user.query(api.contacts.list, {});
    expect(contacts[0].mailingAddress).toEqual(address);
    expect(contacts[0].secondaryAddress).toEqual(address);
  });
  it("merges successive rows without losing earlier fills and keeps organizations isolated", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
    const a = t.withIdentity(makeIdentity("org_a"));
    const b = t.withIdentity(makeIdentity("org_b"));
    await b.mutation(api.contactImport.importBatch, { duplicateAction: "skip", contacts: [{ primaryName: "Private", primaryEmail: "jane@example.test" }] });
    const result = await a.mutation(api.contactImport.importBatch, { duplicateAction: "merge", contacts: [
      { primaryName: "Jane", primaryEmail: "jane@example.test" },
      { primaryName: "Jane", primaryEmail: "jane@example.test", notes: "First note" },
      { primaryName: "Jane", primaryEmail: "jane@example.test", notes: "Second note", spouseName: "Alex" },
    ] });
    expect(result).toMatchObject({ created: 1, merged: 2 });
    const contacts = await a.query(api.contacts.list, {});
    expect(contacts[0]).toMatchObject({ notes: "First note", spouseName: "Alex" });
    expect((await b.query(api.contacts.list, {}))[0].primaryName).toBe("Private");
  });
});
