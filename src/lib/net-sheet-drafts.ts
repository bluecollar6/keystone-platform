import { NET_SHEET_MAX_LINES, type NetSheetLine } from "../../convex/lib/netSheet";

/**
 * A net sheet's unsaved figures, kept in this tab only (sessionStorage) for one person and one property, so a menu
 * click, Back or a reload never loses them without a word. Cleared on a successful save, when the agent takes the
 * saved figures instead, and on sign-out. Anything unreadable is ignored, never trusted.
 */

/** One line as it is on the screen: what was typed, before it is read as money. */
export type NetSheetRow = { key: string; label: string; credit: boolean; percent: boolean; value: string; unknown?: boolean };
export type SavedNetSheet = { salePriceCents: number | null; lines: NetSheetLine[]; updatedAt: number };
/** The boxes as typed, and the saved copy they were started from (so a newer save elsewhere is noticed). */
export type NetSheetDraft = { priceText: string; rows: NetSheetRow[]; loaded: SavedNetSheet | null };

const PREFIX = "realplatform.netSheetDraft.v1:";
const keyFor = (userId: string, propertyId: string) => `${PREFIX}${userId}:${propertyId}`;
const TEXT_MAX = 100;

const text = (value: unknown, max = TEXT_MAX): value is string => typeof value === "string" && value.length <= max;
const count = (value: unknown) => value === undefined || (typeof value === "number" && Number.isFinite(value));
const flag = (value: unknown) => value === undefined || typeof value === "boolean";

function isRow(value: unknown): value is NetSheetRow {
  const row = value as NetSheetRow;
  return Boolean(row) && text(row.key, 40) && text(row.label) && typeof row.credit === "boolean" && typeof row.percent === "boolean" && text(row.value) && flag(row.unknown);
}

function isLine(value: unknown): value is NetSheetLine {
  const line = value as NetSheetLine;
  return Boolean(line) && text(line.key, 40) && text(line.label) && typeof line.credit === "boolean" && count(line.amountCents) && count(line.percentHundredths) && flag(line.showUnknown);
}

function isSaved(value: unknown): value is SavedNetSheet {
  const saved = value as SavedNetSheet;
  return (
    Boolean(saved) &&
    (saved.salePriceCents === null || count(saved.salePriceCents)) &&
    typeof saved.updatedAt === "number" &&
    Array.isArray(saved.lines) &&
    saved.lines.length <= NET_SHEET_MAX_LINES &&
    saved.lines.every(isLine)
  );
}

export function readNetSheetDraft(userId: string, propertyId: string): NetSheetDraft | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor(userId, propertyId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as NetSheetDraft;
    const valid =
      Boolean(draft) &&
      text(draft.priceText) &&
      Array.isArray(draft.rows) &&
      draft.rows.length <= NET_SHEET_MAX_LINES &&
      draft.rows.every(isRow) &&
      new Set(draft.rows.map((row) => row.key)).size === draft.rows.length &&
      (draft.loaded === null || isSaved(draft.loaded));
    return valid ? { priceText: draft.priceText, rows: draft.rows, loaded: draft.loaded } : null;
  } catch {
    return null;
  }
}

/** When the net sheet draft was last typed in (0 for one kept before this was recorded), or null with none. */
export function netSheetDraftAt(userId: string, propertyId: string): number | null {
  try {
    if (!readNetSheetDraft(userId, propertyId)) return null;
    const at = (JSON.parse(window.sessionStorage.getItem(keyFor(userId, propertyId)) ?? "null") as { at?: unknown } | null)?.at;
    return typeof at === "number" ? at : 0;
  } catch {
    return null;
  }
}

export function writeNetSheetDraft(userId: string, propertyId: string, draft: NetSheetDraft): void {
  try {
    window.sessionStorage.setItem(keyFor(userId, propertyId), JSON.stringify({ ...draft, at: Date.now() }));
  } catch {
    // Storage full or blocked: the figures stay on the screen, just not past a reload.
  }
}

export function clearNetSheetDraft(userId: string, propertyId: string): void {
  try {
    window.sessionStorage.removeItem(keyFor(userId, propertyId));
  } catch {
    // Nothing to do.
  }
}

/** On sign-out: every net sheet draft kept in this tab, for anyone. */
export function forgetNetSheetDrafts(): void {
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
