import { describe, it, expect } from "vitest";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { api } from "../_generated/api";

describe("auth:getAuthenticatedOrg", () => {
  it("should return org when authenticated with a valid org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_valid" });

    const asValidUser = t.withIdentity(makeIdentity("org_valid"));

    // contacts.list calls getAuthenticatedOrg internally.
    // If it succeeds without throwing, auth is working.
    const result = await asValidUser.query(api.contacts.list, {});
    expect(result).toEqual([]);
  });

  it("should throw when not authenticated", async () => {
    const t = createTestConvex();

    // No identity — should throw "Not authenticated"
    await expect(t.query(api.contacts.list, {})).rejects.toThrow(
      "Not authenticated"
    );
  });

  it("should throw when org not found", async () => {
    const t = createTestConvex();

    // Identity references an org that doesn't exist in the DB
    const asOrphan = t.withIdentity(makeIdentity("org_nonexistent"));

    await expect(asOrphan.query(api.contacts.list, {})).rejects.toThrow(
      "Organization not found"
    );
  });
});
