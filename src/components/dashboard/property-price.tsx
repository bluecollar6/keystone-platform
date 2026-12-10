"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { FlyerEdits } from "../../../convex/lib/flyer";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { agentLinesOf, flyerContent, flyerShows, type FlyerAgent, type FlyerProperty } from "@/lib/flyer-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  bigChangeQuestion,
  raiseQuestion,
  centsOf,
  changeProblem,
  changeWords,
  formatChangedAt,
  formatPriceCents,
  parseNewPrice,
  reminderWords,
  remindersFor,
  sellerPriceMessage,
  showingsPriceLine,
  stillShowsWords,
  type PriceReminder,
  type PriceTool,
  type StillShows,
} from "../../../convex/lib/priceChange";

/**
 * A new asking price on a Live property (PriceChange, beside the price at the top of the property) and the record of
 * every change (PriceHistory, in Property info). The price is changed once; nothing is rewritten, regenerated or
 * posted for the agent: the page lists what still shows an earlier price, with a link to the tool that remakes it.
 */

export type PriceProperty = { _id: Id<"properties">; stage: string; listPrice?: number };
/** The property and agent as the flyer draws them, so the list can say whether the flyer prints the listing's words. */
export type PriceFlyer = { property: FlyerProperty & { flyer?: FlyerEdits | null }; agent: FlyerAgent | null };
type History = FunctionReturnType<typeof api.propertyPrices.history>;
type Remake = FunctionReturnType<typeof api.propertyPrices.remake>;
type Details = FunctionReturnType<typeof api.properties.get>;
type ShowingsFact = FunctionReturnType<typeof api.propertyPrices.showingsFact>;

function errorText(error: unknown, fallback: string): string {
  // Convex wraps a thrown message as "... Uncaught Error: <message>\n at ...".
  const message = error instanceof Error ? error.message : "";
  const match = message.match(/Uncaught Error: ([^\n]+)/);
  return (match ? match[1] : message).trim() || fallback;
}

