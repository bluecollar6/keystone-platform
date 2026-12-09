import { MAX_TEAM_PEOPLE, TEAM_MAX } from "../../convex/lib/agentTeam";
import { PHOTO_GROUPS } from "../../convex/lib/photoOrder";

/**
 * Personalize's unsaved changes, kept in this tab only (sessionStorage) for one person, so a menu click, Back or a
 * reload never loses them. Kept only while something the agent changed is not saved; cleared on Save, when the boxes
 * go back to what is saved, and on sign-out. `loaded` is the saved copy the changes were made on: once Personalize
 * has been saved elsewhere since (lib/personalizeSave samePersonalizeCopy), the draft is not trusted. Anything
 * unreadable is ignored, never trusted.
 */
export type PersonalizeDraft = {
  /** The boxes as typed: each value is checked against the box it belongs to before it is put back. */
  form: Record<string, string | boolean | null>;
  coloursChosen: boolean;
  teamName: string;
  people: { name: string; phone: string; email: string }[];
  /** As kept: made whole with today's groups when it is put back. */
  photoOrder: string[];
  /** The saved copy the changes were made on, as Save stores it (lib/personalizeSave storedPersonalize), as JSON. */
  loaded: string;
};

const PREFIX = "realplatform.personalizeDraft.v1:";
const keyFor = (userId: string) => `${PREFIX}${userId}`;
const TEXT_MAX = 5000;
const LOADED_MAX = 100_000;

const text = (value: unknown, max = TEXT_MAX): value is string => typeof value === "string" && value.length <= max;

function isForm(value: unknown): value is PersonalizeDraft["form"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 60 && entries.every(([key, field]) => key.length <= 40 && (field === null || typeof field === "boolean" || text(field)));
}
function isPerson(value: unknown): value is PersonalizeDraft["people"][number] {
  const person = value as PersonalizeDraft["people"][number];
  return Boolean(person) && text(person.name, TEAM_MAX.name) && text(person.phone, TEAM_MAX.phone) && text(person.email, TEAM_MAX.email);
}
/**
 * An order of photo groups. Not checked against today's groups here: one kept before a group was added (or after one
 * went) is made whole when it is put back (usualPhotoOrder), so the agent's order is not lost over it.
 */
function isPhotoOrder(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= PHOTO_GROUPS.length * 3 && value.every((group) => text(group, 40));
}

export function readPersonalizeDraft(userId: string): PersonalizeDraft | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as PersonalizeDraft;
    const valid =
      Boolean(draft) &&
      isForm(draft.form) &&
      typeof draft.coloursChosen === "boolean" &&
      text(draft.teamName, TEAM_MAX.teamName) &&
      Array.isArray(draft.people) &&
      draft.people.length <= MAX_TEAM_PEOPLE + 5 &&
      draft.people.every(isPerson) &&
      isPhotoOrder(draft.photoOrder) &&
      text(draft.loaded, LOADED_MAX);
    if (!valid) return null;
    const { form, coloursChosen, teamName, people, photoOrder, loaded } = draft;
    return { form, coloursChosen, teamName, people, photoOrder, loaded };
  } catch {
    return null;
  }
}

export function writePersonalizeDraft(userId: string, draft: PersonalizeDraft): void {
  try {
    window.sessionStorage.setItem(keyFor(userId), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the changes stay on the screen, just not past a reload.
  }
}

export function clearPersonalizeDraft(userId: string): void {
  try {
    window.sessionStorage.removeItem(keyFor(userId));
  } catch {
    // Nothing to do.
  }
}

/** On sign-out: every Personalize draft kept in this tab, for anyone. */
export function forgetPersonalizeDrafts(): void {
  try {
    const store = window.sessionStorage;
    const keys: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
  } catch {
    // Nothing to do.
  }
}
