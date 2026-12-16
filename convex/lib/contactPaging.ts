/**
 * Shared by the server and the browser (no Convex imports): how the contact
 * list is paged, ordered by name, and matched against a search or filter.
 */

/** The most contacts one page of the list reads. */
export const CONTACT_PAGE_ROWS = 500;

/** Up to this many contacts the screen loads quietly, so every number it shows is exact. */
export const CONTACT_COUNT_CEILING = 2000;

/** Tag counts look through at most this many contacts (16 MiB ÷ 4,000 leaves 4 KB per contact). */
export const TAG_COUNT_CAP = 4000;

/** The longest search the list sends, in characters; anything longer is cut to this, never refused. */
export const CONTACT_SEARCH_MAX = 200;

/**
 * A search as the list sends it: trimmed and cut to 200 characters. It is cut by
 * whole characters (code points), never through the middle of an emoji, because
 * half an emoji is text Convex refuses.
 */
export function contactSearchText(search: string): string {
  return Array.from(search.trim()).slice(0, CONTACT_SEARCH_MAX).join("").trim();
}

/** The name as it is ordered: capitals and accents do not change where someone sorts. */
export function contactNameKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

/**
 * The name key turned around, so that an index read newest-first (or highest
 * first) still keeps people who tie on the date or score in A to Z order, as the
 * list always has. Each character becomes six hex digits of (0x10FFFF − its code
 * point), which reverses the order of characters, and a final "g" (above every
 * hex digit) puts a name before the longer names it begins ("ann" before "anna").
 */
export function contactNameDesc(name: string): string {
  let reversed = "";
  for (const character of contactNameKey(name)) {
    reversed += (0x10ffff - (character.codePointAt(0) ?? 0)).toString(16).padStart(6, "0");
  }
  return `${reversed}g`;
}

/** The two name fields stored on every contact for ordering. */
export function contactNameFields(name: string) {
  return { nameKey: contactNameKey(name), nameDesc: contactNameDesc(name) };
}

export type ContactFilter = {
  search?: string;
  tag?: string;
  source?: string;
  unsubscribedOnly?: boolean;
};

type Matchable = {
  primaryName: string;
  spouseName?: string;
  /** Household members after the first (lib/household): only their names are searched, as the first member's. */
  moreHousehold?: { name: string }[];
  primaryEmail?: string;
  primaryPhone?: string;
  tags?: string[];
  source?: string;
  unsubscribed?: boolean;
};

/**
 * Whether a contact belongs in the list for this search and filter. The search
 * keeps the list's long-standing meaning: part of the name, the spouse's name
 * (or any other household member's) or the email (any capitals), or part of the
 * phone number as it was typed.
 */
export function contactMatches(contact: Matchable, filter: ContactFilter): boolean {
  if (filter.tag && !contact.tags?.includes(filter.tag)) return false;
  if (filter.source && contact.source !== filter.source) return false;
  if (filter.unsubscribedOnly && !contact.unsubscribed) return false;
  if (filter.search) {
    const term = filter.search.toLowerCase();
    return (
      contact.primaryName.toLowerCase().includes(term) ||
      (contact.spouseName?.toLowerCase().includes(term) ?? false) ||
      (contact.moreHousehold?.some((member) => member.name.toLowerCase().includes(term)) ?? false) ||
      (contact.primaryEmail?.toLowerCase().includes(term) ?? false) ||
      (contact.primaryPhone?.includes(term) ?? false)
    );
  }
  return true;
}
