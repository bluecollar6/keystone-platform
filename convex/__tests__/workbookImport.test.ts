import { expect, it } from "vitest";
import { readSheet } from "read-excel-file/node";
import { api } from "../_generated/api";
import { autoMapHeaders, mapContactRow, prepareImportRows } from "../../src/lib/contact-import";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// Opt-in local integration check. The workbook and its personal data never enter the repo.
it.skipIf(!process.env.CONTACT_IMPORT_WORKBOOK)("imports the supplied workbook into an isolated local database and safely skips a repeat import", async () => {
  const data = (await readSheet(process.env.CONTACT_IMPORT_WORKBOOK!)).map((row) => row.map((cell) => cell === null || cell === undefined ? "" : String(cell)));
  const { headers, rows } = prepareImportRows(data);
  const mapping = autoMapHeaders(headers);
  expect(Object.values(mapping)).not.toContain("__skip__");
  const contacts = rows.map((row) => mapContactRow(headers, row, mapping, "SOI"));
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "import_test" });
  const user = t.withIdentity(makeIdentity("import_test"));
  let created = 0;
  for (let i = 0; i < contacts.length; i += 25) {
    const result = await user.mutation(api.contactImport.importBatch, { contacts: contacts.slice(i, i + 25), duplicateAction: "skip" });
    expect(result.errors).toEqual([]);
    created += result.created;
  }
  expect(created).toBe(rows.length);
  if (process.env.CONTACT_IMPORT_EXPECTED_ROWS) expect(created).toBe(Number(process.env.CONTACT_IMPORT_EXPECTED_ROWS));
  const stored = await t.run((ctx) => ctx.db.query("contacts").collect());
  expect(stored).toHaveLength(rows.length);
  stored.forEach((contact, index) => {
    const { _id: _id, _creationTime: _creationTime, organizationId: _org, createdAt: _createdAt, ...fields } = contact;
    expect(fields).toEqual(contacts[index]);
  });
  let skipped = 0;
  for (let i = 0; i < contacts.length; i += 25) {
    const result = await user.mutation(api.contactImport.importBatch, { contacts: contacts.slice(i, i + 25), duplicateAction: "skip" });
    expect(result.created).toBe(0);
    skipped += result.skipped;
  }
  expect(skipped).toBe(rows.length);
});
