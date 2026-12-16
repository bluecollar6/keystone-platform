/**
 * A house that has any showing or offer is kept: it is not deleted for good (the owner's yes of 2026-12-15).
 * These are the words for what it keeps, shared by the refusal and the Delete box.
 */

/** "3 showings and 1 offer"; only the kinds it has are named. */
export function keptCount(showings: number, offers: number): string {
  return [
    showings > 0 ? `${showings} ${showings === 1 ? "showing" : "showings"}` : null,
    offers > 0 ? `${offers} ${offers === 1 ? "offer" : "offers"}` : null,
  ]
    .filter(Boolean)
    .join(" and ");
}

export const REMOVE_THEM_FIRST = "To delete it for good, remove its showings and offers first, one by one.";

/** The refusal when the house is asked to be deleted anyway. */
export function keptWords(showings: number, offers: number): string {
  return `This house has ${keptCount(showings, offers)}, so it is kept: it is not deleted for good. Archive it to hide it from your list. ${REMOVE_THEM_FIRST}`;
}
