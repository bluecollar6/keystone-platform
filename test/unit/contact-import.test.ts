import { describe, expect, it } from "vitest";
import { autoMapHeaders, mapContactRow, prepareImportRows } from "@/lib/contact-import";

describe("contact spreadsheet mapping", () => {
  it("preserves household names, both addresses, additional family details, and SOI tags", () => {
    const headers = ["First Name", "Last Name", "Family Member1-First Name", "Family Member1-Last Name", "Primary Email", " Other Phone", "Street Address(Mailing  Address)", "City(Mailing Address)", "Province(Mailing Address)", "Postal Code(Mailing Address)", "Secondary Mailing Address", "Secondary City", "Secondary State", "Secondary Zip", "Family Member2-First Name", "Other Email"];
    const row = ["Jane", "Example", "Alex", "Example", "jane@example.test", "555-1234", "1 Main St", "Boston", "MA", "2110", "2 Oak St", "Naples", "FL", "34102", "Sam", "other@example.test"];
    expect(mapContactRow(headers, row, autoMapHeaders(headers), "SOI")).toEqual({
      primaryName: "Jane Example", spouseName: "Alex Example", primaryEmail: "jane@example.test",
      mailingAddress: { street: "1 Main St", city: "Boston", state: "MA", zip: "02110" },
      secondaryAddress: { street: "2 Oak St", city: "Naples", state: "FL", zip: "34102" },
      tags: ["SOI"], notes: "Other Phone: 555-1234\nFamily Member2-First Name: Sam\nOther Email: other@example.test",
    });
  });
  it("rejects ambiguous headers and ignores formatted empty rows", () => {
    expect(() => prepareImportRows([["Name", "Name"], ["A", "B"]])).toThrow("unique");
    expect(prepareImportRows([["Name"], ["Jane"], ["", ""]]).rows).toHaveLength(1);
    expect(() => prepareImportRows([["Name"], ["Jane", "Lost data"]])).toThrow("more values");
  });
  it("E-f2: a file's tags and the batch's tags are split on commas the same way as everywhere else, each kept once", () => {
    const mapped = mapContactRow(["Name", "Tags"], ["Jane", " Buyer,past   client, BUYER ,,"], { Name: "primaryName", Tags: "tags" }, "SOI, Past Client");
    expect(mapped.tags).toEqual(["Buyer", "past client", "SOI"]);
  });
  it("does not force SOI onto later non-SOI imports", () => {
    expect(mapContactRow(["Name"], ["Jane"], { Name: "primaryName" }).tags).toBeUndefined();
  });
});

it("keeps alternate emails and phones in labeled notes", () => {
  const headers = ["Name", "Email", "Email Address", "Phone", "Mobile"];
  const contact = mapContactRow(headers, ["Sam", "sam@example.test", "other@example.test", "5550001", "5550002"], autoMapHeaders(headers));
  expect(contact.primaryEmail).toBe("sam@example.test");
  expect(contact.primaryPhone).toBe("5550001");
  expect(contact.notes).toBe("Email Address: other@example.test\nMobile: 5550002");
});

it("recognises the column names other tools and hand-made spreadsheets use", () => {
  const headers = ["First Name", "Last Name", "Spouse", "E-mail", "Cell", "Home Phone", "Street", "City", "State", "Zip Code", "Birthday", "Category"];
  const mapping = autoMapHeaders(headers);
  expect(Object.values(mapping)).not.toContain("__skip__");
  const contact = mapContactRow(headers, ["Alex", "Rivera", "Sam", "alex@example.test", "239-555-0101", "239-555-0199", "12 Palm Way", "Naples", "FL", "34102", "03/14", "SOI"], mapping);
  expect(contact).toEqual({
    primaryName: "Alex Rivera", spouseName: "Sam", primaryEmail: "alex@example.test", primaryPhone: "239-555-0101",
    mailingAddress: { street: "12 Palm Way", city: "Naples", state: "FL", zip: "34102" },
    tags: ["SOI"], notes: "Home Phone: 239-555-0199\nBirthday: 03/14",
  });
  expect(autoMapHeaders(["cell_phone", "ZIP", "Postal Code", "Favorite Color"])).toEqual({ cell_phone: "primaryPhone", ZIP: "mailingZip", "Postal Code": "mailingZip", "Favorite Color": "__skip__" });
});

it("places the numbered columns that Follow Up Boss, kvCORE and Google Contacts export", () => {
  const google = ["First Name", "Middle Name", "Last Name", "Organization Name", "Labels", "E-mail 1 - Label", "E-mail 1 - Value", "E-mail 2 - Value", "Phone 1 - Value", "Address 1 - Street", "Address 1 - City", "Address 1 - Region", "Address 1 - Postal Code", "Address 2 - Street", "Address 2 - City", "Address 2 - Region", "Address 2 - Postal Code"];
  const mapping = autoMapHeaders(google);
  expect(mapping["E-mail 1 - Label"]).toBe("__skip__");
  const contact = mapContactRow(google, ["Dana", "Q", "Lopez", "Lopez Roofing", "Past Client", "* Home", "dana@example.test", "d2@example.test", "239-555-0110", "8 Gulf Rd", "Cape Coral", "FL", "33904", "4 Lake St", "Columbus", "OH", "43004"], mapping);
  expect(contact).toEqual({
    primaryName: "Dana Lopez", primaryEmail: "dana@example.test", primaryPhone: "239-555-0110",
    mailingAddress: { street: "8 Gulf Rd", city: "Cape Coral", state: "FL", zip: "33904" },
    secondaryAddress: { street: "4 Lake St", city: "Columbus", state: "OH", zip: "43004" },
    tags: ["Past Client"], notes: "Middle Name: Q\nOrganization Name: Lopez Roofing\nE-mail 2 - Value: d2@example.test",
  });
  expect(autoMapHeaders(["Email 1", "Email 2", "Phone 1", "Phone 2", "Cell Phone 1", "Address 1 Zip", "Address 3 City", "Stage", "Hashtags", "Background"])).toEqual({
    "Email 1": "primaryEmail", "Email 2": "notes", "Phone 1": "primaryPhone", "Phone 2": "notes", "Cell Phone 1": "primaryPhone",
    "Address 1 Zip": "mailingZip", "Address 3 City": "notes", Stage: "tags", Hashtags: "tags", Background: "notes",
  });
});
