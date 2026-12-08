import { CONTINGENCIES, FINANCING, type Contingency, type Financing, type OfferTerms } from "../../convex/lib/offers";

/**
 * An offer's unsaved terms, kept in this tab only (sessionStorage) for one person, one property and one offer ("new"
 * for an offer not saved yet), so a menu click, Back or a reload never loses them without a word. Cleared on a
 * successful save, when the agent closes without saving or takes the saved terms instead, and on sign-out.
 * Anything unreadable is ignored, never trusted.
 */

/** The offer's boxes as typed, before any of it is read as money or a date. */
export type OfferForm = {
  label: string;
  price: string;
  financing: "" | Financing;
  financingOther: string;
  downIsPercent: boolean;
  down: string;
  earnest: string;
  closingDate: string;
  contingencies: Record<Contingency, boolean>;
  noContingencies: boolean;
  otherContingencies: string;
  contingencyNotes: string;
  concessions: string;
  escalationUpTo: string;
  escalationBy: string;
  escalationNotes: string;
  notes: string;
};
export type SavedOffer = OfferTerms & { _id: string; updatedAt: number };
export type OfferDraft = { form: OfferForm; loaded: SavedOffer | null };

const PREFIX = "realplatform.offerDraft.v1:";
const propertyPrefix = (userId: string, propertyId: string) => `${PREFIX}${userId}:${propertyId}:`;
const TEXT_MAX = 1_100;
const TEXT_FIELDS = [
  "label",
  "price",
  "financingOther",
  "down",
  "earnest",
  "closingDate",
  "otherContingencies",
  "contingencyNotes",
  "concessions",
  "escalationUpTo",
  "escalationBy",
  "escalationNotes",
  "notes",
] as const;

const text = (value: unknown): value is string => typeof value === "string" && value.length <= TEXT_MAX;
const ticks = (value: unknown) =>
  Boolean(value) && CONTINGENCIES.every((name) => typeof (value as Record<string, unknown>)[name] === "boolean");

function isForm(value: unknown): value is OfferForm {
  const form = value as OfferForm;
  return (
    Boolean(form) &&
    TEXT_FIELDS.every((field) => text(form[field])) &&
    (form.financing === "" || FINANCING.includes(form.financing)) &&
    typeof form.downIsPercent === "boolean" &&
    ticks(form.contingencies) &&
    // Drafts kept before the "No contingencies" tick existed have none.
    (form.noContingencies === undefined || typeof form.noContingencies === "boolean")
  );
}

function isSaved(value: unknown): value is SavedOffer {
  const saved = value as SavedOffer;
  return (
    Boolean(saved) &&
    typeof saved._id === "string" &&
    typeof saved.updatedAt === "number" &&
    typeof saved.label === "string" &&
    typeof saved.priceCents === "number" &&
    ticks(saved.contingencies)
  );
}

export function readOfferDraft(userId: string, propertyId: string, offerId: string): OfferDraft | null {
  try {
    const raw = window.sessionStorage.getItem(propertyPrefix(userId, propertyId) + offerId);
    if (!raw) return null;
    const draft = JSON.parse(raw) as OfferDraft;
    if (!draft || !isForm(draft.form) || !(draft.loaded === null || isSaved(draft.loaded))) return null;
    return {
      form: { ...draft.form, contingencies: { ...draft.form.contingencies }, noContingencies: draft.form.noContingencies === true },
      loaded: draft.loaded,
    };
  } catch {
    return null;
  }
}

/** The offers on this property with unsaved terms in this tab ("new" included). */
export function offerDraftsFor(userId: string, propertyId: string): string[] {
  try {
    const store = window.sessionStorage;
    const prefix = propertyPrefix(userId, propertyId);
    const ids: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(prefix)) ids.push(key.slice(prefix.length));
    }
    return ids.sort();
  } catch {
    return [];
  }
}

/** Told when an offer draft appears or goes (not on every keystroke), so the page can say there are unsaved terms. */
const CHANGED = "realplatform:offer-drafts";
const announce = () => {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // No window: nothing is listening.
  }
};
export function subscribeOfferDrafts(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

/** When each offer draft on this property was last typed in (0 for one kept before this was recorded). */
export function offerDraftTimes(userId: string, propertyId: string): Record<string, number> {
  try {
    const prefix = propertyPrefix(userId, propertyId);
    const times: Record<string, number> = {};
    for (const id of offerDraftsFor(userId, propertyId)) {
      const at = (JSON.parse(window.sessionStorage.getItem(prefix + id) ?? "null") as { at?: unknown } | null)?.at;
      times[id] = typeof at === "number" ? at : 0;
    }
    return times;
  } catch {
    return {};
  }
}

export function writeOfferDraft(userId: string, propertyId: string, offerId: string, draft: OfferDraft): void {
  try {
    const key = propertyPrefix(userId, propertyId) + offerId;
    const fresh = window.sessionStorage.getItem(key) === null;
    window.sessionStorage.setItem(key, JSON.stringify({ ...draft, at: Date.now() }));
    if (fresh) announce();
  } catch {
    // Storage full or blocked: the terms stay on the screen, just not past a reload.
  }
}

export function clearOfferDraft(userId: string, propertyId: string, offerId: string): void {
  try {
    const key = propertyPrefix(userId, propertyId) + offerId;
    if (window.sessionStorage.getItem(key) === null) return;
    window.sessionStorage.removeItem(key);
    announce();
  } catch {
    // Nothing to do.
  }
}

/** On sign-out: every offer draft kept in this tab, for anyone. */
export function forgetOfferDrafts(): void {
  try {
    const store = window.sessionStorage;
    const keys: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
    if (keys.length) announce();
  } catch {
    // Nothing to do.
  }
}
