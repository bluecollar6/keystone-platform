/**
 * Shared by the server and the browser (no Convex imports): the merge fields
 * drips and newsletters can fill, how they are filled, and the check that
 * refuses any other {{field}}. The template preview uses the same list.
 */

/** Every merge field we can fill, with the sample value the template preview shows. */
export const MERGE_FIELD_SAMPLES = {
  "{{firstName}}": "John",
  "{{lastName}}": "Smith",
  "{{spouseName}}": "Jane",
  "{{agentName}}": "Agent Name",
  "{{agentPhone}}": "(555) 123-4567",
  "{{agentEmail}}": "agent@example.com",
  "{{companyName}}": "Acme Realty",
} as const;

export type MergeFieldToken = keyof typeof MERGE_FIELD_SAMPLES;

/** The known fields, as they are typed: {{firstName}}, {{lastName}}, … */
export const MERGE_FIELD_TOKENS = Object.keys(MERGE_FIELD_SAMPLES) as MergeFieldToken[];

/** A {{field}} as written in a template, spaces inside the braces allowed. */
const FIELD_PATTERN = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

/** Text made safe to put inside HTML: & < > " ' become entities, so a value can never become markup. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Fill the {{fields}} in one pass: each field is replaced once, and what was
 * put in is never read again, so a name typed as "{{agentPhone}}" stays as
 * typed. Filling an HTML body ("html") escapes every value; filling a subject
 * or a text message ("text") does not. A field not in `values` is left as typed.
 */
export function fillMergeFields(text: string, values: Record<string, string>, as: "html" | "text"): string {
  return text.replace(FIELD_PATTERN, (written: string, name: string) => {
    const value = values[`{{${name}}}`];
    if (value === undefined) return written;
    return as === "html" ? escapeHtml(value) : value;
  });
}

/**
 * A contact's own fields, as drips and newsletters fill them: the first word of the name, the rest of it, and the
 * spouse's name. One place, so a preview "as" a real person shows what that person would get.
 */
export function contactMergeValues(contact: { primaryName: string; spouseName?: string }) {
  return {
    "{{firstName}}": contact.primaryName.split(" ")[0] ?? "",
    "{{lastName}}": contact.primaryName.split(" ").slice(1).join(" ") ?? "",
    "{{spouseName}}": contact.spouseName ?? "",
  };
}

/** The {{fields}} in these texts that cannot be filled in, each once, as {{name}}. */
export function unknownMergeFields(...texts: string[]): string[] {
  const unknown = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(FIELD_PATTERN)) {
      const token = `{{${match[1]}}}`;
      if (!(token in MERGE_FIELD_SAMPLES)) unknown.add(token);
    }
  }
  return [...unknown];
}

/** The plain refusal for fields that cannot be filled in, naming them and the ones that can. */
export function unknownMergeFieldsMessage(unknown: string[]): string {
  const named = unknown.length === 1 ? unknown[0] : `${unknown.slice(0, -1).join(", ")} and ${unknown[unknown.length - 1]}`;
  return `This uses ${named}, which cannot be filled in. Remove it or use one of: ${MERGE_FIELD_TOKENS.join(", ")}.`;
}

/** Throws the plain refusal when any of these texts uses a field that cannot be filled in. */
export function refuseUnknownMergeFields(...texts: string[]): void {
  const unknown = unknownMergeFields(...texts);
  if (unknown.length > 0) throw new Error(unknownMergeFieldsMessage(unknown));
}
