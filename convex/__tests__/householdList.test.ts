import { expect, it } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// The contact list finds a contact by the name of any household member, the extra ones too, and says on the row who
// else is in the household beyond the first; a row for a contact with no extra members is exactly as before.

async function setup() {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "list-a" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const page = async (search?: string) =>
    (await asA.query(api.contacts.listPage, { paginationOpts: { numItems: 50, cursor: null }, sort: "name", descending: false, ...(search ? { search } : {}) })).page;
  return { asA, page };
}

it("a search for an extra household member's name, any capitals, finds the contact; so does part of their phone or email", async () => {
  const { asA, page } = await setup();
  await asA.mutation(api.contacts.create, {
    primaryName: "Maria Alvarez",
    spouseName: "Tom Alvarez",
    moreHousehold: [{ name: "Ana Ruiz", phone: "(239) 555-0142", email: "ana@example.com" }, { name: "Luis Ortega" }],
  });
  await asA.mutation(api.contacts.create, { primaryName: "Sam Lee" });
  for (const search of ["ortega", "ANA RU", "Tom"]) expect((await page(search)).map((row) => row.primaryName)).toEqual(["Maria Alvarez"]);
  // Part of an extra member's phone as it was typed, or of their email in any capitals, as the contact's own are found.
  for (const search of ["0142", "555-0142", "ANA@EXAMPLE"]) expect((await page(search)).map((row) => row.primaryName)).toEqual(["Maria Alvarez"]);
  // The first member's phone and email find the contact the same way, and the row names them.
  await asA.mutation(api.contacts.create, { primaryName: "Ada Byrne", spouseName: "Ben Byrne", spousePhone: "(239) 555-0999", spouseEmail: "ben@example.test" });
  for (const search of ["0999", "BEN@example"]) {
    expect((await page(search)).map((row) => [row.primaryName, row.matchedHousehold])).toEqual([["Ada Byrne", "Ben Byrne"]]);
  }
});

it("found through a household member and not the contact's own name, email or phone, the row says who", async () => {
  const { asA, page } = await setup();
  await asA.mutation(api.contacts.create, {
    primaryName: "Maria Alvarez",
    primaryEmail: "maria@example.test",
    spouseName: "Tom Alvarez",
    moreHousehold: [{ name: "Rosa Alvarez", phone: "(239) 555-0162" }, { name: "Diego Alvarez", email: "diego.alvarez@example.com" }],
  });
  const who = async (search?: string) => (await page(search)).map((row) => row.matchedHousehold);
  expect(await who("0162")).toEqual(["Rosa Alvarez"]);
  expect(await who("Diego.ALV")).toEqual(["Diego Alvarez"]);
  expect(await who("tom")).toEqual(["Tom Alvarez"]);
  // The contact's own fields come first: nobody is named.
  for (const search of ["maria", "maria@example", "Alvarez"]) expect(await who(search)).toEqual([undefined]);
  expect(await who()).toEqual([undefined]);
});

it("the row carries the extra members' names, in order, only when there are some; a row without is exactly as before", async () => {
  const { asA, page } = await setup();
  await asA.mutation(api.contacts.create, { primaryName: "Alma One", spouseName: "Tom Alvarez", moreHousehold: [{ name: "Ana Ruiz" }, { name: "Luis Ortega" }] });
  await asA.mutation(api.contacts.create, { primaryName: "Bea Two", moreHousehold: [{ name: "Kai Moss" }] });
  await asA.mutation(api.contacts.create, { primaryName: "Cy Three", spouseName: "Dee Three", primaryEmail: "cy@example.test" });
  const rows = await page();
  expect(rows.map((row) => row.moreHouseholdNames)).toEqual([["Ana Ruiz", "Luis Ortega"], ["Kai Moss"], undefined]);
  const { _id: _, _creationTime: __, ...plain } = rows[2];
  expect(plain).toEqual({ primaryName: "Cy Three", spouseName: "Dee Three", primaryEmail: "cy@example.test" });
});
