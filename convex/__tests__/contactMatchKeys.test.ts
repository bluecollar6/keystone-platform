import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, createTestContact, makeIdentity } from "./helpers.test";
import { MAILING_KEY_MAX, contactMailingKey, contactMatchKeys, contactPhoneKey } from "../lib/contactMatchKeys";

type T = ReturnType<typeof createTestConvex>;
const home = { street: "  12  Palm   Ave ", city: "Naples", state: "FL", zip: "34102" };
const keysOf = (contact: Doc<"contacts"> | null) => ({
  phoneKey: contact?.phoneKey,
  spousePhoneKey: contact?.spousePhoneKey,
  mailingKey: contact?.mailingKey,
});
const get = (t: T, id: Id<"contacts">) => t.run((ctx) => ctx.db.get(id));
const byEmail = (t: T, email: string) =>
  t.run(async (ctx) => (await ctx.db.query("contacts").collect()).find((c) => c.primaryEmail === email) ?? null);

async function workspace() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  return { t, org, asA: t.withIdentity(makeIdentity("org_a")) };
}

describe("the match keys", () => {
  it("compare phones as texting always has: digits only, without a leading US 1", () => {
    expect(contactPhoneKey("+1 (239) 555-0101")).toBe("2395550101");
    expect(contactPhoneKey("239.555.0101")).toBe("2395550101");
    expect(contactPhoneKey("12395550101")).toBe("2395550101");
    // Not a US number with a country code: kept as typed.
    expect(contactPhoneKey("+44 20 7946 0958")).toBe("442079460958");
    expect(contactPhoneKey("")).toBeUndefined();
    expect(contactPhoneKey("call me")).toBeUndefined();
    expect(contactPhoneKey(undefined)).toBeUndefined();
  });

  it("join the name and mailing address only when the street and ZIP are there, ignoring capitals and spacing", () => {
    expect(contactMailingKey({ primaryName: " Ann  Lee ", mailingAddress: home })).toBe(
      contactMailingKey({ primaryName: "ann lee", mailingAddress: { street: "12 PALM AVE", city: "naples", state: "fl", zip: "34102 " } }),
    );
    expect(contactMailingKey({ primaryName: "Ann Lee" })).toBeUndefined();
    expect(contactMailingKey({ primaryName: "Ann Lee", mailingAddress: { ...home, street: " " } })).toBeUndefined();
    expect(contactMailingKey({ primaryName: "Ann Lee", mailingAddress: { ...home, zip: "" } })).toBeUndefined();
    // A very long name and address is stored cut to a whole-character length, never through an emoji.
    const long = contactMailingKey({ primaryName: "😀".repeat(400), mailingAddress: home })!;
    expect(Array.from(long)).toHaveLength(MAILING_KEY_MAX);
    expect(long.endsWith("😀")).toBe(true);
  });
});

