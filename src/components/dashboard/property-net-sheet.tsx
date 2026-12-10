"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import { FileText, Plus } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { OfferNetsBlock } from "./property-offer-nets";
import type { FlyerAgent } from "@/lib/flyer-content";
import {
  clearNetSheetDraft,
  readNetSheetDraft,
  writeNetSheetDraft,
  type NetSheetRow as Row,
  type OfferChoice,
  type SavedNetSheet as Saved,
} from "@/lib/net-sheet-drafts";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NET_SHEET_LABEL_MAX,
  NET_SHEET_MAX_LINES,
  NET_SHEET_NOT_ADVICE,
  NET_SHEET_STARTER_LABELS,
  centsForBox,
  formatCents,
  formatPercent,
  lineAmount,
  netSheetTotals,
  parseDollars,
  parsePercent,
  percentOf,
  sameNetSheet,
  shortfallText,
  CONCESSIONS_LABEL,
  NET_SHEET_FROM_OFFER,
  concessionsLineAt,
  priceFromStatus,
  concessionsMemoryOf,
  concessionsStatus,
  lineSignature,
  lineState,
  type ConcessionsFrom,
  type ConcessionsMemory,
  type NetSheetLine,
  type OfferFigures,
  type OfferSince,
  type OfferNow,
  type PriceFrom,
  type PriceFromStatus,
} from "../../../convex/lib/netSheet";

const sameOfferFigures = (a: OfferFigures, b: OfferFigures) =>
  a.priceCents === b.priceCents && (a.concessionsCents ?? null) === (b.concessionsCents ?? null);

/** An offer's two figures, without an empty concessions field (the server takes none, not undefined). */
function figuresOf(figures: OfferFigures): OfferFigures;
function figuresOf(figures: OfferFigures, termsAt: number): OfferFigures & { termsAt: number };
function figuresOf(figures: OfferFigures, termsAt?: number) {
  return {
    priceCents: figures.priceCents,
    ...(figures.concessionsCents !== undefined ? { concessionsCents: figures.concessionsCents } : {}),
    ...(termsAt !== undefined ? { termsAt } : {}),
  };
}

/** "December 8, 2026", on the viewer's own calendar. */
const dayOf = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });


export type NetSheetProperty = {
  _id: Id<"properties">;
  address: string;
  city?: string;
  state?: string;
  zip?: string;
  listPrice?: number;
};

let made = 0;
const newKey = () => `l${Date.now().toString(36)}${(made++).toString(36)}`;

const rowOf = (line: NetSheetLine): Row => ({
  key: line.key,
  label: line.label,
  credit: line.credit,
  unknown: line.showUnknown === true,
  percent: line.percentHundredths !== undefined,
  value:
    line.percentHundredths !== undefined
      ? formatPercent(line.percentHundredths)
      : line.amountCents !== undefined
        ? centsForBox(line.amountCents)
        : "",
});

/** Whether a kept draft says something about where the figures came from that the saved sheet does not. */
function draftSourcesDiffer(kept: NonNullable<ReturnType<typeof readNetSheetDraft>>, saved: Saved | null): boolean {
  if (kept.choice || kept.priceSuperseded === true) return true;
  if (!kept.concessions) return false;
  const was = concessionsMemoryOf(saved);
  const key = (memory: ConcessionsMemory) =>
    JSON.stringify([memory.source?.offerId, memory.source?.cents, memory.source?.termsAt, memory.known, memory.keptFrom?.offerId, memory.keptFrom?.cents]);
  return key(kept.concessions) !== key(was);
}

/**
 * What is known of the line in a draft kept before the line's memory was: the offer just taken, while the line
 * holds its figure; otherwise nothing (never "typed").
 */
function memoryOfOldDraft(priceText: string, rows: Row[], choice: OfferChoice | null): ConcessionsMemory {
  const lines = read(priceText, rows).lines;
  const take = choice?.take;
  const source =
    choice && take?.concessionsCents !== undefined ? { offerId: choice.offerId, label: choice.label, cents: take.concessionsCents, termsAt: take.termsAt } : null;
  const held = source && lineState({ source, baseline: "", known: true }, lines, null).kind === "from";
  return { source: held ? source : null, baseline: lineSignature(lines), known: Boolean(held) };
}

/** The rows with the Seller concessions line emptied (to an amount box with nothing in it). */
function emptyConcessions(rows: Row[]): Row[] {
  const at = concessionsLineAt(rows.map((row) => row.label));
  return at < 0 ? rows : rows.map((row, index) => (index === at ? { ...row, value: "", percent: false } : row));
}

/** The rows as they would be saved, with what is wrong with each box (by the box's id). */
function read(priceText: string, rows: Row[]) {
  const errors: Record<string, string> = {};
  let salePriceCents: number | null = null;
  if (priceText.trim()) {
    const price = parseDollars(priceText);
    if ("error" in price) errors[PRICE] = price.error;
    else if (price.cents === 0) errors[PRICE] = "Enter a sale price above $0.";
    else salePriceCents = price.cents;
  }
  const lines: NetSheetLine[] = rows.map((row) => {
    const line: NetSheetLine = { key: row.key, label: row.label.trim(), credit: row.credit };
    if (!line.label) errors[`${row.key}-label`] = "Give this line a description.";
    if (row.value.trim()) {
      if (row.percent) {
        const percent = parsePercent(row.value);
        if ("error" in percent) errors[`${row.key}-value`] = percent.error;
        else line.percentHundredths = percent.hundredths;
      } else {
        const typed = row.value.trim();
        const amount = parseDollars(row.value);
        // Say what to do, not only that it is wrong.
        if (/^\$?\s*-/.test(typed)) {
          errors[`${row.key}-value`] = row.credit
            ? "Leave off the minus sign: credits are added for you."
            : "Leave off the minus sign: costs are taken off for you.";
        } else if (typed.includes("%")) errors[`${row.key}-value`] = "For a percent, press % of price.";
        else if ("error" in amount) errors[`${row.key}-value`] = amount.error;
        else line.amountCents = amount.cents;
      }
    } else if (row.unknown) {
      line.showUnknown = true;
    }
    return line;
  });
  return { salePriceCents, lines, errors };
}

const PRICE = "net-sheet-price";
const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * Under a percent that is often a slip: from 0.01 to 0.10, what it works out to and the likely slip; 20 or more,
 * only what it works out to (no guess). The value is echoed as typed.
 */
function percentHint(typed: string, hundredths: number, priceCents: number | null): string | null {
  const shown = `${typed.trim().replace(/%$/, "").trim()}%`;
  if (hundredths > 0 && hundredths <= 10) {
    const worth = priceCents !== null ? `${shown} of the price is ${formatCents(percentOf(priceCents, hundredths))}.` : `${shown} is less than one percent.`;
    return `${worth} For ${NUMBER_WORDS[hundredths]} percent, type ${hundredths}.`;
  }
  if (hundredths >= 2_000 && priceCents !== null) return `${shown} of the price is ${formatCents(percentOf(priceCents, hundredths))}.`;
  return null;
}
const EMPTY = { salePriceCents: null, lines: [] };
/** Field by field, never as text: the backend may hand a line's fields back in another order. */
const same = (a: { salePriceCents: number | null; lines: NetSheetLine[] }, b: Saved | null) => sameNetSheet(a, b ?? EMPTY);

/**
 * The seller net sheet: the sale price, the costs and credits the agent types, and what the seller walks away
 * with. Nothing is looked up; the figures are the agent's own. Viewers can read and download it.
 */
