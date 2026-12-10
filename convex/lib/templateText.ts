/**
 * What an email template must have, checked the same way in the form and on the server. The body is the editor's
 * HTML, and its cap is on that stored HTML's size in bytes (UTF-8, as stored), well under the size at which Gmail
 * cuts an email short. With at most TEMPLATES_MAX (100) templates, reading every one is at most about 5 MB, inside
 * Convex's 16 MiB read limit with room to spare.
 */
export const TEMPLATE_LIMITS = { name: 100, subject: 200, body: 50_000 } as const;

/** The most templates a workspace keeps, so the list always shows every one (100 × 50,000 bytes ≈ 5 MB at most). */
export const TEMPLATES_MAX = 100;
/** Campaigns read to say where each template is used: far more than a workspace has. Past it, "and possibly more". */
export const CAMPAIGNS_READ = 500;

/**
 * Characters as a person counts them, near enough: code points, so a common emoji (one code point, though two
 * UTF-16 units) is one. An emoji joined from several (a family, a flag) counts as several; Intl.Segmenter would count
 * those as one, but it is not in the convex tsconfig's lib and may not exist in the Convex runtime.
 */
export function characterCount(text: string): number {
  return [...text].length;
}

/** The stored size of a text in bytes (UTF-8). */
export const byteSize = (text: string) => new TextEncoder().encode(text).length;

/**
 * A short fingerprint of a template's saved words (FNV-1a), sent with a save as "based on" so a save made on top of a
 * version saved elsewhere in the meantime is refused instead of quietly replacing it.
 */
export function templateVersion(template: { name: string; subject: string; body: string }): string {
  return fingerprint(`${template.name}\u0000${template.subject}\u0000${template.body}`);
}

/** A short fingerprint of a text (FNV-1a, 32 bits, with its length): the same text always gives the same one. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${text.length}-${hash.toString(36)}`;
}

export const TEMPLATE_CHANGED_WHILE_SAVING =
  "This template was saved somewhere else while you were saving. Your changes are still here; nothing was saved.";

export type TemplateField = "name" | "subject" | "body";

/** True when the editor's HTML holds no words (an empty paragraph, spaces, line breaks). */
export function bodyIsEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
}

/** The problem with one field in plain words, or null. Name and subject are checked as they will be saved (trimmed). */
export function templateProblem(field: TemplateField, value: string): string | null {
  if (field === "name") {
    const name = value.trim();
    if (!name) return "Give the template a name.";
    if (characterCount(name) > TEMPLATE_LIMITS.name) return `Keep the name to ${TEMPLATE_LIMITS.name} characters.`;
    return null;
  }
  if (field === "subject") {
    const subject = value.trim();
    if (!subject) return "Write the subject line.";
    if (characterCount(subject) > TEMPLATE_LIMITS.subject) return `Keep the subject to ${TEMPLATE_LIMITS.subject} characters.`;
    return null;
  }
  if (bodyIsEmpty(value)) return "Write the email.";
  if (byteSize(value) > TEMPLATE_LIMITS.body) return "The email is too long. Shorten it, or split it into two steps.";
  return null;
}

/** "X", "X and Y", "X, Y and Z", or "X, Y and 3 more" past `shown` names. */
export function usedInWords(names: string[], shown = 2): string {
  if (names.length <= shown + 1) {
    return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`;
}
