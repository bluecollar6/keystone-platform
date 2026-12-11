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
 * A spelling as it is offered and applied: trimmed, inner spaces single, as the server stores typed text, so the
 * screen and the server agree on it.
 */
const singleSpaced = (name: string) => name.trim().replace(/\s+/g, " ");

/**
 * The spellings the workspace already uses (from tags.list), most used first: a typed tag that matches one, capitals
 * and spacing aside, is saved in that spelling, so "buyer" never starts a second Buyer tag (E-f3).
 */
export function knownSpellings(list: readonly { name: string; count: number }[]): string[] {
  return [...new Set([...list].sort((a, b) => b.count - a.count).map((tag) => singleSpaced(tag.name)))].filter(Boolean);
}

/**
 * Each tag in the workspace's spelling when the workspace already has it (capitals and spacing aside); a tag typed
 * in a spelling already in use stays as typed ("Buyer" stays "Buyer" even where "buyer" is used more).
 */
export function inKnownSpelling(tags: readonly string[], known: readonly string[]): string[] {
  const used = new Set(known.map(singleSpaced));
  const spelling = new Map<string, string>();
  for (const name of used) {
    const key = tagKey(name);
    if (key && !spelling.has(key)) spelling.set(key, name);
  }
  return tags.map((tag) => (used.has(singleSpaced(tag)) ? singleSpaced(tag) : (spelling.get(tagKey(tag)) ?? tag)));
}

/**
 * What a tag box suggests: the workspace's own tags (and the standard ones), single-spaced and each once, less those
 * the contact already has (capitals aside).
 */
export function tagSuggestions(list: readonly { name: string }[], have: readonly string[]): string[] {
  const had = new Set(have.map(tagKey));
  return [...new Set(list.map((tag) => singleSpaced(tag.name)))].filter((name) => name && !had.has(tagKey(name)));
}

/**
 * The tags a contact has, exactly as stored (an old one-piece "Buyer, VIP", or "buyer" beside "Buyer", stays as it
 * is), with the typed ones added: only typed text is cleaned, each typed tag takes the workspace's spelling when it
 * already has that tag (`known`, E-f3), and a typed tag the contact already has (capitals aside) is not added again.
 */
