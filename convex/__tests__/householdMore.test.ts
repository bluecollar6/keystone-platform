import { expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { HOUSEHOLD_MORE_MAX } from "../lib/household";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// A household of more than two: the first household member stays in the spouse fields, as before, and every path that
// reads them is unchanged; the others are kept in `moreHousehold`, checked and cleaned on the server, as contact
// details only. A contact with no more members has no such field at all.

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "home-a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "home-b" });
  const theirs = await createTestContact(t, orgB, { primaryName: "Theirs" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_viewer", name: "V", email: "v@example.test", role: "assistant", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: orgB, clerkUserId: "user_b", name: "B", email: "b@example.test", role: "agent", createdAt: 1 });
  });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const viewer = t.withIdentity(makeIdentity("org_a", "user_viewer"));
  const stored = (id: Id<"contacts">) => t.run(async (ctx) => (await ctx.db.get(id))!);
  return { t, orgA, theirs, asA, asB, viewer, stored };
}

const ANA = { name: "  Ana Alvarez ", phone: " (239) 555-0142 ", email: " Ana@Example.COM " };
const LUIS = { name: "Luis Alvarez" };

it("kept on create, cleaned: trimmed, the email in small letters, an empty phone or email left out; the first member as before", async () => {
  const { asA, stored } = await setup();
  const id = await asA.mutation(api.contacts.create, {
    primaryName: "Maria Alvarez",
    spouseName: "Tom Alvarez",
    spousePhone: "(239) 555-0100",
    moreHousehold: [ANA, { ...LUIS, phone: " ", email: "" }],
  });
  const contact = await asA.query(api.contacts.get, { id });
  expect(contact).toMatchObject({ spouseName: "Tom Alvarez", spousePhone: "(239) 555-0100" });
  expect(contact!.moreHousehold).toEqual([{ name: "Ana Alvarez", phone: "(239) 555-0142", email: "ana@example.com" }, { name: "Luis Alvarez" }]);
  // Contact details only: an extra member's phone is never a number texts are matched by.
  const alone = await asA.mutation(api.contacts.create, { primaryName: "Sam", moreHousehold: [{ name: "Kai", phone: "(239) 555-0199" }] });
  expect((await stored(alone)).spousePhoneKey).toBeUndefined();
});

it("on edit: given, it replaces the list; empty, it is gone; not given, it is left as it is, and so are the other fields", async () => {
  const { asA, stored } = await setup();
  const id = await asA.mutation(api.contacts.create, { primaryName: "Maria Alvarez", spouseName: "Tom Alvarez", moreHousehold: [LUIS] });
  await asA.mutation(api.contacts.update, { id, moreHousehold: [ANA, LUIS] });
  expect((await stored(id)).moreHousehold).toEqual([{ name: "Ana Alvarez", phone: "(239) 555-0142", email: "ana@example.com" }, LUIS]);
  await asA.mutation(api.contacts.update, { id, notes: "Likes blue" });
  expect((await stored(id)).moreHousehold).toHaveLength(2);
  // Taking the first member away leaves the others where they are: nobody is moved into the first member's place.
  await asA.mutation(api.contacts.update, { id, clearFields: ["spouseName"] });
  expect(await stored(id)).toMatchObject({ moreHousehold: [{ name: "Ana Alvarez" }, LUIS] });
  expect((await stored(id)).spouseName).toBeUndefined();
  await asA.mutation(api.contacts.update, { id, moreHousehold: [] });
  expect("moreHousehold" in (await stored(id))).toBe(false);
  expect((await stored(id)).notes).toBe("Likes blue");
});

it(`at most ${HOUSEHOLD_MORE_MAX} more; each needs a name on one line of at most 120; a phone and an email that are ones; nothing saved when refused`, async () => {
  const { asA, stored } = await setup();
  const id = await asA.mutation(api.contacts.create, { primaryName: "Maria Alvarez", moreHousehold: [LUIS] });
  const refused = async (moreHousehold: { name: string; phone?: string; email?: string }[], words: string) => {
    await expect(asA.mutation(api.contacts.update, { id, moreHousehold })).rejects.toThrow(words);
    await expect(asA.mutation(api.contacts.create, { primaryName: "New", moreHousehold })).rejects.toThrow(words);
  };
  const many = Array.from({ length: HOUSEHOLD_MORE_MAX + 1 }, (_, at) => ({ name: `Person ${at}` }));
  await refused(many, `Add up to ${HOUSEHOLD_MORE_MAX} more household members.`);
  await refused([{ name: "  " }], "Enter their name.");
  await refused([{ name: "x".repeat(121) }], "Keep the name to 120 characters.");
  await refused([{ name: "Ana\nAlvarez" }], "Keep the name on one line.");
  await refused([{ name: "Ana", phone: "555" }], "Enter a phone number of 7 digits");
  await refused([{ name: "Ana", email: "ana@" }], "Enter one email address like name@example.com, or leave it empty.");
  expect((await stored(id)).moreHousehold).toEqual([LUIS]);
  // Exactly the most is fine.
  await asA.mutation(api.contacts.update, { id, moreHousehold: many.slice(0, HOUSEHOLD_MORE_MAX) });
  expect((await stored(id)).moreHousehold).toHaveLength(HOUSEHOLD_MORE_MAX);
});

it("only this workspace's own contact, and only by someone who may edit", async () => {
  const { asA, asB, viewer, theirs, stored } = await setup();
  const id = await asA.mutation(api.contacts.create, { primaryName: "Maria Alvarez", moreHousehold: [LUIS] });
  await expect(asB.mutation(api.contacts.update, { id, moreHousehold: [ANA] })).rejects.toThrow("Contact not found");
  await expect(asA.mutation(api.contacts.update, { id: theirs, moreHousehold: [ANA] })).rejects.toThrow("Contact not found");
  await expect(viewer.mutation(api.contacts.update, { id, moreHousehold: [ANA] })).rejects.toThrow();
  expect(await asB.query(api.contacts.get, { id })).toBeNull();
  expect((await stored(id)).moreHousehold).toEqual([LUIS]);
  expect((await stored(theirs)).moreHousehold).toBeUndefined();
});

it("a contact with none, or with one household member, is stored exactly as before", async () => {
  const { asA, stored } = await setup();
  for (const one of [{}, { spouseName: "Tom Alvarez", spouseEmail: "tom@example.test" }]) {
    const id = await asA.mutation(api.contacts.create, { primaryName: "Maria Alvarez", ...one });
    await asA.mutation(api.contacts.update, { id, notes: "x" });
    expect("moreHousehold" in (await stored(id))).toBe(false);
  }
});
