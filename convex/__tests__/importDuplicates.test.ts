/// <reference types="vite/client" />
import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { contactMatchKeys } from "../lib/contactMatchKeys";
import importSource from "../contactImport.ts?raw";

type Address = { street: string; city: string; state: string; zip: string };
type Person = { primaryName: string; primaryEmail?: string; primaryPhone?: string; spousePhone?: string; mailingAddress?: Address; deletedAt?: number; notes?: string };
const home: Address = { street: "12 Palm Ave", city: "Naples", state: "FL", zip: "34102" };

async function workspace() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  /** Someone already in a workspace, saved as every write site saves them (with their match keys). */
  const person = (p: Person, organizationId: Id<"organizations"> = org) =>
    t.run((ctx) => ctx.db.insert("contacts", { organizationId, ...p, ...contactMatchKeys(p), createdAt: Date.now() }));
  const importRows = (contacts: Person[], duplicateAction: "skip" | "merge" | "overwrite" = "merge") =>
    asA.mutation(api.contactImport.importBatch, {
      duplicateAction,
      contacts: contacts.map(({ deletedAt: _deletedAt, ...row }) => row),
    });
  const get = (id: Id<"contacts">) => t.run((ctx) => ctx.db.get(id));
  const all = () => t.run((ctx) => ctx.db.query("contacts").collect());
  return { t, org, other, person, importRows, get, all };
}

