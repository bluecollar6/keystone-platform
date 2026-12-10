import {
  NET_SHEET_MAX_LINES,
  type ConcessionsFrom,
  type ConcessionsMemory,
  type NetSheetLine,
  type OfferFigures,
  type PriceFrom,
  type TakenFigures,
} from "../../convex/lib/netSheet";

/**
 * A net sheet's unsaved figures, kept in this tab only (sessionStorage) for one person and one property, so a menu
 * click, Back or a reload never loses them without a word. Cleared on a successful save, when the agent takes the
 * saved figures instead, and on sign-out. Anything unreadable is ignored, never trusted.
 */

/** One line as it is on the screen: what was typed, before it is read as money. */
export type NetSheetRow = { key: string; label: string; credit: boolean; percent: boolean; value: string; unknown?: boolean };
export type SavedNetSheet = {
  salePriceCents: number | null;
  lines: NetSheetLine[];
  priceFrom?: PriceFrom | null;
  /** null: typed or none; absent: saved before this was kept (nothing is claimed). */
  concessionsFrom?: ConcessionsFrom | null;
  updatedAt: number;
};
/**
 * What the agent just did about an offer and not saved yet: took its figures into the boxes, or chose to keep the
 * sheet's figures after the offer changed.
 */
export type OfferChoice = { offerId: string; label: string; take?: TakenFigures; keep?: TakenFigures };
/**
 * The boxes as typed, and the saved copy they were started from (so a newer save elsewhere is noticed).
 * concessions: what the screen knows of the Seller concessions line (lib/netSheet ConcessionsMemory), so a reload
 * never turns an offer's figure into a typed one; absent when it does not read right (then nothing is known).
 * priceSuperseded: another offer or the list price was used here, so the saved sheet's price source no longer counts.
 * emptied / check: what was just said about the line, still to be said.
 */
export type NetSheetDraft = {
  priceText: string;
  rows: NetSheetRow[];
  loaded: SavedNetSheet | null;
  choice?: OfferChoice | null;
  concessions?: ConcessionsMemory;
  priceSuperseded?: boolean;
  emptied?: { label: string; cents: number } | null;
  check?: { cents: number | null } | null;
};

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

const isFigures = (value: unknown): value is OfferFigures => {
  const figures = value as OfferFigures;
  return Boolean(figures) && typeof figures.priceCents === "number" && Number.isFinite(figures.priceCents) && count(figures.concessionsCents);
};

/** A choice about an offer, or null: one that does not read right is dropped (the boxes stay, as typed figures). */
function choiceOf(value: unknown): OfferChoice | null {
  const choice = value as OfferChoice | null | undefined;
  if (!choice || !text(choice.offerId, 64) || !text(choice.label)) return null;
  const take = choice.take !== undefined && isFigures(choice.take) && typeof choice.take.termsAt === "number";
  const keep = choice.keep !== undefined && isFigures(choice.keep) && typeof choice.keep.termsAt === "number";
  return take !== keep ? choice : null;
}

const cents = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isWas = (value: unknown): value is { label: string; cents: number } => {
  const was = value as { label: string; cents: number } | null;
  return was !== null && was !== undefined && text(was.label) && cents(was.cents);
};

function isSource(value: unknown): value is ConcessionsFrom {
  const source = value as ConcessionsFrom | null;
  return source !== null && source !== undefined && text(source.offerId, 64) && text(source.label) && cents(source.cents) && cents(source.termsAt);
}

/** What is known of the line; anything that does not read right is dropped, so nothing is known: never "typed". */
function memoryOf(value: unknown): ConcessionsMemory | undefined {
  const memory = value as ConcessionsMemory | null;
  if (!memory || typeof memory.known !== "boolean" || !text(memory.baseline, 40)) return undefined;
  if (memory.source !== null && !isSource(memory.source)) return undefined;
  const kept = memory.keptFrom;
  const keptFrom =
    kept && text(kept.offerId, 64) && text(kept.label) && cents(kept.cents) ? { keptFrom: { offerId: kept.offerId, label: kept.label, cents: kept.cents } } : {};
  return { source: memory.source, baseline: memory.baseline, known: memory.known, ...keptFrom };
}

const checkOf = (value: unknown) => {
  const check = value as { cents: number | null } | null;
  return check && (check.cents === null || cents(check.cents)) ? { cents: check.cents } : null;
};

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
    return valid
      ? {
          priceText: draft.priceText,
          rows: draft.rows,
          loaded: draft.loaded,
          choice: choiceOf(draft.choice),
          concessions: memoryOf(draft.concessions),
          priceSuperseded: draft.priceSuperseded === true,
          emptied: isWas(draft.emptied) ? draft.emptied : null,
          check: checkOf(draft.check),
        }
      : null;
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