/** `forPrice`: Social posts opens on Price change with the picture maker open (the picture posts reminder). */
function ToolLink({
  propertyId,
  tool,
  forPrice = false,
  onOpenTool,
  children,
}: {
  propertyId: Id<"properties">;
  tool: PriceTool;
  forPrice?: boolean;
  onOpenTool?: (tool: PriceTool, forPrice: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={`/dashboard/properties/${propertyId}?show=${tool}${forPrice ? "&for=price_change" : ""}`}
      onClick={(event) => {
        if (!onOpenTool) return;
        event.preventDefault();
        onOpenTool(tool, forPrice);
      }}
      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
    >
      {children}
    </Link>
  );
}

/** True when the flyer prints the listing's own words for a part that holds the figure, by the flyer's own rule. */
function flyerPrints(line: StillShows, flyer: PriceFlyer | undefined): boolean {
  if (line.kind !== "description" || !flyer) return false;
  const edits = flyer.property.flyer ?? null;
  const printed = flyerContent(flyer.property, flyer.agent, edits);
  return line.parts.some(({ part, found }) => {
    if (part === "headline") return edits?.headline === undefined && found.some((figure) => printed.headline.includes(figure));
    if (part === "description") return edits?.description === undefined && found.some((figure) => printed.description.includes(figure));
    return edits?.points === undefined && found.some((figure) => printed.points.some((point) => point.includes(figure)));
  });
}

/** "name", "name and phone number", "name, brokerage and phone number". */
const listWords = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/**
 * A short message to the seller saying the new price, for the agent to copy into their own email or text. Fixed
 * words from what is saved; nothing is sent. Asks for the property as the page itself does, so it is one read shared.
 */
function SellerPriceMessage({ propertyId, change }: { propertyId: Id<"properties">; change: History["changes"][number] }) {
  const details = useAuthedQuery(api.properties.get, { id: propertyId }) as Details | undefined;
  // Copying refused by the browser: the same text in a box, selected, to copy by hand.
  const [byHand, setByHand] = useState(false);
  const textBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!byHand) return;
    textBox.current?.focus();
    textBox.current?.select();
  }, [byHand]);

  if (!details) return null;
  const { agent, seller } = details;
  const message = sellerPriceMessage({
    sellerName: seller?.name ?? null,
    address: details.property.address,
    change,
    agentLines: agentLinesOf(agent),
  });
  const missing = [
    agent?.name?.trim() ? null : "name",
    agent?.brokerageName?.trim() ? null : "brokerage",
    agent?.phone?.trim() ? null : "phone number",
  ].filter((part): part is string => part !== null);

  function copy() {
    setByHand(false);
    // Written in the press itself, with nothing awaited first: Safari refuses a clipboard write after a wait.
    let writing: Promise<void>;
    try {
      writing = navigator.clipboard.writeText(message);
    } catch (error) {
      writing = Promise.reject(error);
    }
    writing.then(
      () => toast.success("Copied. Paste it into your own email or message to the seller."),
      () => setByHand(true),
    );
  }

  return (
    <section aria-labelledby="price-seller-heading" className="mb-6 mt-3">
      <h4 id="price-seller-heading" className="text-base font-medium">
        Tell the seller
      </h4>
      <p className="mt-1 text-sm text-muted-foreground">A message to copy into your own email or text. Nothing is sent for you.</p>
      <div role="region" aria-label="The message to the seller" className="mt-2 whitespace-pre-line break-words rounded-lg bg-linen px-4 py-3 text-sm">
        {message}
      </div>
      <Button type="button" variant="outline" className="mt-3" onClick={copy}>
        <Copy aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
        Copy the message
      </Button>
      {!seller ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {details.property.sellerContactId
            ? "The seller linked to this property was removed. Choose one under Seller in Property info."
            : "No seller is linked to this property. Choose one under Seller in Property info, and the message greets them by name."}
        </p>
      ) : null}
      {missing.length > 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Your {listWords(missing)} {missing.length === 1 ? "is" : "are"} missing from the end of it.{" "}
          <Link href="/dashboard/personalize" className="font-medium text-primary underline-offset-4 hover:underline">
            Add {missing.length === 1 ? "it" : "them"} in Personalize
          </Link>
        </p>
      ) : null}
      {byHand ? (
        <div className="mt-4">
          <Label htmlFor="price-seller-copy">The message to copy</Label>
          <Textarea id="price-seller-copy" ref={textBox} readOnly className="mt-1.5 min-h-32" value={message} aria-describedby="price-seller-copy-help" />
          <p id="price-seller-copy-help" className="mt-1.5 text-sm text-muted-foreground">
            Your browser did not allow copying by button. Press Ctrl+C (Command+C on a Mac), or long-press and Copy.
          </p>
        </div>
      ) : null}
    </section>
  );
}

