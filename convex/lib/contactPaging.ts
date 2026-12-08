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

/** The name as it is ordered: capitals and accents do not change where someone sorts. */
export function contactNameKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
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
  primaryEmail?: string;
  primaryPhone?: string;
  tags?: string[];
  source?: string;
  unsubscribed?: boolean;
};

/**
 * Whether a contact belongs in the list for this search and filter. The search
 * keeps the list's long-standing meaning: part of the name, the spouse's name
 * or the email (any capitals), or part of the phone number as it was typed.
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
      (contact.primaryEmail?.toLowerCase().includes(term) ?? false) ||
      (contact.primaryPhone?.includes(term) ?? false)
    );
  }
  return true;
}
