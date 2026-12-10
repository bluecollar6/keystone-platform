/**
 * Today's "To get back to" (A13): the showings ticked "I still need to get back to this agent", and the open houses
 * of the last two weeks not yet marked done. Words and arithmetic shared by the server and the screen; nothing here
 * sends anything.
 */

/** Open houses are listed for this many days, today included. Said on the screen, so nothing leaves silently. */
export const OPEN_HOUSE_FOLLOW_UP_DAYS = 14;
/** The most of each kind Today lists, so many of one never hide the other; the rest are counted. */
export const SHOWINGS_SHOWN = 10;
export const OPEN_HOUSES_SHOWN = 10;
/** The most ticked showings read for one Today, those on archived houses included. */
export const TICKED_SHOWINGS_READ = 300;

/** "YYYY-MM-DD" this many days before the given one (calendar arithmetic, no time zone). */
export function daysBefore(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

/** The first open house day still listed on `today`. */
export const firstOpenHouseDay = (today: string) => daysBefore(today, OPEN_HOUSE_FOLLOW_UP_DAYS - 1);

export const TODAY_FOLLOW_UPS = {
  heading: "To get back to",
  intro: "Showings ticked to get back to the agent, and open houses from the last two weeks.",
  sameTick: "Done on a showing here also clears its tick on the house's Showings list.",
  viewer: "Only members who can edit can mark these done.",
  /** "Get back to Sam Lee (Gulf Realty) about" + the address + ": shown December 10, 2026, 2:00 PM." */
  showingBefore: (agent?: string, brokerage?: string) =>
    `Get back to ${agent ? agent : "the showing agent"}${brokerage ? ` (${brokerage})` : ""} about `,
  showingAfter: (when: string) => `: shown ${when}.`,
  /** "Follow up with the 6 people who came to the open house at" + the address + " on Saturday, December 12, 2026." */
  openHouseBefore: (people: number | null) =>
    `Follow up with ${people === null ? "the people" : people === 1 ? "the 1 person" : `the ${people} people`} who came to the open house at `,
  openHouseAfter: (day: string) => ` on ${day}.`,
  /** Why an open house marked done is listed again. */
  addedSinceDone: (added: number | null) =>
    `Back on this list: ${added === null ? "more people were" : added === 1 ? "1 more person was" : `${added} more people were`} added since this was marked done.`,
  /** What is past the showings listed, and where; null when that is all of them. */
  moreShowings: ({ count, maybe }: Rest) =>
    count > 0
      ? `And ${maybe ? "at least " : ""}${count} more ${count === 1 ? "showing" : "showings"} to get back to, under Showings on ${count === 1 ? "its property" : "their properties"}. ${count === 1 ? "It is" : "They are"} listed here as the showings above are marked done.`
      : maybe
        ? "There may be more showings to get back to: look under Showings on each property."
        : null,
  moreOpenHouses: ({ count, maybe }: Rest) =>
    count > 0
      ? `And ${maybe ? "at least " : ""}${count} more ${count === 1 ? "open house" : "open houses"} to follow up on, under Open house on ${count === 1 ? "its property" : "their properties"}. ${count === 1 ? "It is" : "They are"} listed here as the open houses above are marked done.`
      : maybe
        ? "There may be more open houses to follow up on: look under Open house on each property."
        : null,
  nothingLeft: "Nothing left to get back to.",
  showingDone: "Marked done. The showing's tick is cleared too.",
  openHouseDone: "Marked done.",
  undo: "Undo",
  undone: "Put back.",
  /** The showing was saved or removed somewhere else since this screen was drawn. */
  showingChanged: "That showing was changed or removed somewhere else, so nothing was done. Look under Showings on its property.",
  openHouseGone: "Nobody is on that open house's list any more, so there was nothing to mark.",
  openHouseChanged: "That open house was marked done again somewhere else, so it was left as it is.",
  failed: "That could not be marked done. Check your connection and try again.",
  undoFailed: "That could not be put back. Check your connection and try again.",
  tryAgain: "Try again",
} as const;

/** How many are past the rows shown; `maybe`: the read stopped at its limit, so there may be others. */
export type Rest = { count: number; maybe: boolean };
