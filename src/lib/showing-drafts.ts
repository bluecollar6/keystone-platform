import type { Interest, ShowingTerms } from "../../convex/lib/showings";

/**
 * A showing's unsaved details, kept in this tab only (sessionStorage) for one person, one property and one showing
 * ("new" for one not logged yet), so a call coming in, a menu click, Back or a reload never loses them without a
 * word. Cleared on a successful save, when the agent closes without saving or takes the saved details instead, and on
 * sign-out. Anything unreadable is ignored, never trusted.
 */

/** The showing's boxes as typed. */
export type ShowingForm = {
  date: string;
  time: string;
  showingAgent: string;
  brokerage: string;
  interest: "" | Interest;
  priceCameUp: boolean;
  conditionCameUp: boolean;
  feedback: string;
  followUp: boolean;
};
export type SavedShowing = ShowingTerms & { _id: string; _creationTime?: number; offSellerUpdate?: boolean; updatedAt: number };
export type ShowingDraft = { form: ShowingForm; loaded: SavedShowing | null };

const PREFIX = "realplatform.showingDraft.v1:";
const propertyPrefix = (userId: string, propertyId: string) => `${PREFIX}${userId}:${propertyId}:`;
const TEXT_MAX = 1_100;

const text = (value: unknown): value is string => typeof value === "string" && value.length <= TEXT_MAX;
const flag = (value: unknown): value is boolean => typeof value === "boolean";

function isForm(value: unknown): value is ShowingForm {
  const form = value as ShowingForm;
  return (
    Boolean(form) &&
    (["date", "time", "showingAgent", "brokerage", "feedback"] as const).every((field) => text(form[field])) &&
    (form.interest === "" || form.interest === "interested" || form.interest === "notInterested") &&
    flag(form.priceCameUp) &&
    flag(form.conditionCameUp) &&
    flag(form.followUp)
  );
}

function isSaved(value: unknown): value is SavedShowing {
  const saved = value as SavedShowing;
  return (
    Boolean(saved) &&
    typeof saved._id === "string" &&
    typeof saved.updatedAt === "number" &&
    typeof saved.date === "string" &&
    typeof saved.time === "string" &&
    flag(saved.priceCameUp) &&
    flag(saved.conditionCameUp) &&
    flag(saved.followUp)
  );
}

/** Told when a showing draft appears or goes (not on every keystroke), so the page can say there are unsaved details. */
const CHANGED = "realplatform:showing-drafts";
const announce = () => {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // No window: nothing is listening.
  }
};
export function subscribeShowingDrafts(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

export function readShowingDraft(userId: string, propertyId: string, showingId: string): ShowingDraft | null {
  try {
    const raw = window.sessionStorage.getItem(propertyPrefix(userId, propertyId) + showingId);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ShowingDraft;
    if (!draft || !isForm(draft.form) || !(draft.loaded === null || isSaved(draft.loaded))) return null;
    return { form: { ...draft.form }, loaded: draft.loaded };
  } catch {
    return null;
  }
}

/** The showings on this property with unsaved details in this tab ("new" included), with when each was last typed. */
export function showingDraftTimes(userId: string, propertyId: string): Record<string, number> {
  try {
    const store = window.sessionStorage;
    const prefix = propertyPrefix(userId, propertyId);
    const times: Record<string, number> = {};
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (!key?.startsWith(prefix)) continue;
      const at = (JSON.parse(store.getItem(key) ?? "null") as { at?: unknown } | null)?.at;
      times[key.slice(prefix.length)] = typeof at === "number" ? at : 0;
    }
    return times;
  } catch {
    return {};
  }
}

export function writeShowingDraft(userId: string, propertyId: string, showingId: string, draft: ShowingDraft): void {
  try {
    const key = propertyPrefix(userId, propertyId) + showingId;
    const fresh = window.sessionStorage.getItem(key) === null;
    window.sessionStorage.setItem(key, JSON.stringify({ ...draft, at: Date.now() }));
    if (fresh) announce();
  } catch {
    // Storage full or blocked: the details stay on the screen, just not past a reload.
  }
}

export function clearShowingDraft(userId: string, propertyId: string, showingId: string): void {
  try {
    const key = propertyPrefix(userId, propertyId) + showingId;
    if (window.sessionStorage.getItem(key) === null) return;
    window.sessionStorage.removeItem(key);
    announce();
  } catch {
    // Nothing to do.
  }
}

/**
 * The seller update's dates on a property, kept for this tab like the drafts: which starting point was chosen (every
 * showing, or the last 7 days) and each date the agent picked, on its own (null while untouched, so it follows the
 * day). Which showings are left off is saved on the showings themselves, not here.
 */
export type SellerUpdateChoices = { preset: "all" | "last7"; from: string | null; to: string | null };
const CHOICES_PREFIX = "realplatform.sellerUpdate.v1:";
const choicesKey = (userId: string, propertyId: string) => `${CHOICES_PREFIX}${userId}:${propertyId}`;
const day = (value: unknown) => typeof value === "string" && value.length <= 10;

export function readSellerUpdateChoices(userId: string, propertyId: string): SellerUpdateChoices | null {
  try {
    const raw = window.sessionStorage.getItem(choicesKey(userId, propertyId));
    if (!raw) return null;
    const choices = JSON.parse(raw) as SellerUpdateChoices;
    if (!choices || !(choices.from === null || day(choices.from)) || !(choices.to === null || day(choices.to))) return null;
    return { preset: choices.preset === "last7" ? "last7" : "all", from: choices.from, to: choices.to };
  } catch {
    return null;
  }
}

export function writeSellerUpdateChoices(userId: string, propertyId: string, choices: SellerUpdateChoices): void {
  try {
    if (choices.preset === "all" && choices.from === null && choices.to === null) window.sessionStorage.removeItem(choicesKey(userId, propertyId));
    else window.sessionStorage.setItem(choicesKey(userId, propertyId), JSON.stringify(choices));
  } catch {
    // Storage full or blocked: the choices stay on the screen, just not past a reload.
  }
}

/** On sign-out: every showing draft and seller update choice kept in this tab, for anyone. */
export function forgetShowingDrafts(): void {
  try {
    const store = window.sessionStorage;
    const keys: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(PREFIX) || key?.startsWith(CHOICES_PREFIX)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
    if (keys.length) announce();
  } catch {
    // Nothing to do.
  }
}
