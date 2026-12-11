import { isRealDate } from "./openHouseVisits";
import { characterCount } from "./templateText";

/**
 * Posts an agent plans to put on their social pages by hand. One set of rules for the server, the screen and the tests.
 * Nothing in the program posts: "posted" is only ever what a person says they did.
 */

/** Where a post can go, and the most characters each takes. */
export const PLACES = {
  facebook: { name: "Facebook", maxChars: 63206 },
  instagram: { name: "Instagram", maxChars: 2200 },
  linkedin: { name: "LinkedIn", maxChars: 3000 },
} as const;
export type Place = keyof typeof PLACES;
export const PLACE_KEYS = Object.keys(PLACES) as Place[];

/** The most characters of one planned post. */
export const PLANNED_WORDS_MAX = 5000;
/** Planned and not posted yet, for one workspace. */
export const PLANNED_MAX = 200;
export const PLANNED_FULL = `You have ${PLANNED_MAX} planned posts, the most there can be. Delete one you will not post, or mark it as posted.`;

/** What was typed. `day` is a calendar day, "YYYY-MM-DD", or "" for none. */
export type PlannedPost = { words: string; places: readonly Place[]; day: string };

/** A planned post as saved, to compare: a change is refused when it was saved by somebody else since it was opened. */
export const plannedVersion = ({ words, places, day }: PlannedPost): string => JSON.stringify([words, [...places].sort(), day]);
export const PLANNED_CHANGED =
  "Somebody else changed this post while you had it open, so yours was not saved. Copy your words, press Cancel, and open it again to see theirs.";

/** On the open form when the post is deleted under it. */
export const PLANNED_DELETED =
  "Somebody deleted this post while you had it open. Your words are still here: copy them, or save them as a new post.";

/** What is wrong with each part, in plain words. */
export function plannedProblems({ words, places, day }: PlannedPost): Partial<Record<keyof PlannedPost, string>> {
  const problems: Partial<Record<keyof PlannedPost, string>> = {};
  const count = characterCount(words.trim());
  const tight = places.find((place) => count > PLACES[place].maxChars);
  if (count === 0) problems.words = "Write the words first.";
  else if (count > PLANNED_WORDS_MAX) problems.words = `At most ${PLANNED_WORDS_MAX.toLocaleString("en-US")} characters. This has ${count.toLocaleString("en-US")}.`;
  else if (tight) problems.words = `${PLACES[tight].name} takes at most ${PLACES[tight].maxChars.toLocaleString("en-US")} characters. This has ${count.toLocaleString("en-US")}.`;
  if (places.length === 0) problems.places = "Tick at least one place.";
  if (!day) problems.day = "Choose the day.";
  else if (!isRealDate(day)) problems.day = "Choose a real date.";
  return problems;
}

/** "Facebook", "Facebook and LinkedIn", "Facebook, Instagram and LinkedIn". */
export function placeNames(places: readonly Place[]): string {
  const names = PLACE_KEYS.filter((place) => places.includes(place)).map((place) => PLACES[place].name);
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Sat, Dec 12", with the year when it is not the one `today` is in. Read as the calendar day it is. */
export function dayLabel(day: string, today: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}