export function PriceChange({
  property,
  canEdit,
  onOpenTool,
  flyer,
}: {
  property: PriceProperty;
  canEdit: boolean;
  onOpenTool?: (tool: PriceTool, forPrice: boolean) => void;
  flyer?: PriceFlyer;
}) {
  const [open, setOpen] = useState(false);
  const shown = property.stage === "live" && canEdit;
  const history = useAuthedQuery(api.propertyPrices.history, shown ? { propertyId: property._id } : "skip") as History | undefined;
  const remake = useAuthedQuery(api.propertyPrices.remake, shown ? { propertyId: property._id } : "skip") as Remake | undefined;
  const fact = useAuthedQuery(api.propertyPrices.showingsFact, shown && open ? { propertyId: property._id } : "skip") as ShowingsFact | undefined;
  const change = useMutation(api.propertyPrices.change);
  const setDone = useMutation(api.propertyPrices.setDone);
  const addToHistory = useMutation(api.propertyPrices.addToHistory);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ cents: number; question: string; yes: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [ticking, setTicking] = useState<PriceReminder | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  // After a change, the reader is put on the list of what to remake once it shows.
  const focusAfter = useRef(false);

  useEffect(() => {
    if (!focusAfter.current) return;
    const heading = document.getElementById("price-after-heading") ?? opener.current;
    if (!heading) return;
    heading.focus();
    focusAfter.current = false;
  });

  if (!shown) return null;
  const listPrice = property.listPrice;
  const currentCents = typeof listPrice === "number" ? centsOf(listPrice) : null;

  const problemOf = (text: string): { cents: number } | { problem: string } => {
    const parsed = parseNewPrice(text);
    if ("problem" in parsed) return parsed;
    const problem = changeProblem(currentCents, parsed.cents);
    return problem ? { problem } : parsed;
  };

  const close = () => {
    setOpen(false);
    setTyped("");
    setError(null);
    setAsking(null);
    window.setTimeout(() => opener.current?.focus(), 0);
  };

  async function save(cents: number) {
    if (listPrice === undefined) return;
    setSaving(true);
    try {
      await change({ propertyId: property._id, newCents: cents, basedOn: listPrice });
      toast.success(`The price is now ${formatPriceCents(cents)}.`);
      setOpen(false);
      setTyped("");
      setError(null);
      setAsking(null);
      focusAfter.current = true;
    } catch (caught) {
      setAsking(null);
      setError(errorText(caught, "The price could not be changed. Try again."));
      window.setTimeout(() => box.current?.focus(), 0);
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (currentCents === null) return;
    const checked = problemOf(typed);
    if ("problem" in checked) {
      setError(checked.problem);
      box.current?.focus();
      return;
    }
    // A change of more than a quarter either way, or any raise: nothing is saved until the agent says yes.
    const big = bigChangeQuestion(currentCents, checked.cents);
    const raise = raiseQuestion(currentCents, checked.cents);
    if (big || raise) {
      setAsking({ cents: checked.cents, question: big ?? raise ?? "", yes: big ? "Yes, change it" : "Yes, raise it" });
      window.setTimeout(() => question.current?.focus(), 0);
      return;
    }
    void save(checked.cents);
  }

  // A price changed without a dated record since the latest change: recorded from here, the full list follows.
  async function record() {
    if (listPrice === undefined) return;
    setAdding(true);
    setAddError(null);
    try {
      await addToHistory({ propertyId: property._id, basedOn: listPrice });
      toast.success("Added to the price history.");
      focusAfter.current = true;
    } catch (caught) {
      setAddError(errorText(caught, "That could not be added. Try again."));
      window.setTimeout(() => addButton.current?.focus(), 0);
    } finally {
      setAdding(false);
    }
  }

  async function tick(changeId: Id<"propertyPriceChanges">, item: PriceReminder, done: boolean) {
    setTicking(item);
    try {
      await setDone({ changeId, item, done });
    } catch (caught) {
      toast.error(errorText(caught, "That could not be saved. Try again."));
    } finally {
      setTicking(null);
    }
  }

  const showingsLine = fact ? showingsPriceLine(fact.logged, fact.priceCameUp) : null;
  const latest = history?.changes[0];
  // The list shows once a change is on record. Reminders belong to the latest change while it is still the price.
  const current = Boolean(latest && history && !history.untracked && latest.toCents === history.priceCents);
  const flyerShowsPrice = remake
    ? flyerShows(
        {
          flyerShowPrice: remake.look.flyerShowPrice ?? undefined,
          flyerShowDefaults: remake.look.flyerShowDefault === null ? undefined : { price: remake.look.flyerShowDefault },
        },
        remake.look.flyerShow === null ? null : { show: { price: remake.look.flyerShow } },
      ).price
    : false;
  const reminders =
    remake && current
      ? remindersFor({
          picturesShowPrice: remake.look.flyerShowPrice !== false,
          photoCount: remake.look.photoCount,
          reelCount: remake.look.reelCount,
          otherOccasions: remake.otherPosts.map((one) => one.occasion),
        })
      : [];
  const done = new Set(latest?.doneItems ?? []);
  const stillShows = remake && history?.priceCents === currentCents ? remake.stillShows : [];
  const left = stillShows.length + reminders.filter((item) => !done.has(item)).length;
  // The price now is not the latest recorded change's: the list says so first and is never called complete.
  const unrecorded = Boolean(latest && history?.untracked && currentCents !== null && history.priceCents === currentCents);

  return (
    <div className="mt-6">
      {currentCents === null ? (
        <p className="text-sm text-muted-foreground">New price: add the price in Property info first. A first price is not a change.</p>
      ) : !open ? (
        <Button ref={opener} type="button" variant="outline" aria-expanded={false} aria-controls="price-change-panel" onClick={() => setOpen(true)}>
          New price
        </Button>
      ) : (
        <section id="price-change-panel" aria-labelledby="price-change-heading" className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
          <h3 id="price-change-heading" className="text-2xl">
            New price
          </h3>
          <p className="mt-1.5 text-sm">The price now is {formatPriceCents(currentCents)}.</p>
          {showingsLine ? <p className="mt-1 text-sm text-muted-foreground">{showingsLine}</p> : null}
          <form
            className="mt-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!asking) submit();
            }}
          >
            <Label htmlFor="new-price">New asking price</Label>
            <Input
              ref={box}
              id="new-price"
              className="mt-1.5 max-w-xs"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              disabled={saving}
              value={typed}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "new-price-help new-price-error" : "new-price-help"}
              onChange={(event) => {
                setTyped(event.target.value);
                setError(null);
                setAsking(null);
              }}
              onBlur={() => {
                if (!typed.trim()) return;
                const checked = problemOf(typed);
                setError("problem" in checked ? checked.problem : null);
              }}
            />
            <p id="new-price-help" className="mt-1.5 text-sm text-muted-foreground">
              Whole dollars, for example 475000 or $475,000.
            </p>
            {error ? (
              <p id="new-price-error" className="mt-1.5 text-sm text-error">
                {error}
              </p>
            ) : null}
            <p className="mt-4 text-sm text-muted-foreground">
              The old price is kept in Price history with the date and your name. Nothing is rewritten or posted for you: afterwards this page lists what still shows an older price, for you to remake.
            </p>
            {asking ? (
              <div className="mt-5">
                <p ref={question} tabIndex={-1} className="text-sm font-medium outline-none">
                  {asking.question}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button type="button" disabled={saving} onClick={() => void save(asking.cents)}>
                    {saving ? "Changing the price…" : asking.yes}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => {
                      setAsking(null);
                      box.current?.focus();
                    }}
                  >
                    Go back
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={saving}>
                  {saving ? "Changing the price…" : "Change the price"}
                </Button>
                <Button type="button" variant="ghost" disabled={saving} onClick={close}>
                  Cancel
                </Button>
              </div>
            )}
          </form>
        </section>
      )}

      {latest && remake && currentCents !== null && (unrecorded || stillShows.length > 0 || reminders.length > 0) ? (
        <section aria-labelledby="price-after-heading" className="mt-6">
          <h3 id="price-after-heading" tabIndex={-1} className="text-xl outline-none">
            After a price change
          </h3>
          {/* Only for a recorded change that is still the price: the message never says an older figure. */}
          {latest && current && history?.priceCents === currentCents ? <SellerPriceMessage propertyId={property._id} change={latest} /> : null}
          {unrecorded ? (
            <div className="mt-1">
              <p className="text-sm">
                The price was changed to {formatPriceCents(currentCents)} without a dated record. Add it to the history to get the full list for{" "}
                {formatPriceCents(currentCents)}.
              </p>
              <Button
                ref={addButton}
                type="button"
                variant="outline"
                className="mt-2"
                disabled={adding}
                aria-describedby={addError ? "price-after-add-error" : undefined}
                onClick={() => void record()}
              >
                {adding ? "Adding…" : "Add it to the history"}
              </Button>
              {addError ? (
                <p id="price-after-add-error" className="mt-1.5 text-sm text-error">
                  {addError}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              {left === 0
                ? "Everything on this list is done."
                : `The price is now ${formatPriceCents(currentCents)}. These are yours to remake: nothing is changed for you.`}
            </p>
          )}
          {stillShows.length > 0 || reminders.length > 0 ? (
            <ul className="mt-3 divide-y border-y">
              {stillShows.map((line, index) => {
                const words = stillShowsWords(line, currentCents, flyerPrints(line, flyer));
                return (
                  <li key={`found-${index}`} className="py-3">
                    <p className="text-sm">{words.text}</p>
                    <ToolLink propertyId={property._id} tool={words.tool} onOpenTool={onOpenTool}>
                      {words.link}
                    </ToolLink>
                  </li>
                );
              })}
              {reminders.map((item) => {
                const words = reminderWords(item, { currentCents, flyerShowsPrice, otherPosts: remake.otherPosts });
                return (
                  <li key={item} className="py-3">
                    <label className="flex min-h-11 items-start gap-2 text-sm sm:min-h-0">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0"
                        checked={done.has(item)}
                        disabled={ticking !== null}
                        onChange={(event) => void tick(latest._id, item, event.target.checked)}
                      />
                      <span className={done.has(item) ? "text-muted-foreground" : undefined}>
                        <span className="sr-only">Done: </span>
                        {words.text}
                      </span>
                    </label>
                    {words.tool && words.link && !done.has(item) ? (
                      <span className="ml-6 block">
                        <ToolLink propertyId={property._id} tool={words.tool} forPrice={item === "pictures"} onOpenTool={onOpenTool}>
                          {words.link}
                        </ToolLink>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export function PriceHistory({
  property,
  canEdit,
  address = "",
  agent = null,
}: {
  property: PriceProperty;
  canEdit: boolean;
  /** For the seller's copy: the full address, and the agent's contact block at its foot. */
  address?: string;
  agent?: FlyerAgent | null;
}) {
  const history = useAuthedQuery(api.propertyPrices.history, { propertyId: property._id }) as History | undefined;
  const addToHistory = useMutation(api.propertyPrices.addToHistory);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [printing, setPrinting] = useState(false);
  // What the screen shows now, so a PDF made from an older history is never given.
  const shown = history ? JSON.stringify([history.priceCents, history.changes.map((row) => [row._id, row.toCents, row.at])]) : "";
  const shownNow = useRef(shown);
  useEffect(() => {
    shownNow.current = shown;
  }, [shown]);

  if (!history) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading the price history…
      </p>
    );
  }
  const live = history.stage === "live";

  async function add() {
    if (property.listPrice === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await addToHistory({ propertyId: property._id, basedOn: property.listPrice });
      toast.success("Added to the price history.");
    } catch (caught) {
      setError(errorText(caught, "That could not be added. Try again."));
      window.setTimeout(() => button.current?.focus(), 0);
    } finally {
      setSaving(false);
    }
  }

  // The seller's copy: the asking prices and when, never who changed them.
  async function download() {
    if (!history) return;
    const pressed = shown;
    setPrinting(true);
    try {
      const { downloadPriceHistoryPdf } = await import("@/components/dashboard/property-price-history-pdf");
      const saved = await downloadPriceHistoryPdf(
        {
          address,
          priceCents: history.cleared ? null : history.priceCents,
          changes: history.changes.map(({ fromCents, toCents, at, recordedAfterwards }) => ({ fromCents, toCents, at, recordedAfterwards })),
          agent,
          preparedOn: new Date(),
        },
        () => shownNow.current === pressed,
      );
      if (saved === false) toast.error("The price history changed while the PDF was being made. Press Download again.");
    } catch {
      toast.error("The PDF could not be made. Try again.");
    } finally {
      setPrinting(false);
    }
  }

  return (
    <section aria-labelledby="price-history-heading">
      <h3 id="price-history-heading" className="text-lg">
        Price history
      </h3>
      {history.cleared ? <p className="mt-2 text-sm">The price was removed in Property info.</p> : null}
      {history.untracked && history.priceCents !== null ? (
        <div className="mt-2">
          <p className="text-sm">
            The price is now {formatPriceCents(history.priceCents)}. That change has no date on record.
          </p>
          {canEdit && live ? (
            <Button ref={button} type="button" variant="outline" className="mt-2" disabled={saving} aria-describedby={error ? "price-history-error" : undefined} onClick={() => void add()}>
              {saving ? "Adding…" : "Add it to the history"}
            </Button>
          ) : null}
          {error ? (
            <p id="price-history-error" className="mt-1.5 text-sm text-error">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
      {!live ? (
        <p className="mt-2 text-sm text-muted-foreground">Price changes are recorded with a date while the property is Live.</p>
      ) : null}
      {history.changes.length === 0 ? (
        live ? <p className="mt-2 text-sm text-muted-foreground">No price changes recorded yet.</p> : null
      ) : (
        <ul aria-label="Price changes, newest first" className="mt-2 space-y-2">
          {history.changes.map((row) => (
            <li key={row._id} className="text-sm">
              <span className="font-medium">{changeWords(row.fromCents, row.toCents)}</span>
              <span className="block text-muted-foreground sm:inline">
                <span className="hidden sm:inline"> · </span>
                {row.recordedAfterwards ? `Recorded afterwards on ${formatChangedAt(row.at)}` : formatChangedAt(row.at)} · {row.byName ?? "a teammate"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {history.changes.length > 0 ? (
        <Button type="button" variant="outline" className="mt-3" disabled={printing} onClick={() => void download()}>
          {printing ? "Making the PDF…" : "Download the price history (PDF)"}
        </Button>
      ) : null}
      {!canEdit ? <p className="mt-2 text-sm text-muted-foreground">Only people who can edit this property change the price.</p> : null}
    </section>
  );
}