export function withTags(current: readonly string[], typed: string, known: readonly string[] = []): string[] {
  const keys = new Set(current.map(tagKey));
  const added: string[] = [];
  for (const tag of inKnownSpelling(tagsFromText(typed), known)) {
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
  tooMany: `A contact can have at most ${TAGS_PER_CONTACT} tags. Remove some before adding another.`,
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

/**
 * The tag a new visitor gets from an open house, typed in from paper or signed in online
 * (openHouseVisits.addVisitorContact), whatever the workspace renamed it to: the one place it is spelled, so the tags page can say it comes back.
 */
export const OPEN_HOUSE_TAG = "Open House";

/**
 * What a rename or removal did to one campaign that started from the tag (lib/campaignStart moveStartingTags): the
 * starting tag it has now, if any, and the campaign that already had the new name, when that is why it has none.
 */
export type StartingTagChange = { campaign: string; tag?: string; heldBy?: string };

/** Said on Settings → Tags when a rename cannot be made, and by the server as its backstop (E-f1). */
export const TAG_RENAME = {
  noName: "Type a name for the tag.",
  comma: "A tag name cannot have a comma: commas separate tags. Type one name.",
  /**
   * Under the box before Save, when the new name is a tag the workspace already has. `complete`: the counts are of
   * every contact (past 4,000 contacts they are not, and are said as "at least").
   */
  joins: (name: string, from: string, count: number, complete = true) =>
    count === 0
      ? complete
        ? `${name} is already a tag. No contact has ${from} yet, so ${from} simply goes.`
        : `${name} is already a tag. Saving moves any contacts tagged ${from} to it.`
      : `${name} is already a tag. Saving moves ${
          !complete ? `at least ${count} ${count === 1 ? "contact" : "contacts"}` : count === 1 ? "the 1 contact" : `the ${count} contacts`
        } tagged ${from} to it.`,
  renamed: (name: string) => `Renamed to ${name}`,
  /** After a rename onto a tag the workspace already had: the contacts joined it. */
  moved: (name: string) => `Moved to ${name}`,
  /** Under the rename and remove of OPEN_HOUSE_TAG only: a new visitor from the sign-in sheet gets it again. */
  openHouseReturns: `Open house sign-ins tag new visitors ${OPEN_HOUSE_TAG}, so the tag comes back with the next new visitor.`,
  /** Before Save or Delete, while Newsletters is on: the two groups become one, so more people may get it. */
  newslettersJoin: (from: string, to: string) => `Newsletters waiting to go to ${from}, and any being sent now, will go to everyone tagged ${to}.`,
  /** The same, for a tag removed with nothing in its place. */
  newslettersNobody: (from: string) => `A newsletter waiting to go only to ${from} will go to nobody, and one being sent now stops there.`,
  /** After a rename or removal: what it did to the campaigns that start from the tag, one sentence each. */
  campaigns: (changes: readonly StartingTagChange[], from: string, to?: string): string[] =>
    changes.length === 0
      ? []
      : [
          ...changes.map(({ campaign, tag, heldBy }) =>
            heldBy !== undefined
              ? `The campaign "${campaign}" has no starting tag now: ${to} already starts "${heldBy}", and one tag starts one campaign.`
              : tag === undefined
                ? `The campaign "${campaign}" has no starting tag now.`
                : tag === from
                  ? `The campaign "${campaign}" still has the starting tag ${from}, because ${OPEN_HOUSE_TAG} never starts a campaign.`
                  : `The starting tag of the campaign "${campaign}" is now ${tag}.`,
          ),
          "This added nobody to a campaign and took nobody out.",
        ],
  /** A suggested tag no contact had: it is renamed in the suggestions, and nobody changes. */
  noContactYet: (name: string) => `Renamed to ${name}. No contact had this tag yet.`,
  tooManySuggested: `A workspace can keep at most ${TAGS_PER_CONTACT} suggested tags.`,
} as const;

/** Why a typed name cannot be a tag's new name (or a removed tag's replacement), or null. One name, never a list. */
export function tagNameProblem(typed: string): string | null {
  if (typed.includes(",")) return TAG_RENAME.comma;
  const name = singleSpaced(typed);
  if (!name) return TAG_RENAME.noName;
  if (name.length > TAG_MAX_CHARACTERS) return TAG_LIMITS.tooLong;
  return null;
}

/**
 * The name a rename gives `from`, as the tags page works it out from what is typed and the workspace's tags
 * (tags.list): the typed name single-spaced; when it matches another tag, capitals and spacing aside, that tag's
 * spelling, so the two merge rather than sit side by side (the typed spelling when it is itself in use). The tag
 * being renamed never counts as a match, so "buyer" can be renamed "Buyer". `joins` names the tag it merges into.
 */
export function renameTarget(
  typed: string,
  from: string,
  list: readonly { name: string; count: number }[],
): { problem: string } | { problem: null; name: string; joins: boolean } {
  const problem = tagNameProblem(typed);
  if (problem) return { problem };
  // Left as it was: nothing to do, even where another spelling of it is in use.
  if (singleSpaced(typed) === from) return { problem: null, name: from, joins: false };
  const [name] = inKnownSpelling([singleSpaced(typed)], knownSpellings(list.filter((tag) => tag.name !== from)));
  return { problem: null, name, joins: name !== from && list.some((tag) => tag.name !== from && singleSpaced(tag.name) === name) };
}

/** The workspace's suggested tags most a workspace can keep: as many as a contact can have. */
export const SUGGESTED_TAGS_MAX = TAGS_PER_CONTACT;

/**
 * The suggested tags after a rename or removal, or null when it does not touch them. A rename replaces the name
 * where it stands (once, should the new name be there already); a removal takes it out. An empty list is kept as
 * empty: the agent removed them all. Never more than SUGGESTED_TAGS_MAX, or any longer than a tag may be.
 */
export function suggestedTagsAfter(
  suggested: readonly string[],
  change: { kind: "rename" | "remove"; from: string; to?: string },
): string[] | null {
  if (!suggested.includes(change.from)) return null;
  const next =
    change.kind === "rename" && change.to !== undefined
      ? [...new Set(suggested.map((tag) => (tag === change.from ? (change.to as string) : tag)))]
      : suggested.filter((tag) => tag !== change.from);
  if (next.length > SUGGESTED_TAGS_MAX) throw new Error(TAG_RENAME.tooManySuggested);
  if (next.some((tag) => tag.length > TAG_MAX_CHARACTERS)) throw new Error(TAG_LIMITS.tooLong);
  return next;
}