describe("import: the duplicate rules, read through indexes", () => {
  it("email: the newest living contact with that main email, whatever capitals the row uses", async () => {
    const { person, importRows, get, other } = await workspace();
    const older = await person({ primaryName: "Ann Old", primaryEmail: "ann@example.com" });
    const newer = await person({ primaryName: "Ann New", primaryEmail: "ann@example.com" });
    const deleted = await person({ primaryName: "Ann Gone", primaryEmail: "ann@example.com", deletedAt: 1 });
    await person({ primaryName: "Ann Elsewhere", primaryEmail: "ann@example.com" }, other);

    const result = await importRows([{ primaryName: "Ann", primaryEmail: "  ANN@Example.com ", notes: "from the file" }]);
    expect(result).toMatchObject({ created: 0, merged: 1, skipped: 0 });
    expect((await get(newer))?.notes).toBe("from the file");
    expect((await get(older))?.notes).toBeUndefined();
    expect((await get(deleted))?.notes).toBeUndefined();
  });

  it("phone: the main phone however it is written, newest first, never a spouse's phone or a deleted contact", async () => {
    const { person, importRows, get, all } = await workspace();
    const older = await person({ primaryName: "Bo Old", primaryPhone: "239-555-0101" });
    const newer = await person({ primaryName: "Bo New", primaryPhone: "(239) 555-0101" });
    await person({ primaryName: "Bo Gone", primaryPhone: "239.555.0101", deletedAt: 1 });
    await person({ primaryName: "Spouse Only", spousePhone: "239-555-0202" });

    expect(await importRows([{ primaryName: "Bo", primaryPhone: "+1 239 555 0101", notes: "phone match" }])).toMatchObject({ merged: 1, created: 0 });
    expect((await get(newer))?.notes).toBe("phone match");
    expect((await get(older))?.notes).toBeUndefined();

    // A row whose phone is only someone's spouse phone is a new person, as before.
    expect(await importRows([{ primaryName: "Cy", primaryPhone: "2395550202" }])).toMatchObject({ created: 1, merged: 0 });
    expect((await all()).filter((c) => c.primaryName === "Cy")).toHaveLength(1);
  });

  it("an email and a phone that match two different people are skipped for review, as before", async () => {
    const { person, importRows } = await workspace();
    await person({ primaryName: "Email Person", primaryEmail: "e@example.com" });
    await person({ primaryName: "Phone Person", primaryPhone: "239-555-0303" });
    const result = await importRows([{ primaryName: "Mixed", primaryEmail: "e@example.com", primaryPhone: "239-555-0303" }]);
    expect(result).toMatchObject({ created: 0, merged: 0, skipped: 1 });
    expect(result.errors).toEqual(["Skipped row: email and phone match different existing contacts; review manually"]);
  });

  it("name and mailing address: only between people with no email and no phone, ignoring capitals and spacing", async () => {
    const { person, importRows, get, all } = await workspace();
    const plain = await person({ primaryName: "Dee Post", mailingAddress: home });
    await person({ primaryName: "Eve Post", primaryEmail: "eve@example.com", mailingAddress: home });
    await person({ primaryName: "Fay Post", primaryPhone: "239-555-0404", mailingAddress: home });

    const result = await importRows([
      { primaryName: " dee  POST", mailingAddress: { street: "12  PALM AVE ", city: "naples", state: "fl", zip: "34102" }, notes: "address match" },
      // Someone already there with an email or a phone is never matched by address alone.
      { primaryName: "Eve Post", mailingAddress: home },
      { primaryName: "Fay Post", mailingAddress: home },
      // A row with an email is matched by its email only, not by address.
      { primaryName: "Dee Post", primaryEmail: "dee@example.com", mailingAddress: home },
    ]);
    expect(result).toMatchObject({ merged: 1, created: 3 });
    expect((await get(plain))?.notes).toBe("address match");
    expect((await all()).filter((c) => c.primaryName === "Eve Post")).toHaveLength(2);
  });

  it("two long names that share their first 300 characters are still two people", async () => {
    const { person, importRows, all } = await workspace();
    const stem = "N".repeat(320);
    await person({ primaryName: `${stem} One`, mailingAddress: home });
    expect(await importRows([{ primaryName: `${stem} Two`, mailingAddress: home }])).toMatchObject({ created: 1, merged: 0 });
    expect(await importRows([{ primaryName: `${stem} One`, mailingAddress: home }], "skip")).toMatchObject({ created: 0, skipped: 1 });
    expect(await all()).toHaveLength(2);
  });

  it("rows in the same file find each other, and a merge's new phone is found by the rows after it", async () => {
    const { person, importRows, all, get } = await workspace();
    const gus = await person({ primaryName: "Gus", primaryEmail: "gus@example.com" });
    const result = await importRows([
      { primaryName: "Hal", primaryEmail: "hal@example.com" },
      { primaryName: "Hal again", primaryEmail: "HAL@example.com", primaryPhone: "239-555-0505" },
      { primaryName: "Hal by phone", primaryPhone: "2395550505", notes: "third row" },
      // Gus gets a phone from the file, and the next row is matched to him by it.
      { primaryName: "Gus", primaryEmail: "gus@example.com", primaryPhone: "239-555-0606" },
      { primaryName: "Gus by phone", primaryPhone: "(239) 555-0606", notes: "found by the merged phone" },
      { primaryName: "Ida", mailingAddress: home },
      { primaryName: "IDA", mailingAddress: home, notes: "second Ida row" },
    ]);
    expect(result).toMatchObject({ created: 2, merged: 5, skipped: 0 });
    const hal = (await all()).filter((c) => c.primaryEmail === "hal@example.com");
    expect(hal).toHaveLength(1);
    expect(hal[0]).toMatchObject({ primaryPhone: "239-555-0505", notes: "third row" });
    expect(await get(gus)).toMatchObject({ primaryPhone: "239-555-0606", notes: "found by the merged phone" });
    expect((await all()).filter((c) => c.primaryName.toLowerCase() === "ida")).toHaveLength(1);
  });

  it("an overwrite that changes someone's email leaves the old email free for the next row", async () => {
    const { person, importRows, all } = await workspace();
    await person({ primaryName: "Jo", primaryEmail: "old@example.com", primaryPhone: "239-555-0707" });
    const result = await importRows(
      [
        { primaryName: "Jo", primaryEmail: "new@example.com", primaryPhone: "239-555-0707" },
        { primaryName: "Someone else", primaryEmail: "old@example.com" },
      ],
      "overwrite",
    );
    expect(result).toMatchObject({ merged: 1, created: 1 });
    expect((await all()).map((c) => c.primaryEmail).sort()).toEqual(["new@example.com", "old@example.com"]);
  });

  it("an overwrite that moves an email away and back drops its bounce mark", async () => {
    const { t, person, importRows, get } = await workspace();
    const id = await person({ primaryName: "Dana", primaryEmail: "dana@example.com", primaryPhone: "239-555-0909" });
    await t.run((ctx) => ctx.db.patch(id, { emailBounces: [{ address: "dana@example.com", at: 1, type: "permanent" as const }] }));
    // Matched by phone each time, with a new email and then the old one again.
    await importRows([{ primaryName: "Dana", primaryPhone: "239-555-0909", primaryEmail: "dana@new.example.com" }], "overwrite");
    await importRows([{ primaryName: "Dana", primaryPhone: "239-555-0909", primaryEmail: "dana@example.com" }], "overwrite");
    const dana = await get(id);
    expect(dana?.primaryEmail).toBe("dana@example.com");
    expect(dana?.emailBounces).toBeUndefined();
  });

  it("a contact saved before the match keys is found by phone and address once backfillNameKeys has run", async () => {
    vi.useFakeTimers();
    const { t, org, importRows, all } = await workspace();
    await t.run(async (ctx) => {
      await ctx.db.insert("contacts", { organizationId: org, primaryName: "Kim", primaryPhone: "239-555-0808", createdAt: 1 });
      await ctx.db.insert("contacts", { organizationId: org, primaryName: "Lou", mailingAddress: home, createdAt: 1 });
    });
    await t.mutation(internal.contacts.backfillNameKeys, { cursor: null });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.useRealTimers();
    const result = await importRows([{ primaryName: "Kim", primaryPhone: "2395550808" }, { primaryName: "Lou", mailingAddress: home }], "skip");
    expect(result).toMatchObject({ created: 0, skipped: 2 });
    expect(await all()).toHaveLength(2);
  });

  it("never reads the whole workspace: no scan of every contact, no collect()", () => {
    // convex-test does not count reads, so this guards the source: the duplicate checks go through the email,
    // phone and address indexes only, each bounded to the contacts that share the row's key.
    expect(importSource).not.toContain('"by_organizationId"');
    expect(importSource).not.toContain(".collect()");
    for (const index of ["by_organizationId_email", "by_organizationId_and_deletedAt_and_phoneKey", "by_organizationId_and_deletedAt_and_mailingKey"]) {
      expect(importSource).toContain(`"${index}"`);
    }
  });
});