export function NetSheetSection({
  property,
  sellerName,
  agent,
  canEdit,
}: {
  property: NetSheetProperty;
  sellerName?: string | null;
  agent?: FlyerAgent | null;
  canEdit: boolean;
}) {
  const saved = useAuthedQuery(api.netSheets.get, { propertyId: property._id }) as Saved | null | undefined;
  // Unsaved figures are kept for this person only, so the editor waits until it knows who is signed in.
  const { user } = useUser();
  return (
    <section id="net-sheet" aria-labelledby="net-sheet-heading" className="mt-10 scroll-mt-6">
      {/* Focusable so the link at the top of the stage can move the reader here. */}
      <h2 id="net-sheet-heading" tabIndex={-1} className="scroll-mt-24 text-2xl focus:outline-none">
        Seller net sheet
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">What the seller walks away with, from the figures you enter.</p>
      {saved === undefined || user === undefined ? (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          Loading the net sheet…
        </p>
      ) : (
        <NetSheetEditor
          property={property}
          sellerName={sellerName}
          agent={agent}
          canEdit={canEdit}
          saved={saved}
          userId={user?.id ?? null}
        />
      )}
    </section>
  );
}

function NetSheetEditor({
  property,
  sellerName,
  agent,
  canEdit,
  saved,
  userId,
}: {
  property: NetSheetProperty;
  sellerName?: string | null;
  agent?: FlyerAgent | null;
  canEdit: boolean;
  saved: Saved | null;
  userId: string | null;
}) {
  const save = useMutation(api.netSheets.save);
  // The offers, for "Use an offer's figures" and to say where the sheet's offer stands now.
  const offerList = useAuthedQuery(api.propertyOffers.list, { propertyId: property._id }) as OfferNow[] | undefined;
  // What the agent did about an offer and has not saved: took its figures, or kept the sheet's after it changed.
  const [choice, setChoice] = useState<OfferChoice | null>(null);
  // What is known of the Seller concessions line (lib/netSheet lineState): the offer it was last filled from, and
  // the line as it was then. Kept apart from the choice and the price: typing the price changes neither.
  const [memory, setMemory] = useState<ConcessionsMemory>(() => concessionsMemoryOf(saved));
  // The saved sheet's price source no longer counts: another offer was taken here, or the list price used. (A price
  // typed by hand is the remembered source's while it equals that source's price, so a slip and back changes nothing;
  // a different offer's price typed in never brings that offer back.)
  const [priceSuperseded, setPriceSuperseded] = useState(false);
  // An offer's figure this screen just emptied from the line, and a figure of unknown source left in it: said while
  // the line still shows it (emptied, or unchanged).
  const [emptied, setEmptied] = useState<{ label: string; cents: number } | null>(null);
  const [check, setCheck] = useState<{ cents: number | null } | null>(null);
  const [picked, setPicked] = useState("");
  const priceOf = (copy: Saved | null) => (copy?.salePriceCents ? centsForBox(copy.salePriceCents) : "");
  const draftKey = canEdit && userId ? userId : null;
  const [priceText, setPriceText] = useState(priceOf(saved));
  const [rows, setRows] = useState<Row[]>(() => (saved?.lines ?? []).map(rowOf));
  // The saved copy the boxes were filled from, and the newest saved copy this screen has been told about. A kept
  // draft brings its own: when the sheet was saved again since, the note below says so.
  const [loaded, setLoaded] = useState<Saved | null>(saved);
  const [seen, setSeen] = useState<number | null>(saved?.updatedAt ?? null);
  // The figures sent by this screen's own save, until that saved copy comes back.
  const [sent, setSent] = useState<{ salePriceCents: number | null; lines: NetSheetLine[] } | null>(null);
  // Unsaved figures left in this tab (a menu click, Back, a reload) come back, unless they match what is saved. Read
  // the first time this person may edit here (edit rights can arrive after the sheet); never cleared unread.
  const [draftRead, setDraftRead] = useState<string | null>(null);
  if (draftKey && draftRead !== draftKey) {
    setDraftRead(draftKey);
    const kept = readNetSheetDraft(draftKey, property._id);
    // Kept when its figures differ, or when only where they came from does (S14: a price set to the list price and
    // typed back to the offer's is still not the offer's).
    if (kept && (!same(read(kept.priceText, kept.rows), saved) || draftSourcesDiffer(kept, saved))) {
      setPriceText(kept.priceText);
      setRows(kept.rows);
      setLoaded(kept.loaded);
      setChoice(kept.choice ?? null);
      // Unreadable: nothing is known of the line, never "typed".
      setMemory(kept.concessions ?? memoryOfOldDraft(kept.priceText, kept.rows, kept.choice ?? null));
      setPriceSuperseded(kept.priceSuperseded === true);
      setEmptied(kept.emptied ?? null);
      setCheck(kept.check ?? null);
    }
  }
  const [checked, setChecked] = useState(false);
  // Boxes left at least once: what is wrong with them shows from then on, as they are typed in.
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const savedToast = useRef<string | number | null>(null);

  const sheet = read(priceText, rows);
  const fill = (copy: Saved | null) => {
    setPriceText(priceOf(copy));
    setRows((copy?.lines ?? []).map(rowOf));
    setLoaded(copy);
    setChoice(null);
    setMemory(concessionsMemoryOf(copy));
    setPriceSuperseded(false);
    setEmptied(null);
    setCheck(null);
    setChecked(false);
    setTouched(new Set());
    setPicked("");
  };
  // Saved again (here, in another tab or by a teammate). With no edits since the boxes were filled, show the new
  // copy; with edits, keep them and say so below. Adjusted while rendering, as React advises, not in an effect.
  const savedAt = saved?.updatedAt ?? null;
  if (savedAt !== seen) {
    setSeen(savedAt);
    // This screen's own save coming back, even with more typed since: the boxes stay, and no note.
    if (same(sheet, saved) || (sent && saved && sameNetSheet(sent, saved))) {
      setLoaded(saved);
      // What the line is, from the saved copy itself, so the screen and the server always agree (M4); a figure kept
      // by the agent comes back marked kept (S13).
      setMemory(concessionsMemoryOf(saved));
    } else if (same(sheet, loaded)) fill(saved);
    if (sent) setSent(null);
  }
  const savedElsewhere = (loaded?.updatedAt ?? null) !== savedAt;
  const shownErrors = Object.fromEntries(Object.entries(sheet.errors).filter(([id]) => checked || touched.has(id)));
  const touch = (id: string) => setTouched((current) => (current.has(id) ? current : new Set([...current, id])));
  const totals = netSheetTotals(sheet.salePriceCents, sheet.lines);
  // What the saved sheet says of its line, and of where its price came from.
  const savedMemory = concessionsMemoryOf(saved);
  const savedFrom = saved?.priceFrom ?? null;
  // A choice about an offer is a change too, and so is a price typed over the saved offer's, keeping a figure whose
  // offer changed, or confirming a figure whose source was not known: each is recorded only when saved.
  const savedLine = saved ? lineState(savedMemory, saved.lines, saved.salePriceCents).kind : "none";
  // A figure kept by the agent (S13), on the screen and in the saved copy, while each line still holds it.
  const lineThen = lineState(memory, sheet.lines, sheet.salePriceCents);
  const keptNow = lineThen.kind === "typed" ? lineThen.keptFrom : undefined;
  const savedThen = saved ? lineState(savedMemory, saved.lines, saved.salePriceCents) : null;
  const savedKept = savedThen?.kind === "typed" ? savedThen.keptFrom : undefined;
  const sourceMoved =
    (memory.source?.offerId ?? null) !== (savedMemory.source?.offerId ?? null) ||
    (memory.source?.termsAt ?? null) !== (savedMemory.source?.termsAt ?? null) ||
    (keptNow?.offerId ?? null) !== (savedKept?.offerId ?? null);
  const changed =
    !same(sheet, saved) ||
    choice !== null ||
    sourceMoved ||
    (savedLine === "unknown" && memory.known) ||
    (priceSuperseded && savedFrom !== null && sheet.salePriceCents === savedFrom.priceCents);
  // What is unsaved, when no figure changed: a choice about where the figures came from, not "these figures".
  const unsavedWords = !same(sheet, saved)
    ? NET_SHEET_FROM_OFFER.unsavedFigures
    : choice?.keep || (keptNow && keptNow.offerId !== savedKept?.offerId)
      ? NET_SHEET_FROM_OFFER.unsavedKeep
      : savedLine === "unknown" && memory.known && !choice && !sourceMoved
        ? NET_SHEET_FROM_OFFER.unsavedCheck
        : NET_SHEET_FROM_OFFER.unsavedSource;
  const unreadable = rows.filter((row) => sheet.errors[`${row.key}-value`]).length;
  const needsPrice =
    sheet.salePriceCents === null ? sheet.lines.filter((line) => line.percentHundredths !== undefined).length : 0;
  // What Download leaves off: said only while nothing is unsaved, when the boxes are what it prints.
  const blankLines = totals.lines.filter(({ cents }) => cents === null);
  const printsUnknown = blankLines.filter(({ line }) => line.showUnknown).length;

  // Keep the unsaved figures in this tab; forget them once they match what is saved.
  useEffect(() => {
    if (!draftKey || draftRead !== draftKey) return;
    if (changed) writeNetSheetDraft(draftKey, property._id, { priceText, rows, loaded, choice, concessions: memory, priceSuperseded, emptied, check });
    else clearNetSheetDraft(draftKey, property._id);
  }, [draftKey, draftRead, property._id, changed, priceText, rows, loaded, choice, memory, priceSuperseded, emptied, check]);
  // Closing or reloading the tab with figures not saved: the browser asks first.
  useEffect(() => {
    if (!canEdit || !changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [canEdit, changed]);
  const listPriceCents = property.listPrice && property.listPrice > 0 ? Math.round(property.listPrice * 100) : null;
  const address = [property.address, property.city, [property.state, property.zip].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");

  const change = (key: string, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const add = (labels: readonly string[]) =>
    setRows((current) =>
      [...current, ...labels.map((label) => ({ key: newKey(), label, credit: false, percent: false, value: "" }))].slice(
        0,
        NET_SHEET_MAX_LINES,
      ),
    );

  // Nothing in the costs yet but, at most, the Seller concessions line an offer filled in and lines never typed in.
  const onlyConcessions = rows.every(
    (row) => concessionsLineAt([row.label]) === 0 || (!row.label.trim() && !row.value.trim()),
  );
  /** The usual lines, the Seller concessions line already here (with its figure) in its usual place among them. */
  const addUsualLines = () =>
    setRows((current) => {
      const at = concessionsLineAt(current.map((row) => row.label));
      const usual = NET_SHEET_STARTER_LABELS.map((label): Row =>
        label === CONCESSIONS_LABEL && at >= 0 ? current[at] : { key: newKey(), label, credit: false, percent: false, value: "" },
      );
      return [...usual, ...current.filter((_, index) => index !== at)].slice(0, NET_SHEET_MAX_LINES);
    });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setChecked(true);
    const bad = [PRICE, ...rows.flatMap((row) => [`${row.key}-label`, `${row.key}-value`])].find((id) => sheet.errors[id]);
    if (bad) {
      if (savedToast.current !== null) toast.dismiss(savedToast.current);
      toast.error("Some boxes need fixing. Each one says what is wrong under it.");
      const box = document.getElementById(bad);
      box?.focus({ preventScroll: true });
      box?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    setSaving(true);
    try {
      // The newest copy this screen has shown: the server refuses the save if someone saved after it.
      setSent({ salePriceCents: sheet.salePriceCents, lines: sheet.lines });
      await save({
        propertyId: property._id,
        salePriceCents: sheet.salePriceCents,
        lines: sheet.lines,
        basedOn: savedAt,
        // The offer the price was taken from (when, so the server can tell it has not changed since), or kept, or the
        // saved one again; a price typed here is nobody's. The server records the offer's own figures, never these.
        // Only while the box holds that offer's price: a price typed by hand is nobody's, so a stale take of it never
        // refuses the save (S11).
        priceFrom:
          choice?.take && sheet.salePriceCents === choice.take.priceCents
            ? { offerId: choice.offerId as Id<"propertyOffers">, take: { termsAt: choice.take.termsAt } }
            : choice?.keep && savedFrom && sheet.salePriceCents === savedFrom.priceCents
              ? { offerId: choice.offerId as Id<"propertyOffers">, keep: { termsAt: choice.keep.termsAt } }
              : !choice && !priceSuperseded && savedFrom && sheet.salePriceCents === savedFrom.priceCents
                ? { offerId: savedFrom.offerId as Id<"propertyOffers"> }
                : null,
        concessionsFrom: sendConcessions,
      });
      // The line's state comes back with the saved copy (above), never set here (M4).
      setPriceSuperseded(false);
      setEmptied(null);
      setCheck(null);
      setChoice(null);
      // The kept draft goes by itself once nothing on the screen differs from what is saved.
      setChecked(false);
      setTouched(new Set());
      savedToast.current = toast.success("Net sheet saved.");
    } catch (error) {
      setSent(null);
      if (savedToast.current !== null) toast.dismiss(savedToast.current);
      const message = error instanceof Error ? error.message.match(/Uncaught Error: ([^\n]+)/)?.[1] : undefined;
      toast.error(message?.trim() || "The net sheet could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  /** The rows' Seller concessions line, as a short text (lib/netSheet lineSignature). */
  const signatureOf = (next: Row[]) => lineSignature(read(priceText, next).lines);
  /**
   * An offer's price, and its concessions when it has them, into the boxes. An offer with none empties the line only
   * when it holds an earlier offer's figure; a figure the agent typed, or one whose source is not known, stays and
   * is said to be so. Nothing is saved until Save.
   */
  function takeOffer(offer: OfferNow) {
    const at = concessionsLineAt(rows.map((row) => row.label));
    let next = rows;
    let source: ConcessionsFrom | null = null;
    let was: { label: string; cents: number } | null = null;
    if (offer.concessionsCents !== undefined) {
      const value = centsForBox(offer.concessionsCents);
      if (at >= 0) next = rows.map((row, index) => (index === at ? { ...row, value, percent: false, credit: false, unknown: false } : row));
      else if (rows.length < NET_SHEET_MAX_LINES) next = [...rows, { key: newKey(), label: CONCESSIONS_LABEL, credit: false, percent: false, value }];
      if (next !== rows) source = { offerId: offer._id, label: offer.label, cents: offer.concessionsCents, termsAt: offer.updatedAt };
    } else if (lineNow.kind === "from") {
      next = emptyConcessions(rows);
      was = { label: labelNow(lineNow.source.offerId, lineNow.source.label), cents: lineNow.source.cents };
    }
    setPriceText(centsForBox(offer.priceCents));
    setPriceSuperseded(true);
    setRows(next);
    // A figure whose source is not known stays not known; anything else is known from here on. A figure the agent
    // kept from an offer stays kept while this take leaves the line alone (S13).
    const keptFrom = next === rows && lineNow.kind === "typed" ? lineNow.keptFrom : undefined;
    setMemory({ source, baseline: signatureOf(next), known: source !== null || lineNow.kind !== "unknown", ...(keptFrom ? { keptFrom } : {}) });
    setChoice({ offerId: offer._id, label: offer.label, take: figuresOf(offer, offer.updatedAt) });
    setEmptied(was);
    setCheck(null);
    // The sheet is from this offer now, so the picker follows the sheet.
    setPicked("");
  }
  /** A price typed by hand: the offer's while it equals the remembered offer's price (a slip and back), else nobody's. */
  const typePrice = (text: string) => setPriceText(text);
  /**
   * The list price is no offer's: an offer's concessions still in the line are emptied, and that is said; a figure
   * whose source is not known stays, and is said to need checking.
   */
  const takeListPrice = (cents: number) => {
    setPriceText(centsForBox(cents));
    setChoice(null);
    setPriceSuperseded(true);
    setEmptied(null);
    setCheck(null);
    setPicked("");
    if (lineNow.kind === "from") {
      const next = emptyConcessions(rows);
      setRows(next);
      setMemory({ source: null, baseline: signatureOf(next), known: true });
      setEmptied({ label: labelNow(lineNow.source.offerId, lineNow.source.label), cents: lineNow.source.cents });
    } else if (lineNow.kind === "unknown") setCheck({ cents: lineNow.cents });
  };
  /** The figure from an offer whose concessions changed: its new figure (or none), or this sheet's kept as typed. */
  function takeNewConcessions(offer: OfferNow) {
    const at = concessionsLineAt(rows.map((row) => row.label));
    if (at < 0) return;
    const value = offer.concessionsCents !== undefined ? centsForBox(offer.concessionsCents) : "";
    const next = rows.map((row, index) => (index === at ? { ...row, value, percent: false, credit: false, unknown: false } : row));
    setRows(next);
    setMemory({
      source: offer.concessionsCents !== undefined ? { offerId: offer._id, label: offer.label, cents: offer.concessionsCents, termsAt: offer.updatedAt } : null,
      baseline: signatureOf(next),
      known: true,
    });
  }
  /**
   * This sheet's figure kept after its offer changed it: the agent's from now on. Said as "kept by you from X" only
   * when the saved sheet already records that offer's figure, which is all the server can verify (it keeps no
   * history of an offer's figures); a figure taken and kept in one sitting is said as typed from that moment, so the
   * words never change at Save (S15).
   */
  const keepConcessions = (source: ConcessionsFrom) => {
    const saved = savedMemory.source;
    const provable = saved !== null && saved.offerId === source.offerId && saved.cents === source.cents;
    setMemory({
      source: null,
      baseline: lineSignature(sheet.lines),
      known: true,
      ...(provable ? { keptFrom: { offerId: source.offerId, label: labelNow(source.offerId, source.label), cents: source.cents } } : {}),
    });
  };
  /** A figure whose source is not known, confirmed by the agent without retyping it (S10). */
  const confirmFigure = () => setMemory({ ...memory, known: true });

  // The Seller concessions line's state now, decided again on every render from what it holds.
  const lineNow = lineState(memory, sheet.lines, sheet.salePriceCents);
  const heldSource = lineNow.kind === "from" ? lineNow.source : null;
  // Any change the agent makes to a line whose source was not known makes it theirs for good: they looked at it (S10).
  if (!memory.known && lineSignature(sheet.lines) !== memory.baseline) setMemory({ ...memory, known: true });
  const concessionsAt = concessionsLineAt(rows.map((row) => row.label));
  // For names and for the picker only. Where an offer stands is asked of the two below, never of this list: while the
  // offers are still being read it is empty, and an offer not in it would be said to be removed (M5).
  const offersNow = offerList ?? [];
  const priceOfferStatus = (source: PriceFrom) => (offerList === undefined ? null : priceFromStatus(source, offerList));
  const concessionsOfferStatus = (source: ConcessionsFrom) => (offerList === undefined ? null : concessionsStatus(source, offerList));
  /** An offer's name now, while it exists (it may have been renamed); the name it had, once it is gone. */
  const labelNow = (offerId: string, label: string) => offersNow.find((offer) => offer._id === offerId)?.label ?? label;
  const sourceStatus = heldSource ? concessionsOfferStatus(heldSource) : null;
  const sourceGone = sourceStatus && (sourceStatus.kind === "removed" || sourceStatus.kind === "withdrawn") ? sourceStatus.kind : null;
  /** What Save sends about the line: kept, taken here, not known, or the agent's (null). */
  const sendConcessions: { offerId: Id<"propertyOffers">; take?: { termsAt: number }; keep?: true } | null | "unknown" = (() => {
    if (lineNow.kind === "unknown") return "unknown";
    // Kept by the agent from an offer that changed: recorded as kept (the server checks the saved record names it).
    if (lineNow.kind === "typed" && lineNow.keptFrom) return { offerId: lineNow.keptFrom.offerId as Id<"propertyOffers">, keep: true };
    if (lineNow.kind !== "from") return null;
    const { source } = lineNow;
    const offerId = source.offerId as Id<"propertyOffers">;
    const kept = savedMemory.source;
    if (kept && kept.offerId === source.offerId && kept.cents === source.cents && kept.termsAt === source.termsAt) return { offerId };
    // Taken here from an offer since removed: never a reason to refuse the save, and never called typed.
    if (sourceStatus?.kind === "removed") return "unknown";
    return { offerId, take: { termsAt: source.termsAt } };
  })();

  // Where the sheet's price came from, and where that offer stands now (only while the price is still the one taken).
  const standing = offersNow.filter((offer) => offer.withdrawnAt === undefined);
  // Where the price came from: the figures just taken, the saved ones kept as just chosen, or the saved ones (not once
  // another offer or the list price was used here). Said only while the box holds that price.
  const from: PriceFrom | null = choice?.take
    ? { offerId: choice.offerId, label: choice.label, ...choice.take }
    : choice?.keep && savedFrom
      ? { ...savedFrom, kept: { ...choice.keep, at: 0 } }
      : priceSuperseded
        ? null
        : savedFrom;
  const fromStatus = from ? priceOfferStatus(from) : null;
  const shownFrom = from && fromStatus && sheet.salePriceCents === from.priceCents ? { from, status: fromStatus } : null;
  // The picker shows the offer the sheet is from, or nothing; another one only while the agent is choosing it.
  const inUse = standing.find((offer) => offer._id === shownFrom?.from.offerId);
  const pickedOffer = standing.find((offer) => offer._id === picked) ?? inUse;
  const notUsedYet = pickedOffer !== undefined && pickedOffer !== inUse;
  // The sheet's own offer, which says something else now: the option shows its new price, the sheet the earlier one.
  const keepsEarlier = pickedOffer !== undefined && pickedOffer === inUse && shownFrom?.status.kind === "kept";
  // The list price, and no offer's (while the offers are being read, an offer's price is not called the asking price).
  const atAsking =
    sheet.salePriceCents !== null &&
    sheet.salePriceCents === listPriceCents &&
    !shownFrom &&
    !(offerList === undefined && from?.priceCents === sheet.salePriceCents);
  // The Seller concessions line is empty because the offer the price is from lists none: nothing was forgotten.
  const noneListed =
    lineNow.kind === "empty" &&
    rows[concessionsAt]?.unknown !== true &&
    shownFrom !== null &&
    shownFrom.from.concessionsCents === undefined &&
    (shownFrom.status.kind === "same" || shownFrom.status.kind === "kept" || shownFrom.status.kind === "withdrawn") &&
    shownFrom.status.offer.concessionsCents === undefined;
  const empty = totals.blank - unreadable - needsPrice - (noneListed ? 1 : 0);
  const leftOff = blankLines.length - printsUnknown - (noneListed ? 1 : 0);
  // The line's offer changed its concessions; the price's own "changed" covers it when both are that offer's.
  // An unsaved take or keep, or a concessions figure taken here, whose offer was edited elsewhere without changing
  // these figures: still exactly the offer's, so it follows the offer's time (a change to the figures asks instead,
  // as for a saved sheet). Adjusted while rendering, as React advises.
  // S12: a keep not saved yet, whose offer now says what the sheet says again: nothing is left to keep or choose.
  if (choice?.keep && savedFrom && priceOfferStatus(savedFrom)?.kind === "same") setChoice(null);
  else if (choice && offerList !== undefined) {
    const offer = offersNow.find((each) => each._id === choice.offerId);
    const figures = choice.take ?? choice.keep;
    if (offer && figures && offer.updatedAt !== figures.termsAt && sameOfferFigures(offer, figures)) {
      const moved = { ...figures, termsAt: offer.updatedAt };
      setChoice(choice.take ? { ...choice, take: moved } : { ...choice, keep: moved });
    }
  }
  // The same for a concessions figure kept here and not saved: its offer lists that figure again, so it is the
  // offer's again, as saved.
  const savedSourceNow = savedMemory.source;
  if (
    lineNow.kind === "typed" &&
    lineNow.keptFrom &&
    !savedKept &&
    savedSourceNow &&
    savedSourceNow.offerId === lineNow.keptFrom.offerId &&
    savedSourceNow.cents === lineNow.cents &&
    concessionsOfferStatus(savedSourceNow)?.kind === "same"
  ) {
    setMemory({ source: savedSourceNow, baseline: memory.baseline, known: true });
  }
  // Withdrawn without changing it: followed too (said as withdrawn, as for a saved sheet), never a refused Save.
  const followed =
    sourceStatus?.kind === "same" || (sourceStatus?.kind === "withdrawn" && sourceStatus.offer.concessionsCents === heldSource?.cents) ? sourceStatus.offer : null;
  if (heldSource && followed && followed.updatedAt !== heldSource.termsAt) {
    const savedOne = savedMemory.source;
    const isSaved = savedOne && savedOne.offerId === heldSource.offerId && savedOne.termsAt === heldSource.termsAt;
    if (!isSaved) setMemory({ ...memory, source: { ...heldSource, termsAt: followed.updatedAt } });
  }
  const concessionsChanged =
    sourceStatus?.kind === "changed" && !(shownFrom && shownFrom.from.offerId === heldSource?.offerId) ? sourceStatus.offer : null;
  // The PDF is the saved sheet: while its offer changed and nobody chose, it is not printed at the old figures.
  const savedStatus = savedFrom ? priceOfferStatus(savedFrom) : null;
  const offerLock = savedStatus?.kind === "changed" && saved?.salePriceCents === savedFrom?.priceCents;

  /** Where the price came from and where that offer stands now, in words; the choice when it changed. */
  function fromLines(source: PriceFrom, status: PriceFromStatus) {
    // A gone offer's concessions, while the line holds exactly them and they are that offer's: said with the price.
    const stillHeld = heldSource && heldSource.offerId === source.offerId ? heldSource.cents : undefined;
    const viewer = !canEdit;
    if (status.kind === "removed") {
      return (
        <p className="mt-3">
          {choice?.take
            ? NET_SHEET_FROM_OFFER.removedBeforeSave(source.label, stillHeld)
            : NET_SHEET_FROM_OFFER.removed(source.label, stillHeld, viewer)}
        </p>
      );
    }
    const label = status.offer.label;
    if (status.kind === "withdrawn") return <p className="mt-3">{NET_SHEET_FROM_OFFER.withdrawn(label, source.priceCents, stillHeld, viewer)}</p>;
    if (status.kind === "kept") return <p className="mt-3">{NET_SHEET_FROM_OFFER.kept(label, source, dayOf(source.termsAt), status.offer)}</p>;
    const { offer } = status;
    if (status.kind === "changed") {
      return (
        <div className="mt-3 rounded-lg bg-warning-container px-4 py-3 text-warning">
          <p>{NET_SHEET_FROM_OFFER.changed(offer.label, offer.priceCents, offer.concessionsCents)}</p>
          {canEdit ? (
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => takeOffer(offer)}>
                {NET_SHEET_FROM_OFFER.takeNew(offer.label)}
              </Button>
              {/* Keeping is about a saved sheet's figures: figures just taken are simply taken again. */}
              {choice?.take ? null : (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => setChoice({ offerId: source.offerId, label: source.label, keep: figuresOf(offer, offer.updatedAt) })}
                >
                  {NET_SHEET_FROM_OFFER.keep}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      );
    }
    return (
      <div className="mt-3 space-y-1">
        <p>
          {NET_SHEET_FROM_OFFER.took({ offerId: source.offerId, label }, source, dayOf(source.termsAt), lineNow, rows.length >= NET_SHEET_MAX_LINES, {
            emptied: choice?.take && lineNow.kind === "empty" ? emptied : null,
            viewer,
          })}
        </p>
        {offer.escalationUpToCents !== undefined ? <p>{NET_SHEET_FROM_OFFER.escalation(offer.escalationUpToCents)}</p> : null}
      </div>
    );
  }

  // S9 / S11: figures taken (or kept) here and not saved, whose offer changed them since: the choice above is shown,
  // as for a saved sheet, and Save waits for it rather than being refused. Only what Save would send counts.
  const mustChoose = (() => {
    if (offerList === undefined) return null;
    const figures = choice ? (choice.take ?? choice.keep) : undefined;
    const offer = choice && figures ? offersNow.find((each) => each._id === choice.offerId) : undefined;
    const priceSent = choice?.take ? sheet.salePriceCents === choice.take.priceCents : Boolean(savedFrom && sheet.salePriceCents === savedFrom.priceCents);
    if (offer && figures && priceSent && offer.updatedAt !== figures.termsAt) return { offer, what: "figures" as const };
    const take = sendConcessions && sendConcessions !== "unknown" ? sendConcessions.take : undefined;
    if (take && sourceStatus && sourceStatus.kind !== "removed" && sourceStatus.offer.updatedAt !== take.termsAt) {
      return { offer: sourceStatus.offer, what: "concessions" as const };
    }
    return null;
  })();

  // A greyed Save while a gone offer's line asks the agent to act: it says why, under it.
  const goneLineShows =
    shownFrom?.status.kind === "withdrawn" || shownFrom?.status.kind === "removed" || Boolean(heldSource && sourceGone);
  const saveWhy = canEdit && !saving && !changed && goneLineShows;

  // The PDF is the saved sheet: while the offer its concessions came from changed them and nobody chose, it waits.
  const savedSource = savedMemory.source;
  const savedSourceStatus = savedSource ? concessionsOfferStatus(savedSource) : null;
  const savedPriceIsOffers = Boolean(savedFrom && saved?.salePriceCents === savedFrom.priceCents);
  const concessionsLock =
    savedSourceStatus?.kind === "changed" && !(savedPriceIsOffers && savedFrom?.offerId === savedSource?.offerId) ? savedSource : null;
  // Until the offers are read, whether a saved sheet's offer changed is not known: the PDF waits.
  // A figure the agent kept names its offer too (M5).
  const savedRecord = savedKept && saved?.concessionsFrom?.kept ? saved.concessionsFrom : null;
  const checking = offerList === undefined && Boolean(savedFrom || savedSource || savedRecord);
  // "Kept" is a sheet whose figures the agent kept after the offer changed: to the seller, the offer has changed.
  const since = (status: { kind: string } | null): OfferSince | undefined =>
    status?.kind === "withdrawn" || status?.kind === "removed" ? status.kind : status?.kind === "kept" || status?.kind === "changed" ? "changed" : undefined;

  /**
   * The PDF's lines naming the offers, true in every state: the price's offer while the saved price is its own (with
   * the concessions when the line's figure is that offer's too), and the offer the concessions came from when it is
   * another. Names as they are now; dates as taken. Never the escalation.
   */
  function pdfFromOffer(): string[] {
    const said: string[] = [];
    let priceOffer: string | null = null;
    if (savedFrom && savedStatus && savedPriceIsOffers && savedStatus.kind !== "changed") {
      priceOffer = savedFrom.offerId;
      const both = savedSource?.offerId === savedFrom.offerId;
      said.push(NET_SHEET_FROM_OFFER.pdfPrice(labelNow(savedFrom.offerId, savedFrom.label), dayOf(savedFrom.termsAt), both, since(savedStatus)));
    } else if (saved?.salePriceCents && saved.salePriceCents === listPriceCents) {
      said.push(NET_SHEET_FROM_OFFER.askingPrice(saved.salePriceCents));
    }
    if (savedSource && savedSource.offerId !== priceOffer) {
      said.push(NET_SHEET_FROM_OFFER.pdfConcessions(labelNow(savedSource.offerId, savedSource.label), dayOf(savedSource.termsAt), since(savedSourceStatus)));
    }
    // A figure the agent kept after its offer changed: the seller is told where it came from, and that it changed.
    if (savedRecord) {
      said.push(
        NET_SHEET_FROM_OFFER.pdfConcessions(
          labelNow(savedRecord.offerId, savedRecord.label),
          dayOf(savedRecord.termsAt),
          since(concessionsOfferStatus(savedRecord)),
        ),
      );
    }
    return said;
  }

  /** What the PDF is for, right under its title and in its file name: an offer, the asking price, or a price. */
  function pdfSource(cents: number): { title: string; also?: string; file: string } {
    // Seller concessions from an offer the price is not from: a second line, so the copy is not read as one offer's.
    const other = savedSource ?? savedRecord;
    const also =
      other && !(savedPriceIsOffers && savedFrom?.offerId === other.offerId)
        ? { also: NET_SHEET_FROM_OFFER.pdfAlsoConcessions(labelNow(other.offerId, other.label)) }
        : {};
    if (savedFrom && savedPriceIsOffers) {
      const label = labelNow(savedFrom.offerId, savedFrom.label);
      return { title: NET_SHEET_FROM_OFFER.pdfForOffer(label), ...also, file: label };
    }
    if (cents === listPriceCents) return { title: NET_SHEET_FROM_OFFER.pdfForAsking, ...also, file: "asking price" };
    return { title: NET_SHEET_FROM_OFFER.pdfForPrice(cents), ...also, file: `at ${centsForBox(cents).replace(/,/g, "")}` };
  }

  async function download() {
    if (!saved?.salePriceCents) return;
    setPrinting(true);
    try {
      const { downloadNetSheetPdf } = await import("@/components/dashboard/property-net-sheet-pdf");
      await downloadNetSheetPdf({
        address,
        street: property.address,
        source: pdfSource(saved.salePriceCents),
        sellerName,
        salePriceCents: saved.salePriceCents,
        lines: saved.lines,
        agent,
        preparedOn: new Date(),
        fromOffer: pdfFromOffer(),
      });
    } catch {
      toast.error("The PDF could not be made. Try again.");
    } finally {
      setPrinting(false);
    }
  }

  const error = (id: string) =>
    shownErrors[id] ? (
      <p id={`${id}-error`} className="mt-1.5 text-sm text-error">
        {shownErrors[id]}
      </p>
    ) : null;
  // The box's own help and, once shown, what is wrong with it.
  const describedBy = (id: string, help?: string) => [help, shownErrors[id] ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;

  return (
    <>
      <form onSubmit={submit} noValidate className="mt-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
        {savedElsewhere ? (
          <div role="status" className="mb-6 rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
            <p>This net sheet was saved again somewhere else while you were changing it. Saving here replaces those figures with yours.</p>
            <Button type="button" variant="link" className="mt-1 h-auto p-0 text-warning" onClick={() => fill(saved)}>
              Show the saved figures instead
            </Button>
          </div>
        ) : null}
        <Label htmlFor="net-sheet-price">Sale price</Label>
        <Input
          id="net-sheet-price"
          className="mt-1.5 max-w-xs tabular-nums"
          inputMode="decimal"
          value={priceText}
          maxLength={20}
          disabled={!canEdit}
          aria-invalid={Boolean(shownErrors[PRICE]) || undefined}
          aria-describedby={describedBy(PRICE, "net-sheet-price-help")}
          onChange={(e) => typePrice(e.target.value)}
          onBlur={() => touch(PRICE)}
        />
        <p id="net-sheet-price-help" className="mt-1.5 text-sm text-muted-foreground">
          The price you are estimating for, like 425,000.
        </p>
        {error(PRICE)}
        {canEdit && listPriceCents && sheet.salePriceCents !== listPriceCents ? (
          <Button type="button" variant="link" className="h-auto p-0 decoration-gold/60" onClick={() => takeListPrice(listPriceCents)}>
            Use the list price, {formatCents(listPriceCents)}
          </Button>
        ) : null}
        {/* Where the price came from: said while the sale price is still that offer's. */}
        <div role="status" className="text-sm">
          {shownFrom ? fromLines(shownFrom.from, shownFrom.status) : null}
          {atAsking && listPriceCents ? <p className="mt-3">{NET_SHEET_FROM_OFFER.askingPrice(listPriceCents)}</p> : null}
          {/* The list price emptied an offer's concessions, or left a figure of unknown source: said while it still is so. */}
          {emptied && !choice?.take && lineNow.kind === "empty" ? <p className="mt-3">{NET_SHEET_FROM_OFFER.listPriceEmptied(emptied)}</p> : null}
          {check && !choice?.take && lineNow.kind === "unknown" ? <p className="mt-3">{NET_SHEET_FROM_OFFER.listPriceCheck(lineNow.cents)}</p> : null}
          {/* "Check it" said about a figure whose source is not known: the agent can say it is right without retyping. */}
          {canEdit && lineNow.kind === "unknown" && (shownFrom?.status.kind === "same" || (check && !choice?.take)) ? (
            <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 sm:min-h-8" onClick={confirmFigure}>
              {NET_SHEET_FROM_OFFER.figureIsRight}
            </Button>
          ) : null}
          {/* A gone offer's concessions under a price that is not that offer's: said of the concessions only. */}
          {heldSource && sourceGone && (!shownFrom || shownFrom.from.offerId !== heldSource.offerId) ? (
            <p className="mt-3">
              {sourceGone === "withdrawn"
                ? NET_SHEET_FROM_OFFER.concessionsWithdrawn(labelNow(heldSource.offerId, heldSource.label), heldSource.cents, !canEdit)
                : NET_SHEET_FROM_OFFER.concessionsRemoved(heldSource.label, heldSource.cents, !canEdit)}
            </p>
          ) : null}
          {/* The line's offer changed its concessions: said, and the agent chooses. */}
          {heldSource && concessionsChanged ? (
            <div className="mt-3 rounded-lg bg-warning-container px-4 py-3 text-warning">
              <p>{NET_SHEET_FROM_OFFER.concessionsChanged(concessionsChanged.label, concessionsChanged.concessionsCents, heldSource.cents)}</p>
              {canEdit ? (
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => takeNewConcessions(concessionsChanged)}>
                    {NET_SHEET_FROM_OFFER.takeNewConcessions(concessionsChanged.label)}
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => keepConcessions(heldSource)}>
                    {NET_SHEET_FROM_OFFER.keepConcessions(heldSource.cents)}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {canEdit && standing.length > 0 ? (
          <div className="mt-5 max-w-md">
            <Label htmlFor="net-sheet-offer">{NET_SHEET_FROM_OFFER.choose}</Label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <NativeSelect
                id="net-sheet-offer"
                value={pickedOffer?._id ?? ""}
                aria-describedby={notUsedYet || keepsEarlier ? "net-sheet-offer-note net-sheet-offer-help" : "net-sheet-offer-help"}
                onChange={(e) => setPicked(e.target.value)}
              >
                {inUse ? null : <option value="">{NET_SHEET_FROM_OFFER.chooseOne}</option>}
                {standing.map((offer) => (
                  <option key={offer._id} value={offer._id}>
                    {NET_SHEET_FROM_OFFER.option(offer.label, offer.priceCents)}
                  </option>
                ))}
              </NativeSelect>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 sm:min-h-9"
                disabled={!pickedOffer}
                aria-describedby={pickedOffer ? undefined : "net-sheet-offer-first"}
                onClick={() => pickedOffer && takeOffer(pickedOffer)}
              >
                {NET_SHEET_FROM_OFFER.use}
              </Button>
            </div>
            <div aria-live="polite" className="text-sm">
              {notUsedYet || keepsEarlier ? (
                <p id="net-sheet-offer-note" className="mt-1.5">
                  {notUsedYet ? NET_SHEET_FROM_OFFER.notUsedYet : NET_SHEET_FROM_OFFER.keepsEarlier}
                </p>
              ) : !pickedOffer ? (
                <p id="net-sheet-offer-first" className="mt-1.5 text-muted-foreground">
                  {NET_SHEET_FROM_OFFER.chooseOneFirst}
                </p>
              ) : null}
            </div>
            <p id="net-sheet-offer-help" className="mt-1.5 text-sm text-muted-foreground">
              {NET_SHEET_FROM_OFFER.help}
              {standing.length < offersNow.length ? ` ${NET_SHEET_FROM_OFFER.withdrawnLeftOut}` : ""}
            </p>
          </div>
        ) : null}

        <div className="mt-8 border-t pt-6">
          <h3 className="font-display text-lg">Costs and credits</h3>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Use the figures from your title company and the seller. Nothing here is looked up or calculated from tax rates.
          </p>

          {rows.length === 0 ? (
            <p className="mt-5 text-sm text-muted-foreground">No costs or credits yet.</p>
          ) : (
            <ol className="mt-5 divide-y divide-border" aria-label="Costs and credits">
              {rows.map((row, index) => {
                const cents = totals.lines[index]?.cents ?? null;
                const line = `line ${index + 1}`;
                const hundredths = sheet.lines[index]?.percentHundredths;
                const slip = hundredths !== undefined ? percentHint(row.value, hundredths, sheet.salePriceCents) : null;
                const blank = !row.value.trim();
                return (
                  <li key={row.key} className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-start sm:gap-4">
                    <div className="min-w-0">
                      <Label htmlFor={`${row.key}-label`}>Description</Label>
                      <Input
                        id={`${row.key}-label`}
                        className="mt-1.5"
                        value={row.label}
                        maxLength={NET_SHEET_LABEL_MAX}
                        disabled={!canEdit}
                        aria-label={`Description, ${line}`}
                        aria-invalid={Boolean(shownErrors[`${row.key}-label`]) || undefined}
                        aria-describedby={describedBy(`${row.key}-label`)}
                        onChange={(e) => change(row.key, { label: e.target.value })}
                        onBlur={() => touch(`${row.key}-label`)}
                      />
                      {error(`${row.key}-label`)}
                      <label className="mt-2.5 flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0"
                          checked={row.credit}
                          disabled={!canEdit}
                          aria-label={`Adds to what the seller receives, ${line}`}
                          onChange={(e) => change(row.key, { credit: e.target.checked })}
                        />
                        Adds to what the seller receives
                      </label>
                    </div>
                    <div className="min-w-0">
                      <Label htmlFor={`${row.key}-value`}>{row.percent ? "Percent of the sale price" : "Amount in dollars"}</Label>
                      <Input
                        id={`${row.key}-value`}
                        className="mt-1.5 tabular-nums"
                        inputMode="decimal"
                        value={row.value}
                        maxLength={20}
                        disabled={!canEdit}
                        aria-label={`${row.percent ? "Percent of the sale price" : "Amount in dollars"}, ${line}`}
                        aria-invalid={Boolean(shownErrors[`${row.key}-value`]) || undefined}
                        aria-describedby={describedBy(`${row.key}-value`, `${row.key}-value-help${slip ? ` ${row.key}-value-slip` : ""}`)}
                        onChange={(e) => change(row.key, { value: e.target.value })}
                        onBlur={() => touch(`${row.key}-value`)}
                      />
                      <p id={`${row.key}-value-help`} className="mt-1.5 text-sm text-muted-foreground">
                        {row.percent ? "Like 6 or 0.70" : "Like 1,250.50"}
                      </p>
                      {slip ? (
                        <p id={`${row.key}-value-slip`} className="mt-1 text-sm text-muted-foreground">
                          {slip}
                        </p>
                      ) : null}
                      {error(`${row.key}-value`)}
                      {/* Where this figure came from, while the Seller concessions line holds exactly an offer's. */}
                      {lineNow.kind === "typed" && lineNow.keptFrom && index === concessionsAt ? (
                        <p className="mt-1.5 text-sm text-muted-foreground">{NET_SHEET_FROM_OFFER.keptFromRow(lineNow.keptFrom.label, lineNow.keptFrom.cents)}</p>
                      ) : null}
                      {heldSource && index === concessionsAt ? (
                        <p className="mt-1.5 text-sm text-muted-foreground">
                          {NET_SHEET_FROM_OFFER.concessionsFrom(labelNow(heldSource.offerId, heldSource.label), heldSource.cents)}
                        </p>
                      ) : null}
                      {noneListed && index === concessionsAt ? (
                        <p className="mt-1.5 text-sm text-muted-foreground">{NET_SHEET_FROM_OFFER.noneListed}</p>
                      ) : null}
                      {/* A second line called Seller concessions: only the first is ever an offer's. */}
                      {index !== concessionsAt && concessionsLineAt([row.label]) === 0 ? (
                        <p className="mt-1.5 text-sm text-muted-foreground">
                          {canEdit ? NET_SHEET_FROM_OFFER.secondConcessionsLine : NET_SHEET_FROM_OFFER.secondConcessionsLineViewer}
                        </p>
                      ) : null}
                      {/* Joined pressable buttons, as the flyer's size pickers; 44 px tall to the finger on a phone. */}
                      <div
                        role="group"
                        aria-label={`How ${row.label.trim() || line} is entered`}
                        className="mt-2 inline-flex overflow-hidden rounded-md border border-input bg-paper"
                      >
                        {([false, true] as const).map((percent) => (
                          <button
                            key={String(percent)}
                            type="button"
                            aria-pressed={row.percent === percent}
                            disabled={!canEdit}
                            onClick={() => change(row.key, { percent })}
                            className={`min-h-11 border-r border-input px-3 text-sm transition-colors last:border-r-0 disabled:opacity-60 sm:min-h-8 ${
                              row.percent === percent ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                            }`}
                          >
                            {percent ? "% of price" : "Amount"}
                          </button>
                        ))}
                      </div>
                      {blank ? (
                        <label className="mt-2.5 flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4 shrink-0"
                            checked={row.unknown === true}
                            disabled={!canEdit}
                            aria-label={`Show on the PDF as not yet known, ${line}`}
                            onChange={(e) => change(row.key, { unknown: e.target.checked })}
                          />
                          Show on the PDF as not yet known
                        </label>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:block sm:pt-7 sm:text-right">
                      <p className="text-sm tabular-nums">
                        {cents !== null ? (
                          lineAmount(cents, row.credit)
                        ) : sheet.errors[`${row.key}-value`] ? (
                          <span className="text-error">Cannot read this figure</span>
                        ) : hundredths !== undefined ? (
                          <span className="text-muted-foreground">Needs the sale price</span>
                        ) : row.unknown ? (
                          <span className="text-muted-foreground">not yet known</span>
                        ) : noneListed && index === concessionsAt ? (
                          <span className="text-muted-foreground">{NET_SHEET_FROM_OFFER.noneListedShort}</span>
                        ) : (
                          <span className="text-muted-foreground">not entered</span>
                        )}
                      </p>
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="sm:mt-2"
                          aria-label={`Remove ${row.label.trim() || line}`}
                          onClick={() => setRows((current) => current.filter((other) => other.key !== row.key))}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {canEdit ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {onlyConcessions ? (
                <Button type="button" variant="outline" onClick={addUsualLines}>
                  Start with the usual lines
                </Button>
              ) : null}
              <Button type="button" variant="outline" disabled={rows.length >= NET_SHEET_MAX_LINES} onClick={() => add([""])}>
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                Add a line
              </Button>
            </div>
          ) : null}
          {rows.length >= NET_SHEET_MAX_LINES ? (
            <p className="mt-2 text-sm text-muted-foreground">A net sheet holds up to {NET_SHEET_MAX_LINES} lines.</p>
          ) : null}
        </div>

        <div className="mt-8 border-t pt-6" aria-live="polite">
          {sheet.errors[PRICE] ? (
            <p className="text-sm text-muted-foreground">Fix the sale price to see the seller&apos;s net.</p>
          ) : unreadable > 0 ? (
            <p className="text-sm text-muted-foreground">
              {unreadable === 1
                ? "Fix the figure that cannot be read to see the seller's net."
                : "Fix the figures that cannot be read to see the seller's net."}
            </p>
          ) : totals.netCents === null ? (
            <p className="text-sm text-muted-foreground">Enter the sale price to see the seller&apos;s net.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Estimated net to the seller</p>
              <p className="mt-1 font-display text-3xl tabular-nums">{formatCents(totals.netCents)}</p>
              <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                Costs {formatCents(totals.costsCents)} · Credits {formatCents(totals.creditsCents)}
              </p>
              {totals.netCents < 0 ? (
                <p className="mt-1 text-sm">{shortfallText(totals.netCents, totals.creditsCents)}</p>
              ) : null}
            </>
          )}
          {empty > 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {empty} {empty === 1 ? "line has" : "lines have"} no amount yet and {empty === 1 ? "is" : "are"} not counted.
            </p>
          ) : null}
          {unreadable > 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {unreadable} {unreadable === 1 ? "line has a figure that cannot be read and is" : "lines have figures that cannot be read and are"} not counted.
            </p>
          ) : null}
          <p className="mt-4 text-sm">{NET_SHEET_NOT_ADVICE}</p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {canEdit ? (
            <Button
              type="submit"
              disabled={saving || !changed || Boolean(mustChoose)}
              aria-describedby={saveWhy ? "net-sheet-save-why" : mustChoose ? "net-sheet-must-choose" : undefined}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={printing || !saved?.salePriceCents || changed || offerLock || Boolean(concessionsLock) || checking}
            onClick={() => void download()}
          >
            <FileText className="h-4 w-4" strokeWidth={1.5} />
            {printing ? "Making the PDF…" : "Download PDF"}
          </Button>
        </div>
        {canEdit && changed ? <p className="mt-2 text-sm">{unsavedWords}</p> : null}
        {canEdit && mustChoose ? (
          <p id="net-sheet-must-choose" className="mt-2 text-sm text-muted-foreground">
            {/* Withdrawn meanwhile: there is nothing above to choose, so the way out is said here (S12). */}
            {mustChoose.offer.withdrawnAt === undefined
              ? NET_SHEET_FROM_OFFER.chooseBeforeSave(mustChoose.offer.label)
              : mustChoose.what === "figures"
                ? NET_SHEET_FROM_OFFER.withdrawnBeforeSave(mustChoose.offer.label)
                : NET_SHEET_FROM_OFFER.concessionsWithdrawnBeforeSave(mustChoose.offer.label)}
          </p>
        ) : null}
        {saveWhy ? (
          <p id="net-sheet-save-why" className="mt-2 text-sm text-muted-foreground">
            {NET_SHEET_FROM_OFFER.nothingToSave}
          </p>
        ) : null}
        {canEdit && rows.length > 0 && !priceText.trim() ? (
          <p className="mt-2 text-sm">The sale price is empty: the PDF cannot be made without it.</p>
        ) : null}
        {saved?.salePriceCents && !changed && (printsUnknown > 0 || leftOff > 0 || noneListed) ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {[
              printsUnknown > 0 ? `${printsUnknown} ${printsUnknown === 1 ? "line prints" : "lines print"} as not yet known.` : "",
              leftOff > 0 ? `${leftOff} ${leftOff === 1 ? "line with no amount is" : "lines with no amount are"} left off the PDF.` : "",
              noneListed ? NET_SHEET_FROM_OFFER.noneListedPdf : "",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        ) : null}
        {!saved?.salePriceCents ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {!canEdit
              ? "There is no sale price on this net sheet yet."
              : sheet.salePriceCents !== null
                ? "Save to make the PDF."
                : "Add the sale price and save to make the PDF."}
          </p>
        ) : changed ? (
          <p className="mt-2 text-sm text-muted-foreground">Save first: the PDF shows the saved sheet.</p>
        ) : checking ? (
          <p className="mt-2 text-sm text-muted-foreground">{NET_SHEET_FROM_OFFER.checkingOffers}</p>
        ) : offerLock && savedFrom ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {canEdit ? NET_SHEET_FROM_OFFER.lock(labelNow(savedFrom.offerId, savedFrom.label)) : NET_SHEET_FROM_OFFER.lockViewer(labelNow(savedFrom.offerId, savedFrom.label))}
          </p>
        ) : concessionsLock ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {canEdit
              ? NET_SHEET_FROM_OFFER.concessionsLock(labelNow(concessionsLock.offerId, concessionsLock.label))
              : NET_SHEET_FROM_OFFER.concessionsLockViewer(labelNow(concessionsLock.offerId, concessionsLock.label))}
          </p>
        ) : null}
      </form>
      {/* F-3: every standing offer's net side by side, from the saved sheet; read-only. */}
      <OfferNetsBlock saved={saved} offers={offerList} changed={changed} address={address} sellerName={sellerName} agent={agent} />
    </>
  );
}
