import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { contactSourceFromText } from "../lib/contactSource";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

describe("how you met, from an imported file", () => {
  it("knows the product's own wording and the stored values, whatever the case, spaces or punctuation", () => {
    expect(contactSourceFromText("Referral")).toBe("referral");
    expect(contactSourceFromText("REFERRAL")).toBe("referral");
    expect(contactSourceFromText(" referral ")).toBe("referral");
    expect(contactSourceFromText("Open house")).toBe("openHouse");
    expect(contactSourceFromText("open-house")).toBe("openHouse");
    expect(contactSourceFromText("openHouse")).toBe("openHouse");
    expect(contactSourceFromText("Social Media")).toBe("socialMedia");
    expect(contactSourceFromText("social_media")).toBe("socialMedia");
    expect(contactSourceFromText("I already knew them")).toBe("manual");
    expect(contactSourceFromText("manual")).toBe("manual");
    expect(contactSourceFromText("Website")).toBe("website");
    expect(contactSourceFromText("other")).toBe("other");
    expect(contactSourceFromText("Friend of Bob")).toBeUndefined();
    expect(contactSourceFromText("")).toBeUndefined();
    expect(contactSourceFromText(undefined)).toBeUndefined();
  });

  it("saves the source a file gives in its own words, and leaves wording it does not know empty", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const user = t.withIdentity(makeIdentity("org_a"));
    const result = await user.mutation(api.contactImport.importBatch, {
      duplicateAction: "skip",
      contacts: [
        { primaryName: "Ann Referral", primaryEmail: "ann@example.test", source: "Referral" },
        { primaryName: "Bo Open", primaryEmail: "bo@example.test", source: "open house" },
        { primaryName: "Cy Stored", primaryEmail: "cy@example.test", source: "socialMedia" },
        { primaryName: "Di Unknown", primaryEmail: "di@example.test", source: "Friend of Bob" },
      ],
    });
    expect(result).toMatchObject({ created: 4, errors: [] });
    const byName = Object.fromEntries((await user.query(api.contacts.list, {})).map((contact) => [contact.primaryName, contact.source]));
    expect(byName).toEqual({ "Ann Referral": "referral", "Bo Open": "openHouse", "Cy Stored": "socialMedia", "Di Unknown": undefined });
  });

  it("keeps today's rule for people already in the workspace: merging or replacing never sets their source", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a" });
    const user = t.withIdentity(makeIdentity("org_a"));
    await user.mutation(api.contactImport.importBatch, {
      duplicateAction: "skip",
      contacts: [
        { primaryName: "Ann", primaryEmail: "ann@example.test" },
        { primaryName: "Bo", primaryEmail: "bo@example.test", source: "website" },
      ],
    });
    for (const duplicateAction of ["merge", "overwrite"] as const) {
      await user.mutation(api.contactImport.importBatch, {
        duplicateAction,
        contacts: [
          { primaryName: "Ann", primaryEmail: "ann@example.test", source: "Referral" },
          { primaryName: "Bo", primaryEmail: "bo@example.test", source: "Referral" },
        ],
      });
      const byName = Object.fromEntries((await user.query(api.contacts.list, {})).map((contact) => [contact.primaryName, contact.source]));
      expect(byName).toEqual({ Ann: undefined, Bo: "website" });
    }
  });
});
