/// <reference types="vite/client" />
import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import publicFormsSource from "../lib/publicForms.ts?raw";

async function workspace() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const openHouse = (organizationId: Id<"organizations">, name: string, email: string) =>
    t.mutation(internal.openHouse.storeRegistration, { organizationId, name, email, phone: "239-555-0100" });
  const contactForm = (organizationId: Id<"organizations">, name: string, email: string) =>
    t.mutation(internal.portalData.storeContactForm, { organizationId, name, email, message: "Hello" });
  const contactsIn = (organizationId: Id<"organizations">) =>
    t.run(async (ctx) => (await ctx.db.query("contacts").collect()).filter((c) => c.organizationId === organizationId));
  return { t, org, other, asA, openHouse, contactForm, contactsIn };
}

describe("public forms find a returning visitor by email, through the index only", () => {
  it("matches the same email in any capitals or spacing, from the open house and the contact form", async () => {
    const { org, asA, openHouse, contactForm, contactsIn } = await workspace();
    const jane = await asA.mutation(api.contacts.create, { primaryName: "Jane Existing", primaryEmail: "jane@example.com" });
    // The open house refuses an email with spaces around it before looking anyone up, so only the form gets them.
    await openHouse(org, "Jane Visitor", "Jane@Example.com");
    await contactForm(org, "Jane Again", " JANE@EXAMPLE.COM ");
    const all = await contactsIn(org);
    expect(all).toHaveLength(1);
    expect(all[0]._id).toBe(jane);
    expect(all[0].primaryName).toBe("Jane Existing");
    expect(all[0].tags).toContain("Open House");
  });

  it("never matches a deleted contact, and the new contact still carries the stop the deleted one held", async () => {
    const { t, org, asA, contactForm, contactsIn } = await workspace();
    const old = await asA.mutation(api.contacts.create, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: old, note: "On a call" });
    await asA.mutation(api.contacts.remove, { id: old });

    await contactForm(org, "Dana Seller", "Dana@Example.com");
    const living = (await contactsIn(org)).filter((c) => !c.deletedAt);
    expect(living).toHaveLength(1);
    expect(living[0]._id).not.toBe(old);
    expect(living[0].unsubscribed).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(old)))?.deletedAt).toBeTypeOf("number");
  });

  it("never matches another workspace's contact with the same email", async () => {
    const { t, org, other, openHouse, contactsIn } = await workspace();
    const elsewhere = await t.run((ctx) =>
      ctx.db.insert("contacts", { organizationId: other, primaryName: "Bo Elsewhere", primaryEmail: "bo@example.com", createdAt: 1 }),
    );
    await openHouse(org, "Bo Visitor", "bo@example.com");
    expect(await contactsIn(org)).toHaveLength(1);
    const theirs = await t.run((ctx) => ctx.db.get(elsewhere));
    expect(theirs?.tags).toBeUndefined();
  });

  it("finds a contact saved with capitals in its email only once normalizeLegacyEmails has run (the release's precondition)", async () => {
    const before = await workspace();
    await before.t.run((ctx) =>
      ctx.db.insert("contacts", { organizationId: before.org, primaryName: "Legacy Lee", primaryEmail: "Lee@Example.com", createdAt: 1 }),
    );
    await before.contactForm(before.org, "Lee", "lee@example.com");
    // Not yet normalized: the visitor becomes a second contact.
    expect(await before.contactsIn(before.org)).toHaveLength(2);

    const after = await workspace();
    const legacy = await after.t.run((ctx) =>
      ctx.db.insert("contacts", { organizationId: after.org, primaryName: "Legacy Lee", primaryEmail: "Lee@Example.com", createdAt: 1 }),
    );
    expect(await after.t.mutation(internal.contacts.normalizeLegacyEmails, { cursor: null })).toMatchObject({ isDone: true, updated: 1 });
    await after.contactForm(after.org, "Lee", "lee@example.com");
    const all = await after.contactsIn(after.org);
    expect(all).toHaveLength(1);
    expect(all[0]._id).toBe(legacy);
  });

  it("never reads the whole workspace (convex-test cannot count reads, so the source is checked)", () => {
    expect(publicFormsSource).not.toContain('"by_organizationId"');
    expect(publicFormsSource).toContain('"by_organizationId_email"');
  });
});
