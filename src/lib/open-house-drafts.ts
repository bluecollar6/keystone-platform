import type { VisitorForm } from "../../convex/lib/openHouseVisits";

/**
 * The visitor being typed in from the paper sign-in sheet, not added yet, kept in this tab only (sessionStorage) for
 * one person and one property, so a call coming in, a menu click, Back or a reload never loses it without a word.
 * Cleared once the visitor is added, when the agent clears the boxes, and on sign-out. Anything unreadable is
 * ignored, never trusted.
 */

const PREFIX = "realplatform.openHouseDraft.v1:";
const keyFor = (userId: string, propertyId: string) => `${PREFIX}${userId}:${propertyId}`;
const TEXT_MAX = 300;

const text = (value: unknown): value is string => typeof value === "string" && value.length <= TEXT_MAX;

function isForm(value: unknown): value is VisitorForm {
  const form = value as VisitorForm;
  return Boolean(form) && text(form.name) && text(form.email) && text(form.phone) && text(form.date);
}

/** True when something worth keeping has been typed (a date on its own is not a visitor). */
export function hasVisitorTyped(form: VisitorForm): boolean {
  return Boolean(form.name.trim() || form.email.trim() || form.phone.trim());
}

/** Told when a draft appears or goes (not on every keystroke), so the page can say there is a visitor not added. */
const CHANGED = "realplatform:open-house-drafts";
const announce = () => {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // No window: nothing is listening.
  }
};
export function subscribeOpenHouseDrafts(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

export function readOpenHouseDraft(userId: string, propertyId: string): VisitorForm | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor(userId, propertyId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as { form?: unknown };
    return isForm(draft?.form) ? { name: draft.form.name, email: draft.form.email, phone: draft.form.phone, date: draft.form.date } : null;
  } catch {
    return null;
  }
}

/** When the draft on this property was last typed in, or null when there is none. */
export function openHouseDraftAt(userId: string, propertyId: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor(userId, propertyId));
    if (!raw) return null;
    const at = (JSON.parse(raw) as { at?: unknown } | null)?.at;
    return typeof at === "number" ? at : 0;
  } catch {
    return null;
  }
}

export function writeOpenHouseDraft(userId: string, propertyId: string, form: VisitorForm): void {
  try {
    const key = keyFor(userId, propertyId);
    const fresh = window.sessionStorage.getItem(key) === null;
    window.sessionStorage.setItem(key, JSON.stringify({ form, at: Date.now() }));
    if (fresh) announce();
  } catch {
    // Storage full or blocked: the visitor stays on the screen, just not past a reload.
  }
}

export function clearOpenHouseDraft(userId: string, propertyId: string): void {
  try {
    const key = keyFor(userId, propertyId);
    if (window.sessionStorage.getItem(key) === null) return;
    window.sessionStorage.removeItem(key);
    announce();
  } catch {
    // Nothing to do.
  }
}

/*
 * The date picked for the printed sheet, kept across windows (localStorage): it is picked before the open house,
 * and the agent comes back after it, often in a new window, to type the sign-ins in. This one value only: a date,
 * no personal data, per user and property, forgotten on sign-out. Not a draft: it never holds the page or opens the
 * tool.
 */
const SHEET_PREFIX = "realplatform.openHouseSheetDate.v1:";
const sheetKeyFor = (userId: string, propertyId: string) => `${SHEET_PREFIX}${userId}:${propertyId}`;

export function readSheetDate(userId: string, propertyId: string): string {
  try {
    const value = window.localStorage.getItem(sheetKeyFor(userId, propertyId));
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  } catch {
    return "";
  }
}

export function writeSheetDate(userId: string, propertyId: string, date: string): void {
  try {
    if (date) window.localStorage.setItem(sheetKeyFor(userId, propertyId), date);
    else window.localStorage.removeItem(sheetKeyFor(userId, propertyId));
  } catch {
    // Storage full or blocked: the date stays on the screen, just not past a reload.
  }
}

/** Removes every key with one of these beginnings from a store; how many it removed. */
function removeKeys(store: Storage, prefix: string): number {
  const keys: string[] = [];
  for (let index = 0; index < store.length; index++) {
    const key = store.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
  return keys.length;
}

/** On sign-out: every open house draft kept in this tab and every sheet date kept on this computer, for anyone. */
export function forgetOpenHouseDrafts(): void {
  let drafts = 0;
  try {
    drafts = removeKeys(window.sessionStorage, PREFIX);
  } catch {
    // Nothing to do.
  }
  try {
    removeKeys(window.localStorage, SHEET_PREFIX);
  } catch {
    // Nothing to do.
  }
  if (drafts) announce();
}
