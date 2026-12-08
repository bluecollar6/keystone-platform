"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import { FileText, Plus } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import type { FlyerAgent } from "@/lib/flyer-content";
import {
  clearNetSheetDraft,
  readNetSheetDraft,
  writeNetSheetDraft,
  type NetSheetRow as Row,
  type SavedNetSheet as Saved,
} from "@/lib/net-sheet-drafts";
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
  type NetSheetLine,
} from "../../../convex/lib/netSheet";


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
    if (kept && !same(read(kept.priceText, kept.rows), saved)) {
      setPriceText(kept.priceText);
      setRows(kept.rows);
      setLoaded(kept.loaded);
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
    setChecked(false);
    setTouched(new Set());
  };
  // Saved again (here, in another tab or by a teammate). With no edits since the boxes were filled, show the new
  // copy; with edits, keep them and say so below. Adjusted while rendering, as React advises, not in an effect.
  const savedAt = saved?.updatedAt ?? null;
  if (savedAt !== seen) {
    setSeen(savedAt);
    // This screen's own save coming back, even with more typed since: the boxes stay, and no note.
    if (same(sheet, saved) || (sent && saved && sameNetSheet(sent, saved))) setLoaded(saved);
    else if (same(sheet, loaded)) fill(saved);
    if (sent) setSent(null);
  }
  const savedElsewhere = (loaded?.updatedAt ?? null) !== savedAt;
  const shownErrors = Object.fromEntries(Object.entries(sheet.errors).filter(([id]) => checked || touched.has(id)));
  const touch = (id: string) => setTouched((current) => (current.has(id) ? current : new Set([...current, id])));
  const totals = netSheetTotals(sheet.salePriceCents, sheet.lines);
  const changed = !same(sheet, saved);
  const unreadable = rows.filter((row) => sheet.errors[`${row.key}-value`]).length;
  const needsPrice =
    sheet.salePriceCents === null ? sheet.lines.filter((line) => line.percentHundredths !== undefined).length : 0;
  const empty = totals.blank - unreadable - needsPrice;
  // What the PDF (made from the saved sheet) leaves off.
  const savedBlank = saved?.salePriceCents ? netSheetTotals(saved.salePriceCents, saved.lines).lines.filter(({ cents }) => cents === null) : [];
  const printsUnknown = savedBlank.filter(({ line }) => line.showUnknown).length;
  const leftOff = savedBlank.length - printsUnknown;

  // Keep the unsaved figures in this tab; forget them once they match what is saved.
  useEffect(() => {
    if (!draftKey || draftRead !== draftKey) return;
    if (changed) writeNetSheetDraft(draftKey, property._id, { priceText, rows, loaded });
    else clearNetSheetDraft(draftKey, property._id);
  }, [draftKey, draftRead, property._id, changed, priceText, rows, loaded]);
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
      await save({ propertyId: property._id, salePriceCents: sheet.salePriceCents, lines: sheet.lines, basedOn: savedAt });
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

  async function download() {
    if (!saved?.salePriceCents) return;
    setPrinting(true);
    try {
      const { downloadNetSheetPdf } = await import("@/components/dashboard/property-net-sheet-pdf");
      await downloadNetSheetPdf({
        address,
        sellerName,
        salePriceCents: saved.salePriceCents,
        lines: saved.lines,
        agent,
        preparedOn: new Date(),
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
        onChange={(e) => setPriceText(e.target.value)}
        onBlur={() => touch(PRICE)}
      />
      <p id="net-sheet-price-help" className="mt-1.5 text-sm text-muted-foreground">
        The price you are estimating for, like 425,000.
      </p>
      {error(PRICE)}
      {canEdit && listPriceCents && sheet.salePriceCents !== listPriceCents ? (
        <Button type="button" variant="link" className="h-auto p-0 decoration-gold/60" onClick={() => setPriceText(centsForBox(listPriceCents))}>
          Use the list price, {formatCents(listPriceCents)}
        </Button>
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
            {rows.length === 0 ? (
              <Button type="button" variant="outline" onClick={() => add(NET_SHEET_STARTER_LABELS)}>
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
          <Button type="submit" disabled={saving || !changed}>
            {saving ? "Saving…" : "Save"}
          </Button>
        ) : null}
        <Button type="button" variant="outline" disabled={printing || !saved?.salePriceCents || changed} onClick={() => void download()}>
          <FileText className="h-4 w-4" strokeWidth={1.5} />
          {printing ? "Making the PDF…" : "Download PDF"}
        </Button>
      </div>
      {canEdit && changed ? <p className="mt-2 text-sm">These figures are not saved yet.</p> : null}
      {canEdit && rows.length > 0 && !priceText.trim() ? (
        <p className="mt-2 text-sm">The sale price is empty: the PDF cannot be made without it.</p>
      ) : null}
      {saved?.salePriceCents && (printsUnknown > 0 || leftOff > 0) ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {[
            printsUnknown > 0 ? `${printsUnknown} ${printsUnknown === 1 ? "line prints" : "lines print"} as not yet known.` : "",
            leftOff > 0 ? `${leftOff} ${leftOff === 1 ? "line with no amount is" : "lines with no amount are"} left off the PDF.` : "",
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
      ) : null}
    </form>
  );
}
