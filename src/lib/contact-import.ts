import { contactSourceFromText } from "../../convex/lib/contactSource";

export const CONTACT_FIELDS = [
  { value: "__skip__", label: "— Skip —" },
  { value: "primaryName", label: "Primary Name / First Name" },
  { value: "lastName", label: "Last Name" },
  { value: "spouseName", label: "Household Member / First Name" },
  { value: "spouseLastName", label: "Household Member Last Name" },
  { value: "primaryPhone", label: "Primary Phone" },
  { value: "spousePhone", label: "Household Member Phone" },
  { value: "primaryEmail", label: "Primary Email" },
  { value: "spouseEmail", label: "Household Member Email" },
  { value: "mailingStreet", label: "Mailing Street" },
  { value: "mailingCity", label: "Mailing City" },
  { value: "mailingState", label: "Mailing State" },
  { value: "mailingZip", label: "Mailing ZIP" },
  { value: "secondaryStreet", label: "Secondary Street" },
  { value: "secondaryCity", label: "Secondary City" },
  { value: "secondaryState", label: "Secondary State" },
  { value: "secondaryZip", label: "Secondary ZIP" },
  { value: "source", label: "Source" },
  { value: "tags", label: "Tags" },
  { value: "notes", label: "Notes / Additional Family Details" },
] as const;

const AUTO_MAP: Record<string, string> = {
  name: "primaryName", "first name": "primaryName", "full name": "primaryName",
  "primary name": "primaryName", "last name": "lastName",
  spouse: "spouseName", "spouse name": "spouseName",
  "family member1-first name": "spouseName", "family member1-last name": "spouseLastName",
  phone: "primaryPhone", "primary phone": "primaryPhone", "phone number": "primaryPhone", mobile: "primaryPhone",
  "spouse phone": "spousePhone", "family member1-phone": "spousePhone",
  email: "primaryEmail", "primary email": "primaryEmail", "email address": "primaryEmail",
  "spouse email": "spouseEmail", "family member1-email": "spouseEmail",
  "street address(mailing address)": "mailingStreet", "mailing street": "mailingStreet",
  "city(mailing address)": "mailingCity", "mailing city": "mailingCity",
  "province(mailing address)": "mailingState", "mailing state": "mailingState",
  "postal code(mailing address)": "mailingZip", "mailing zip": "mailingZip",
  "secondary mailing address": "secondaryStreet", "secondary city": "secondaryCity",
  "secondary state": "secondaryState", "secondary zip": "secondaryZip",
  source: "source", tags: "tags", notes: "notes", comments: "notes",
  "other email": "notes", "other phone": "notes", "family member1-other email": "notes",
  "family member1-other phone": "notes", "family member2-first name": "notes",
  "family member2-last name": "notes", "family member2-email": "notes",
};

// Column names other CRMs, phones and hand-made spreadsheets use. Matched after
// punctuation is dropped, so "E-mail", "Zip Code" and "cell_phone" all land.
// When two columns point at the same field, mapContactRow keeps the first and
// files the rest as labeled notes, so nothing is lost.
const COMMON_NAMES: Record<string, string[]> = {
  primaryName: ["first", "firstname", "given name", "contact", "contact name", "client", "client name", "customer", "customer name", "display name"],
  lastName: ["last", "lastname", "surname", "family name"],
  spouseName: ["partner", "partner name", "spouse partner", "spouse first name", "partner first name", "significant other", "co owner", "co buyer", "co borrower", "second contact", "secondary contact"],
  spouseLastName: ["spouse last name", "partner last name"],
  primaryPhone: ["cell", "cell phone", "cellphone", "mobile phone", "mobile number", "cell number", "telephone", "tel", "phone 1", "primary phone number", "home phone", "work phone"],
  spousePhone: ["spouse cell", "spouse mobile", "partner phone", "partner cell"],
  primaryEmail: ["e mail", "e mail address", "email 1", "primary email address", "personal email", "work email"],
  spouseEmail: ["spouse e mail", "partner email"],
  mailingStreet: ["street", "street address", "address", "address 1", "address line 1", "address1", "mailing address", "home address", "street 1"],
  mailingCity: ["city", "town", "home city"],
  mailingState: ["state", "st", "province", "region", "home state"],
  mailingZip: ["zip", "zip code", "zipcode", "postal", "postal code", "postcode", "home zip"],
  source: ["lead source", "referral source", "how did you hear", "how you met", "how we met"],
  tags: ["tag", "category", "categories", "group", "groups", "label", "labels", "contact type", "type", "list", "hashtags", "group membership", "stage", "status", "lead type"],
  notes: ["background", "agent notes", "nickname", "middle name", "organization name", "organization title", "assigned to", "assigned agent", "lender", "note", "comment", "description", "remarks", "birthday", "birth date", "date of birth", "dob", "anniversary", "home anniversary", "closing date", "company", "employer", "job title", "children", "kids", "pets", "address 2", "address line 2", "address2", "apt", "unit", "suite", "country", "website"],
};
const COMMON_MAP = new Map(
  Object.entries(COMMON_NAMES).flatMap(([field, names]) => names.map((name) => [name, field] as const)),
);

const ADDRESS_PARTS: Record<string, string> = {
  street: "Street", city: "City", state: "State", region: "State", zip: "Zip", "postal code": "Zip",
};

