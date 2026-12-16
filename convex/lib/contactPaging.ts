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
  spousePhone?: string;
  spouseEmail?: string;
  /** Household members after the first (lib/household): found by name, email and phone, for finding only. */
  moreHousehold?: { name: string; phone?: string; email?: string }[];
  primaryEmail?: string;
  primaryPhone?: string;
  tags?: string[];
  source?: string;
  unsubscribed?: boolean;
};

/** Part of a name or an email, any capitals; part of a phone number as it was typed. `term` is in small letters. */
const wordsHave = (text: string | undefined, term: string) => text?.toLowerCase().includes(term) ?? false;
const phoneHas = (phone: string | undefined, term: string) => phone?.includes(term) ?? false;

/**
 * The household member a search found the contact through, when it did not find them by their own name, email or
 * phone: a household member (the first, or a further one) by name, email or phone, for finding only. The first one
 * without a name is named "Household member", as on their page. Undefined otherwise.
 */
export function householdMatch(contact: Matchable, search: string): string | undefined {
  const term = search.toLowerCase();
  if (wordsHave(contact.primaryName, term) || wordsHave(contact.primaryEmail, term) || phoneHas(contact.primaryPhone, term)) return undefined;
  if (wordsHave(contact.spouseName, term) || wordsHave(contact.spouseEmail, term) || phoneHas(contact.spousePhone, term)) {
    return contact.spouseName ?? "Household member";
  }
  return contact.moreHousehold?.find((member) => wordsHave(member.name, term) || wordsHave(member.email, term) || phoneHas(member.phone, term))?.name;
}

/**
 * Whether a contact belongs in the list for this search and filter. The search
 * keeps the list's long-standing meaning: part of the name, the spouse's name
 * or the email (any capitals), or part of the phone number as it was typed;
 * and the same for every household member's name, email and phone.
 */
export function contactMatches(contact: Matchable, filter: ContactFilter): boolean {
  if (filter.tag && !contact.tags?.includes(filter.tag)) return false;
  if (filter.source && contact.source !== filter.source) return false;
  if (filter.unsubscribedOnly && !contact.unsubscribed) return false;
  if (filter.search) {
    const term = filter.search.toLowerCase();
    return (
      wordsHave(contact.primaryName, term) ||
      wordsHave(contact.primaryEmail, term) ||
      phoneHas(contact.primaryPhone, term) ||
      householdMatch(contact, filter.search) !== undefined
    );
  }
  return true;
}
