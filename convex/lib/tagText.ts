/**
 * Tags as typed: "Buyer, Past Client" is two tags, wherever it is typed (the contact form, the contact page, an
 * imported file) and whatever reaches the server. One function, so every place reads a typed line the same way.
 */

/** Said under every box that takes tags, never as grey text inside it. */
export const TAG_SEPARATE_HINT = "Separate tags with commas.";

/** The same tag whatever the capitals or spacing: "past  client" is "Past Client". */
export const tagKey = (tag: string) => tag.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The tags in a list whose entries may each hold several, separated by commas: each one trimmed, inner spaces
 * made single, empty ones dropped, and a tag repeated (capitals aside) kept once, in its first spelling.
 */
export function cleanTags(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of entries) {
    for (const part of entry.split(",")) {
      const tag = part.trim().replace(/\s+/g, " ");
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) continue;
      seen.add(key);
      tags.push(tag);
    }
  }
  return tags;
}

/** The tags in one typed line: "Buyer, Past Client" → ["Buyer", "Past Client"]. */
export function tagsFromText(text: string): string[] {
  return cleanTags([text]);
}

/**
 * The tags a contact has, exactly as stored (an old one-piece "Buyer, VIP", or "buyer" beside "Buyer", stays as it
 * is), with the typed ones added: only typed text is cleaned, and a typed tag the contact already has (capitals
 * aside) is not added again.
 */
export function withTags(current: readonly string[], typed: string): string[] {
  const keys = new Set(current.map(tagKey));
  const added: string[] = [];
  for (const tag of tagsFromText(typed)) {
    if (keys.has(tagKey(tag))) continue;
    keys.add(tagKey(tag));
    added.push(tag);
  }
  return [...current, ...added];
}

/** At most this many tags on one contact, and this many characters in one tag (checked when tags are added). */
export const TAGS_PER_CONTACT = 50;
export const TAG_MAX_CHARACTERS = 60;
export const TAG_LIMITS = {
  tooLong: `A tag can be at most ${TAG_MAX_CHARACTERS} characters.`,
  tooMany: `A contact can have at most ${TAGS_PER_CONTACT} tags. Remove one before adding another.`,
  /** Under a box holding only commas or spaces, while its Add is greyed. */
  noTag: "Commas alone are not a tag: type a tag name.",
} as const;

/** What is wrong with the tags being added to these (only the added ones are checked), or null. */
export function tagLimitProblem(before: readonly string[], after: readonly string[]): string | null {
  const had = new Set(before);
  const added = after.filter((tag) => !had.has(tag));
  if (added.length === 0) return null;
  if (added.some((tag) => tag.length > TAG_MAX_CHARACTERS)) return TAG_LIMITS.tooLong;
  return after.length > TAGS_PER_CONTACT ? TAG_LIMITS.tooMany : null;
}

/**
 * The tags to store when a contact's tags are written: those it already has, given back exactly as stored, stay
 * exactly so; anything else is typed text, cleaned (split on commas, single spaces) and never a second copy of a tag
 * already there (capitals aside). `stored` is what the contact has now (none for a new contact: all typed).
 */
export function tagsToStore(given: readonly string[], stored: readonly string[] = []): string[] {
  const kept = new Set(stored);
  // A typed tag is never a second copy of one the contact keeps, wherever either comes in the list.
  const keys = new Set(given.filter((tag) => kept.has(tag)).map(tagKey));
  const result: string[] = [];
  for (const entry of given) {
    if (kept.has(entry)) {
      if (!result.includes(entry)) result.push(entry);
      continue;
    }
    for (const tag of tagsFromText(entry)) {
      if (keys.has(tagKey(tag))) continue;
      keys.add(tagKey(tag));
      result.push(tag);
    }
  }
  return result;
}

/** "Buyer", "Buyer and Past Client", "Buyer, Seller and Past Client". */
export function joinTags(tags: readonly string[]): string {
  return tags.length <= 1 ? (tags[0] ?? "") : `${tags.slice(0, -1).join(", ")} and ${tags[tags.length - 1]}`;
}