/**
 * Numbered columns, the way Follow Up Boss, kvCORE and Google Contacts export
 * them: "Email 1", "Phone 2", "E-mail 1 - Value", "Address 1 - City". The first
 * of each lands in its field, a second address becomes the secondary address,
 * and every other one is kept as a labeled note.
 */
function numberedField(loose: string): string | undefined {
  const reach = /^(e ?mail|e ?mail address|phone|phone number|cell|cell phone|mobile|mobile phone) (\d+)(?: value)?$/.exec(loose);
  if (reach) {
    if (reach[2] !== "1") return "notes";
    return reach[1].includes("mail") ? "primaryEmail" : "primaryPhone";
  }
  const address = /^address (\d+) (street|city|state|region|zip|postal code)$/.exec(loose);
  if (address) {
    const part = ADDRESS_PARTS[address[2]];
    if (address[1] === "1") return `mailing${part}`;
    if (address[1] === "2") return `secondary${part}`;
    return "notes";
  }
  return undefined;
}

export function autoMapHeaders(headers: string[]): Record<string, string> {
  return Object.fromEntries(headers.map((header) => {
    const exact = header.toLowerCase().trim().replace(/\s+/g, " ");
    const loose = exact.replace(/[^a-z0-9]+/g, " ").trim();
    return [header, AUTO_MAP[exact] ?? AUTO_MAP[loose] ?? COMMON_MAP.get(loose) ?? numberedField(loose) ?? "__skip__"];
  }));
}

/** Columns the importer could not place on its own. */
export function unmatchedHeaders(mapping: Record<string, string>): string[] {
  return Object.entries(mapping).filter(([, field]) => field === "__skip__").map(([header]) => header);
}

type Address = { street: string; city: string; state: string; zip: string };
export type ImportedContact = {
  primaryName: string;
  spouseName?: string;
  primaryEmail?: string;
  spouseEmail?: string;
  primaryPhone?: string;
  spousePhone?: string;
  mailingAddress?: Address;
  secondaryAddress?: Address;
  source?: string;
  tags?: string[];
  notes?: string;
};

export function mapContactRow(headers: string[], row: string[], mapping: Record<string, string>, batchTags = ""): ImportedContact {
  const fields: Record<string, string> = {};
  const notes: string[] = [];
  headers.forEach((header, index) => {
    const field = mapping[header];
    const value = row[index]?.trim();
    if (!value || !field || field === "__skip__") return;
    if (field === "notes") notes.push(/^(notes|comments)$/i.test(header.trim()) ? value : `${header.trim()}: ${value}`);
    else if (field === "tags") fields.tags = [fields.tags, value].filter(Boolean).join(",");
    else if (!fields[field]) fields[field] = value;
    else if (fields[field] !== value) notes.push(`${header.trim()}: ${value}`);
  });
  const contact: ImportedContact = { primaryName: [fields.primaryName, fields.lastName].filter(Boolean).join(" ") };
  const spouseName = [fields.spouseName, fields.spouseLastName].filter(Boolean).join(" ");
  if (spouseName) contact.spouseName = spouseName;
  for (const field of ["primaryEmail", "spouseEmail", "primaryPhone", "spousePhone", "source"] as const) {
    if (fields[field]) contact[field] = fields[field];
  }
  for (const [prefix, target] of [["mailing", "mailingAddress"], ["secondary", "secondaryAddress"]] as const) {
    const address = { street: fields[`${prefix}Street`] ?? "", city: fields[`${prefix}City`] ?? "", state: fields[`${prefix}State`] ?? "", zip: fields[`${prefix}Zip`] ?? "" };
    // Excel stores some postal codes as numbers; restore leading zeroes for US ZIPs.
    if (/^\d{1,4}$/.test(address.zip) && /^(?:[A-Z]{2})$/i.test(address.state)) address.zip = address.zip.padStart(5, "0");
    if (Object.values(address).some(Boolean)) contact[target] = address;
  }
  const tags = [...new Set([fields.tags, batchTags].filter(Boolean).join(",").split(",").map((tag) => tag.trim()).filter(Boolean))];
  if (tags.length) contact.tags = tags;
  if (notes.length) contact.notes = notes.join("\n");
  return contact;
}

/**
 * A row as it is sent to be saved: its source in the stored form ("Referral" → "referral"), or left out when
 * the wording is not one the product knows, exactly as the preview says.
 */
export function contactForSaving(contact: ImportedContact): ImportedContact {
  const { source, ...rest } = contact;
  const known = contactSourceFromText(source);
  return known ? { ...rest, source: known } : rest;
}

/** The rows whose source column holds wording the product does not know (it is left empty). */
export function unrecognisedSources(contacts: ImportedContact[]): number {
  return contacts.filter((contact) => contact.source && !contactSourceFromText(contact.source)).length;
}

export function prepareImportRows(data: string[][]) {
  const populated = data.filter((row) => row.some((cell) => cell.trim()));
  if (populated.length < 2) throw new Error("The file needs a header row and at least one contact.");
  const headers = populated[0].map((header) => header.trim());
  if (headers.some((header) => !header) || new Set(headers).size !== headers.length) {
    throw new Error("Column headers must be nonempty and unique.");
  }
  const rows = populated.slice(1);
  if (rows.length > 10_000) throw new Error("Import at most 10,000 contacts at a time.");
  if (rows.some((row) => row.length > headers.length && row.slice(headers.length).some((cell) => cell.trim()))) {
    throw new Error("Some rows contain more values than the header row. Check the file before importing.");
  }
  return { headers, rows };
}
