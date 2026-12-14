import { describe, expect, it } from "vitest";
import { contactMergeValues } from "../lib/mergeFields";
import { mergeFields } from "../templates";

/**
 * templates.mergeFields as it was before the contact's own fields moved to lib/mergeFields (contactMergeValues), kept
 * here word for word: what drips and newsletters send must not change by one byte.
 */
function mergeFieldsBefore(
  contact: { primaryName: string; spouseName?: string },
  agent: { name?: string; phone?: string; email?: string } | null | undefined,
  org: { name: string },
): Record<string, string> {
  return {
    "{{firstName}}": contact.primaryName.split(" ")[0] ?? "",
    "{{lastName}}": contact.primaryName.split(" ").slice(1).join(" ") ?? "",
    "{{spouseName}}": contact.spouseName ?? "",
    "{{agentName}}": agent?.name ?? org.name,
    "{{agentPhone}}": agent?.phone ?? "",
    "{{agentEmail}}": agent?.email ?? "",
    "{{companyName}}": org.name,
  };
}

const CONTACTS = [
  { primaryName: "Ana Ruiz" },
  { primaryName: "Ana" },
  { primaryName: "" },
  { primaryName: " Ana Ruiz" },
  { primaryName: "Ana  Ruiz " },
  { primaryName: "Ana Maria de la Cruz", spouseName: "Luis" },
  { primaryName: "Zoë O'Brien", spouseName: "" },
  { primaryName: "<b>Dana</b> {{agentPhone}}", spouseName: "{{lastName}}" },
];
const AGENTS = [
  null,
  undefined,
  {},
  { name: "Sam Agent" },
  { name: "Sam Agent", phone: "(239) 555-0101", email: "sam@example.test" },
  { name: "", phone: "", email: "" },
];
const ORGS = [{ name: "Sam & Co" }, { name: "" }];

describe("a contact's own merge fields, moved to lib/mergeFields", () => {
  it("templates.mergeFields gives the very same output as before, key order included, for every case", () => {
    for (const contact of CONTACTS) {
      for (const agent of AGENTS) {
        for (const org of ORGS) {
          expect(JSON.stringify(mergeFields(contact, agent, org))).toBe(JSON.stringify(mergeFieldsBefore(contact, agent, org)));
        }
      }
    }
  });

  it("are the first word of the name, the rest of it, and the spouse's name", () => {
    expect(contactMergeValues({ primaryName: "Ana Maria Ruiz", spouseName: "Luis" })).toEqual({
      "{{firstName}}": "Ana",
      "{{lastName}}": "Maria Ruiz",
      "{{spouseName}}": "Luis",
    });
    expect(contactMergeValues({ primaryName: "Ana" })).toEqual({ "{{firstName}}": "Ana", "{{lastName}}": "", "{{spouseName}}": "" });
  });
});
