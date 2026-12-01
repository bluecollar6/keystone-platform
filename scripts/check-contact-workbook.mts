import { readSheet } from "read-excel-file/node";
import { autoMapHeaders, mapContactRow, prepareImportRows } from "../src/lib/contact-import.ts";

const file = process.argv[2];
if (!file) throw new Error("Usage: node scripts/check-contact-workbook.mts /path/to/contacts.xlsx");
const data = (await readSheet(file)).map((row) => row.map((cell) => cell === null || cell === undefined ? "" : String(cell)));
const { headers, rows } = prepareImportRows(data);
const mapping = autoMapHeaders(headers);
const contacts = rows.map((row) => mapContactRow(headers, row, mapping, "SOI"));
const missingNames = contacts.filter((contact) => !contact.primaryName).length;
const unmappedColumns = headers.filter((header) => mapping[header] === "__skip__");
// Only structural counts leave this process; never print contact names or addresses.
process.stdout.write(JSON.stringify({
  rows: rows.length, missingNames, unmappedColumns,
  primaryEmails: contacts.filter((contact) => contact.primaryEmail).length,
  mailingAddresses: contacts.filter((contact) => contact.mailingAddress).length,
  secondaryAddresses: contacts.filter((contact) => contact.secondaryAddress).length,
  householdMembers: contacts.filter((contact) => contact.spouseName).length,
  additionalDetails: contacts.filter((contact) => contact.notes).length,
}, null, 2) + "\n");
if (missingNames || unmappedColumns.length) process.exitCode = 1;