describe("every way a contact is saved stores its match keys", () => {
  it("adding a contact by hand", async () => {
    const { t, asA } = await workspace();
    const id = await asA.mutation(api.contacts.create, {
      primaryName: "Ann Lee",
      primaryPhone: "(239) 555-0101",
      spousePhone: "+1 239 555 0102",
      mailingAddress: home,
    });
    expect(keysOf(await get(t, id))).toEqual({
      phoneKey: "2395550101",
      spousePhoneKey: "2395550102",
      mailingKey: contactMailingKey({ primaryName: "Ann Lee", mailingAddress: home }),
    });
    const bare = await asA.mutation(api.contacts.create, { primaryName: "No Phone" });
    expect(keysOf(await get(t, bare))).toEqual({ phoneKey: undefined, spousePhoneKey: undefined, mailingKey: undefined });
  });

  it("editing follows the contact as saved: a new number, a cleared one, a new name, and an edit that touches none", async () => {
    const { t, asA } = await workspace();
    const id = await asA.mutation(api.contacts.create, { primaryName: "Ann Lee", primaryPhone: "239-555-0101", spousePhone: "239-555-0102", mailingAddress: home });

    await asA.mutation(api.contacts.update, { id, primaryPhone: "239-555-0199", clearFields: ["spousePhone"] });
    let saved = await get(t, id);
    expect(saved?.phoneKey).toBe("2395550199");
    expect(saved?.spousePhoneKey).toBeUndefined();

    // The mailing key holds the name too, so a new name moves it.
    await asA.mutation(api.contacts.update, { id, primaryName: "Ann Lee-Park" });
    saved = await get(t, id);
    expect(saved?.mailingKey).toBe(contactMailingKey({ primaryName: "Ann Lee-Park", mailingAddress: home }));
    expect(saved?.phoneKey).toBe("2395550199");

    await asA.mutation(api.contacts.update, { id, tags: ["Buyer"] });
    expect(keysOf(await get(t, id))).toEqual(keysOf(saved));

    await asA.mutation(api.contacts.update, { id, clearFields: ["primaryPhone", "mailingAddress"] });
    expect(keysOf(await get(t, id))).toEqual({ phoneKey: undefined, spousePhoneKey: undefined, mailingKey: undefined });
  });

  it("an email changed away and back loses its bounce mark (the mark belongs to the address that bounced)", async () => {
    const { t, asA } = await workspace();
    const id = await asA.mutation(api.contacts.create, { primaryName: "Dana", primaryEmail: "dana@example.com" });
    await t.run((ctx) => ctx.db.patch(id, { emailBounces: [{ address: "dana@example.com", at: 1, type: "permanent" as const }] }));
    await asA.mutation(api.contacts.update, { id, primaryEmail: "dana@new.example.com" });
    await asA.mutation(api.contacts.update, { id, primaryEmail: "dana@example.com" });
    expect((await get(t, id))?.emailBounces).toBeUndefined();
  });

  it("importing a new person, and merging a row into someone already there", async () => {
    const { t, asA } = await workspace();
    await asA.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [{ primaryName: "Ann Lee", primaryEmail: "ann@example.test", mailingAddress: home }],
    });
    const ann = await byEmail(t, "ann@example.test");
    expect(keysOf(ann)).toEqual({ phoneKey: undefined, spousePhoneKey: undefined, mailingKey: contactMailingKey({ primaryName: "Ann Lee", mailingAddress: home }) });

    // The same person again, now with phones: the merge fills them, and their keys with them.
    await asA.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [{ primaryName: "Ann Lee", primaryEmail: "ANN@example.test", primaryPhone: "239 555 0101", spousePhone: "1-239-555-0102" }],
    });
    const merged = await get(t, ann!._id);
    expect(merged?.phoneKey).toBe("2395550101");
    expect(merged?.spousePhoneKey).toBe("2395550102");
    expect(merged?.mailingKey).toBe(ann?.mailingKey);
  });

  it("the open house sign-in and the website contact form", async () => {
    const { t, org } = await workspace();
    await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: org, name: "Olive Guest", email: "olive@example.test", phone: "(239) 555-0130",
    });
    expect((await byEmail(t, "olive@example.test"))?.phoneKey).toBe("2395550130");
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: org, name: "Wes Site", email: "wes@example.test", phone: "+1 239-555-0140",
    });
    expect((await byEmail(t, "wes@example.test"))?.phoneKey).toBe("2395550140");
  });

  it("ticking the texting box fills the number on a contact who had none, and its key", async () => {
    const { t, org } = await workspace();
    const id = await createTestContact(t, org, { primaryEmail: "empty@example.test" });
    expect((await get(t, id))?.phoneKey).toBeUndefined();
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: org, name: "Empty", email: "empty@example.test", phone: "239-555-0121", smsConsent: true,
    });
    const filled = await get(t, id);
    expect(filled?.primaryPhone).toBe("239-555-0121");
    expect(filled?.phoneKey).toBe("2395550121");
  });

  it("the tests' own contacts are stored like real ones", async () => {
    const { t, org } = await workspace();
    const id = await createTestContact(t, org, { primaryName: "Helper Made", primaryPhone: "239-555-0150" });
    expect((await get(t, id))?.phoneKey).toBe("2395550150");
  });
});

describe("backfillNameKeys also fills the match keys", () => {
  it("fills contacts saved before the keys, repairs a wrong one, and leaves the rest as they are", async () => {
    vi.useFakeTimers();
    const { t, org } = await workspace();
    await t.run(async (ctx) => {
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert("contacts", {
          organizationId: org,
          primaryName: `Old ${i}`,
          primaryPhone: `239-555-${String(i).padStart(4, "0")}`,
          ...(i % 2 ? { spousePhone: `+1 (941) 555-${String(i).padStart(4, "0")}` } : {}),
          ...(i % 3 ? {} : { mailingAddress: home }),
          createdAt: i,
        });
      }
      await ctx.db.insert("contacts", { organizationId: org, primaryName: "Wrong Key", primaryPhone: "239-555-9999", phoneKey: "000", createdAt: 1 });
      await ctx.db.insert("contacts", { organizationId: org, primaryName: "Old Number", phoneKey: "2395550000", createdAt: 1 });
    });
    await t.mutation(internal.contacts.backfillNameKeys, { cursor: null });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.useRealTimers();
    const all = await t.run((ctx) => ctx.db.query("contacts").collect());
    for (const contact of all) expect(keysOf(contact)).toEqual(contactMatchKeys(contact));
    expect(all.find((c) => c.primaryName === "Wrong Key")?.phoneKey).toBe("2395559999");
    // A number since removed leaves no key behind.
    expect(all.find((c) => c.primaryName === "Old Number")?.phoneKey).toBeUndefined();

    // A second run changes nothing.
    expect(await t.mutation(internal.contacts.backfillNameKeys, { cursor: null })).toEqual({ updated: 0, isDone: false });
  });
});
