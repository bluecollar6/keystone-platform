"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import { FileText, Plus } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import Link from "next/link";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import type { FlyerAgent } from "@/lib/flyer-content";
import {
  clearOfferDraft,
  offerDraftsFor,
  readOfferDraft,
  writeOfferDraft,
  type OfferForm,
  type SavedOffer,
} from "@/lib/offer-drafts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { centsForBox, formatCents, formatPercent, parseDollars, parsePercent } from "../../../convex/lib/netSheet";
import {
  CONTINGENCIES,
  CONTINGENCY_LABELS,
  FINANCING,
  FINANCING_LABELS,
  NO_CONTINGENCIES,
  OFFERS_MAX,
  OFFERS_NOT_ADVICE,
  OFFERS_NOT_ADVICE_VIEWER,
  OFFER_LIMITS,
  OFFER_ROW_HEADINGS,
  cleanOffer,
  isRealDate,
  offerRows,
  rowsLeftOff,
  sameOffer,
  type Financing,
  type OfferTerms,
  OFFER_WITHDRAWN,
  OFFERS_AND_NET_SHEET,
  offersForSellerPage,
  type OfferStanding,
} from "../../../convex/lib/offers";

export type OffersProperty = { _id: Id<"properties">; address: string; city?: string; state?: string; zip?: string };

/** The board's "saved" message: remembered when shown, taken away when a later save is refused. */
type SavedToast = { remember: (id: string | number) => void; dismiss: () => void };

type MoneyBox = "price" | "earnest" | "concessions" | "escalationUpTo" | "escalationBy";
/** Every box in the order of the page: the first one wrong gets the focus on a refused save. */
const BOX_ORDER = [
  "label",
  "price",
  "financing",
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
type Box = (typeof BOX_ORDER)[number];
const boxId = (box: Box) => `offer-${box}`;

const money = (cents: number | undefined) => (cents === undefined ? "" : centsForBox(cents));

function formOf(saved: OfferTerms | null, defaultLabel: string): OfferForm {
  return {
    label: saved?.label ?? defaultLabel,
    price: money(saved?.priceCents),
    financing: saved?.financing ?? "",
    financingOther: saved?.financingOther ?? "",
    downIsPercent: saved?.downPaymentPercentHundredths !== undefined,
    down:
      saved?.downPaymentPercentHundredths !== undefined
        ? formatPercent(saved.downPaymentPercentHundredths)
        : money(saved?.downPaymentCents),
    earnest: money(saved?.earnestMoneyCents),
    closingDate: saved?.closingDate ?? "",
    contingencies: { ...NO_CONTINGENCIES, ...saved?.contingencies },
    noContingencies: saved?.noContingencies === true,
    otherContingencies: saved?.otherContingencies ?? "",
    contingencyNotes: saved?.contingencyNotes ?? "",
    concessions: money(saved?.concessionsCents),
    escalationUpTo: money(saved?.escalationUpToCents),
    escalationBy: money(saved?.escalationByCents),
    escalationNotes: saved?.escalationNotes ?? "",
    notes: saved?.notes ?? "",
  };
}

/** Two forms hold the same typing, box by box. */
function sameForm(a: OfferForm, b: OfferForm): boolean {
  const flat = (form: OfferForm) => [
    ...BOX_ORDER.map((box) => form[box]),
    form.downIsPercent,
    form.noContingencies,
    ...CONTINGENCIES.map((name) => form.contingencies[name]),
  ];
  const [left, right] = [flat(a), flat(b)];
  return left.every((value, index) => value === right[index]);
}

/** The boxes read as terms, with what is wrong with each box (by box). */
function readForm(form: OfferForm): { terms: OfferTerms | null; errors: Partial<Record<Box, string>> } {
  const errors: Partial<Record<Box, string>> = {};
  const dollars = (box: MoneyBox | "down"): number | undefined => {
    const typed = form[box].trim();
    if (!typed) return undefined;
    if (/^\$?\s*-/.test(typed)) {
      errors[box] = "Leave off the minus sign.";
      return undefined;
    }
    if (typed.includes("%")) {
      errors[box] = box === "down" ? "For a percent, press % of price." : "Enter an amount in dollars, like 412,345.67.";
      return undefined;
    }
    const read = parseDollars(typed);
    if ("error" in read) errors[box] = read.error;
    return "error" in read ? undefined : read.cents;
  };
  const terms: OfferTerms = { label: form.label.trim(), priceCents: 0, contingencies: { ...form.contingencies } };
  if (!terms.label) errors.label = "Give the offer a name.";
  if (!form.price.trim()) errors.price = "Enter the offer price, like 425,000.";
  else {
    const price = dollars("price");
    if (price === 0) errors.price = "Enter an offer price above $0.";
    else if (price !== undefined) terms.priceCents = price;
  }
  if (form.financing) terms.financing = form.financing;
  if (form.financing === "other" && form.financingOther.trim()) terms.financingOther = form.financingOther;
  if (form.down.trim()) {
    if (form.downIsPercent) {
      const percent = parsePercent(form.down);
      if ("error" in percent) errors.down = percent.error;
      else terms.downPaymentPercentHundredths = percent.hundredths;
    } else {
      const cents = dollars("down");
      if (cents !== undefined) terms.downPaymentCents = cents;
    }
  }
  const earnest = dollars("earnest");
  if (earnest !== undefined) terms.earnestMoneyCents = earnest;
  if (form.closingDate) {
    if (isRealDate(form.closingDate)) terms.closingDate = form.closingDate;
    else errors.closingDate = "Pick a real closing date.";
  }
  for (const box of ["otherContingencies", "contingencyNotes", "escalationNotes", "notes"] as const) {
    if (form[box].trim()) terms[box] = form[box];
  }
  if (form.noContingencies) {
    terms.noContingencies = true;
    terms.contingencies = { ...NO_CONTINGENCIES };
    if (form.otherContingencies.trim()) {
      errors.otherContingencies = "With No contingencies ticked, empty this box or untick No contingencies.";
    }
  }
  const concessions = dollars("concessions");
  if (concessions !== undefined) terms.concessionsCents = concessions;
  const upTo = dollars("escalationUpTo");
  if (upTo !== undefined) terms.escalationUpToCents = upTo;
  const by = dollars("escalationBy");
  if (by !== undefined) terms.escalationByCents = by;
  return { terms: Object.keys(errors).length ? null : cleanOffer(terms), errors };
}

/**
 * "Offer N" with N one more than the offers there are, moving up past a name already taken: never "Offer 1" beside
 * two offers, and never a name given twice.
 */
function nextOfferName(offers: SavedOffer[]): string {
  const taken = new Set(offers.map((offer) => offer.label.trim().toLowerCase()));
  let number = offers.length + 1;
  while (taken.has(`offer ${number}`)) number++;
  return `Offer ${number}`;
}

/** An offer as listed: its terms, and whether it was withdrawn (not a term). */
type ListedOffer = SavedOffer & OfferStanding;

/** "December 8, 2026", on the viewer's own calendar. */
const dayOf = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const errorText = (error: unknown, fallback: string) =>
  (error instanceof Error ? error.message.match(/Uncaught Error: ([^\n]+)/)?.[1]?.trim() : undefined) || fallback;

/**
 * The offers on a property, laid side by side for the seller in the agent's own order. Every term is as entered:
 * nothing is ranked, highlighted, sorted by price or worked out. Viewers can read and download it.
 */
export function OffersSection({
  property,
  sellerName,
  agent,
  canEdit,
}: {
  property: OffersProperty;
  sellerName?: string | null;
  agent?: FlyerAgent | null;
  canEdit: boolean;
}) {
  const offers = useAuthedQuery(api.propertyOffers.list, { propertyId: property._id }) as ListedOffer[] | undefined;
  // Unsaved terms are kept for this person only, so the board waits until it knows who is signed in.
  const { user } = useUser();
  return (
    <section id="offers" aria-labelledby="offers-heading" className="mt-10 scroll-mt-6">
      {/* Focusable so the link at the top of the stage can move the reader here. */}
      <h2 id="offers-heading" tabIndex={-1} className="scroll-mt-24 text-2xl focus:outline-none">
        Offers
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {canEdit
          ? "Enter each offer as it comes in. The sheet lays their terms side by side for the seller."
          : "The offers on this property, side by side."}
      </p>
      {offers === undefined || user === undefined ? (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          Loading the offers…
        </p>
      ) : (
        <OffersBoard
          property={property}
          sellerName={sellerName}
          agent={agent}
          canEdit={canEdit}
          offers={offers}
          userId={user?.id ?? null}
        />
      )}
    </section>
  );
}

function OffersBoard({
  property,
  sellerName,
  agent,
  canEdit,
  offers,
  userId,
}: {
  property: OffersProperty;
  sellerName?: string | null;
  agent?: FlyerAgent | null;
  canEdit: boolean;
  offers: ListedOffer[];
  userId: string | null;
}) {
  const moveOffer = useMutation(api.propertyOffers.move);
  const removeOffer = useMutation(api.propertyOffers.remove);
  // The net sheet, read only to say in the Remove dialog when it uses an offer's figures (one indexed read).
  const netSheet = useAuthedQuery(api.netSheets.get, { propertyId: property._id });
  const withdrawOffer = useMutation(api.propertyOffers.withdraw);
  const showOffer = useMutation(api.propertyOffers.showOnSellerPage);
  const draftKey = canEdit && userId ? userId : null;
  /** "new", an offer's id, or null: one offer is edited at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  const [editorChanged, setEditorChanged] = useState(false);
  const [removing, setRemoving] = useState<ListedOffer | null>(null);
  /** Terms moved from an offer removed elsewhere into a new one. */
  const [carried, setCarried] = useState<OfferForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const savedToastId = useRef<string | number | null>(null);
  const savedToast: SavedToast = {
    remember: (id) => {
      savedToastId.current = id;
    },
    dismiss: () => {
      if (savedToastId.current !== null) toast.dismiss(savedToastId.current);
    },
  };

  // Unsaved terms left in this tab come back: the first time this person may edit here, open the offer they were
  // changing. A kept draft for an offer deleted since is dropped.
  const [draftsRead, setDraftsRead] = useState<string | null>(null);
  if (draftKey && draftsRead !== draftKey) {
    setDraftsRead(draftKey);
    const kept = offerDraftsFor(draftKey, property._id);
    const open = kept.find((id) => id === "new" || offers.some((offer) => offer._id === id));
    if (open && editing === null) setEditing(open);
  }
  // Drafts for offers deleted since are dropped once, after rendering: dropping one tells the page around this one.
  const swept = useRef<string | null>(null);
  useEffect(() => {
    if (!draftKey || swept.current === draftKey) return;
    swept.current = draftKey;
    for (const id of offerDraftsFor(draftKey, property._id)) {
      if (id !== "new" && !offers.some((offer) => offer._id === id)) clearOfferDraft(draftKey, property._id, id);
    }
  }, [draftKey, offers, property._id]);

  const address = [property.address, property.city, [property.state, property.zip].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const editedOffer = editing && editing !== "new" ? (offers.find((offer) => offer._id === editing) ?? null) : null;
  const goneElsewhere = editing !== null && editing !== "new" && editedOffer === null;
  const close = () => {
    setEditing(null);
    setEditorChanged(false);
    setCarried(null);
  };

  async function move(offer: ListedOffer, direction: "earlier" | "later") {
    setBusy(true);
    try {
      await moveOffer({ id: offer._id as Id<"propertyOffers">, direction });
    } catch (error) {
      toast.error(errorText(error, "The offer could not be moved. Try again."));
    } finally {
      setBusy(false);
    }
  }

  /** Withdrawn, or not: the offer stays on file either way. */
  async function withdraw(offer: ListedOffer, withdrawn: boolean) {
    setBusy(true);
    try {
      await withdrawOffer({ id: offer._id as Id<"propertyOffers">, withdrawn });
      toast.success(withdrawn ? OFFER_WITHDRAWN.marked(offer.label) : OFFER_WITHDRAWN.unmarked(offer.label));
    } catch (error) {
      toast.error(errorText(error, "The offer could not be changed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  /** A withdrawn offer on the seller's page, or off it. */
  async function showOnPage(offer: ListedOffer, on: boolean) {
    setBusy(true);
    try {
      await showOffer({ id: offer._id as Id<"propertyOffers">, on });
    } catch (error) {
      toast.error(errorText(error, "The offer could not be changed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await removeOffer({ id: removing._id as Id<"propertyOffers"> });
      if (draftKey) clearOfferDraft(draftKey, property._id, removing._id);
      toast.success(`${removing.label} removed.`);
      setRemoving(null);
    } catch (error) {
      toast.error(errorText(error, "The offer could not be removed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  // The seller's page: every offer not withdrawn, and a withdrawn one only when ticked back on.
  const sellerPage = offersForSellerPage(offers, dayOf);
  /** Whether the net sheet's price or its concessions came from this offer. */
  const sheetUses = (id: string) => netSheet?.priceFrom?.offerId === id || netSheet?.concessionsFrom?.offerId === id;

  async function download() {
    if (!sellerPage.offers.length) return;
    setPrinting(true);
    try {
      const { downloadOffersPdf } = await import("@/components/dashboard/property-offers-pdf");
      await downloadOffersPdf({ address, sellerName, offers: sellerPage.offers, agent, preparedOn: new Date() });
    } catch {
      toast.error("The PDF could not be made. Try again.");
    } finally {
      setPrinting(false);
    }
  }

  const columns = offers.map((offer) => offerRows(offer));
  // Phone-width touch size; the usual small size from sm up.
  const small = "min-h-11 sm:min-h-9";
  // From sm up the offers are columns (left, right); on a phone they are cards (up, down). Never "earlier" or
  // "later", which read as moving a date.
  // Withdrawn, in words: under the offer's name, and for an editor the tick that puts it back on the seller's page.
  const standing = (offer: ListedOffer) =>
    !offer.withdrawnAt && offer.backIn ? (
      // A private note for the team: the seller's page never says it.
      <p className="mt-1 text-sm font-normal text-muted-foreground">{OFFER_WITHDRAWN.backIn(dayOf(offer.backIn.withdrawnAt), dayOf(offer.backIn.backAt))}</p>
    ) : offer.withdrawnAt ? (
      <div className="mt-1 text-sm font-normal">
        <p>{OFFER_WITHDRAWN.on(dayOf(offer.withdrawnAt))}</p>
        {canEdit ? (
          <label className="mt-1 flex min-h-11 items-center gap-2 sm:min-h-9">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={Boolean(offer.onSellerPage)}
              disabled={busy}
              aria-label={OFFER_WITHDRAWN.tickFor(offer.label)}
              onChange={(e) => void showOnPage(offer, e.target.checked)}
            />
            <span>{OFFER_WITHDRAWN.tick}</span>
          </label>
        ) : null}
        {/* Once on the seller's page: exactly how it is headed there, so nobody reads its price as live. */}
        {offer.onSellerPage ? (
          <p className="text-muted-foreground">
            {(canEdit ? OFFER_WITHDRAWN.headed : OFFER_WITHDRAWN.headedViewer)(OFFER_WITHDRAWN.printed(offer.label, dayOf(offer.withdrawnAt)))}
          </p>
        ) : canEdit ? null : (
          <p className="text-muted-foreground">Not on the seller&apos;s page.</p>
        )}
      </div>
    ) : null;
  const actions = (offer: ListedOffer, index: number, layout: "columns" | "cards") =>
    canEdit ? (
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={small}
          disabled={editing !== null}
          aria-label={`Edit ${offer.label}`}
          onClick={() => setEditing(offer._id)}
        >
          Edit
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={small}
          disabled={busy || index === 0}
          aria-label={`Move ${offer.label} ${layout === "columns" ? "left" : "up"}`}
          onClick={() => void move(offer, "earlier")}
        >
          {layout === "columns" ? "Move left" : "Move up"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={small}
          disabled={busy || index === offers.length - 1}
          aria-label={`Move ${offer.label} ${layout === "columns" ? "right" : "down"}`}
          onClick={() => void move(offer, "later")}
        >
          {layout === "columns" ? "Move right" : "Move down"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={small}
          disabled={busy || editing === offer._id}
          aria-label={offer.withdrawnAt ? OFFER_WITHDRAWN.unmarkFor(offer.label) : OFFER_WITHDRAWN.markFor(offer.label)}
          onClick={() => void withdraw(offer, !offer.withdrawnAt)}
        >
          {offer.withdrawnAt ? OFFER_WITHDRAWN.unmark : OFFER_WITHDRAWN.mark}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={small}
          disabled={busy || editing === offer._id}
          aria-label={`Remove ${offer.label}`}
          onClick={() => setRemoving(offer)}
        >
          Remove
        </Button>
      </div>
    ) : null;

  return (
    <div className="mt-6">
      {editing !== null ? (
        <OfferEditor
          key={editing}
          property={property}
          offerId={editing}
          saved={editedOffer}
          gone={goneElsewhere}
          withdrawn={Boolean(editedOffer?.withdrawnAt)}
          full={offers.length >= OFFERS_MAX}
          startLabel={nextOfferName(offers)}
          start={editing === "new" ? carried : null}
          draftKey={draftKey}
          savedToast={savedToast}
          onChanged={setEditorChanged}
          onClose={close}
          onAddAsNew={(form) => {
            // The removed offer's terms become a new one: its kept draft moves with them.
            if (draftKey) clearOfferDraft(draftKey, property._id, editing);
            setCarried(form);
            setEditing("new");
          }}
        />
      ) : null}

      {offers.length === 0 ? (
        <p className={`${editing ? "mt-8" : ""} text-sm text-muted-foreground`}>No offers yet.</p>
      ) : (
        <div className={editing ? "mt-10" : ""}>
          {/* Wider screens: one column per offer, in the agent's order; every cell the same type and weight. */}
          <div className="hidden sm:block">
            <Table aria-label="Offers side by side">
              <TableHeader className="bg-linen">
                <TableRow>
                  <TableHead scope="col" className="w-44">
                    <span className="sr-only">Term</span>
                  </TableHead>
                  {offers.map((offer) => (
                    <TableHead key={offer._id} scope="col" className="h-auto whitespace-normal py-2 align-bottom font-medium text-foreground">
                      {offer.label}
                      {standing(offer)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {OFFER_ROW_HEADINGS.map((heading, row) => (
                  <TableRow key={heading}>
                    <TableHead scope="row" className="whitespace-normal align-top font-normal text-muted-foreground">
                      {heading}
                    </TableHead>
                    {columns.map((column, at) => (
                      <TableCell key={offers[at]._id} className="whitespace-pre-line align-top tabular-nums">
                        {column[row].value}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {canEdit ? (
                  <TableRow>
                    <TableHead scope="row" className="font-normal">
                      <span className="sr-only">Change</span>
                    </TableHead>
                    {offers.map((offer, index) => (
                      <TableCell key={offer._id} className="align-top">
                        {actions(offer, index, "columns")}
                      </TableCell>
                    ))}
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
          {/* A phone: one card per offer, in the same order. */}
          <ol className="space-y-4 sm:hidden" aria-label="Offers, one by one">
            {offers.map((offer, index) => (
              <li key={offer._id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/[0.07]">
                <h3 className="font-medium">{offer.label}</h3>
                {standing(offer)}
                <dl className="mt-3 space-y-2 text-sm">
                  {columns[index].map(({ heading, value }) => (
                    <div key={heading}>
                      <dt className="text-muted-foreground">{heading}</dt>
                      <dd className="whitespace-pre-line tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3">{actions(offer, index, "cards")}</div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="mt-6 text-sm">{canEdit ? OFFERS_NOT_ADVICE : OFFERS_NOT_ADVICE_VIEWER}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            disabled={editing !== null || offers.length >= OFFERS_MAX}
            onClick={() => setEditing("new")}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add an offer
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={printing || sellerPage.offers.length === 0 || editorChanged}
          onClick={() => void download()}
        >
          <FileText className="h-4 w-4" strokeWidth={1.5} />
          {printing ? "Making the PDF…" : "Download PDF"}
        </Button>
      </div>
      {offers.length >= OFFERS_MAX ? (
        <p className="mt-2 text-sm text-muted-foreground">A property holds up to {OFFERS_MAX} offers. Remove one to add another.</p>
      ) : null}
      {offers.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {canEdit ? "Add an offer to make the PDF." : "There are no offers on this property yet."}
        </p>
      ) : sellerPage.offers.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{canEdit ? OFFER_WITHDRAWN.allOut : OFFER_WITHDRAWN.allOutViewer}</p>
      ) : editorChanged ? (
        <p className="mt-2 text-sm text-muted-foreground">Save first: the PDF shows the saved offers.</p>
      ) : null}
      {sellerPage.offers.length > 0 && sellerPage.leftOut > 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {canEdit ? OFFER_WITHDRAWN.leftOut(sellerPage.leftOut) : OFFER_WITHDRAWN.leftOutViewer(sellerPage.leftOut)}
        </p>
      ) : null}
      {sellerPage.offers.length > 0 && rowsLeftOff(sellerPage.offers).length > 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Rows with nothing entered are left off the PDF.</p>
      ) : null}
      {offers.length > 0 ? (
        <p className="mt-4 text-sm">
          {OFFERS_AND_NET_SHEET.before}
          <Link href={`/dashboard/properties/${property._id}?show=netSheet`} className="font-medium text-primary underline-offset-4 hover:underline">
            {OFFERS_AND_NET_SHEET.link}
          </Link>
          {OFFERS_AND_NET_SHEET.after}
        </p>
      ) : null}

      <AlertDialog open={removing !== null} onOpenChange={(open) => (busy || open ? undefined : setRemoving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its terms are deleted from this property. This cannot be undone.
              {removing?.withdrawnAt
                ? null
                : offers.length >= OFFERS_MAX
                  ? ` ${OFFER_WITHDRAWN.stillCounts(OFFERS_MAX)}`
                  : ` ${OFFER_WITHDRAWN.removeInstead}`}
              {removing && sheetUses(removing._id) ? ` ${OFFERS_AND_NET_SHEET.usedBySheet}` : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void confirmRemove()}>
              {busy ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function OfferEditor({
  property,
  offerId,
  saved,
  gone,
  withdrawn,
  full,
  startLabel,
  start,
  draftKey,
  savedToast,
  onChanged,
  onClose,
  onAddAsNew,
}: {
  property: OffersProperty;
  /** "new" for an offer not saved yet. */
  offerId: string;
  saved: SavedOffer | null;
  /** The offer being changed was removed somewhere else: its terms stay on screen but cannot be saved to it. */
  gone: boolean;
  /** The offer being changed is marked withdrawn (it stays so when its terms are saved). */
  withdrawn: boolean;
  /** The property holds the most offers it can: nothing can be added as a new one. */
  full: boolean;
  /** The name a new offer starts with. */
  startLabel: string;
  /** Terms to start a new offer from, carried over from an offer removed elsewhere. */
  start: OfferForm | null;
  draftKey: string | null;
  savedToast: SavedToast;
  onChanged: (changed: boolean) => void;
  onClose: () => void;
  onAddAsNew: (form: OfferForm) => void;
}) {
  const addOffer = useMutation(api.propertyOffers.add);
  const updateOffer = useMutation(api.propertyOffers.update);
  const isNew = offerId === "new";
  // A new offer's name is fixed when the editor opens: offers added or removed meanwhile do not make it "changed".
  const [defaultLabel] = useState(startLabel);
  // Terms carried over come first, then unsaved terms kept in this tab.
  const [draft] = useState(() => (start ? null : draftKey ? readOfferDraft(draftKey, property._id, offerId) : null));
  const [form, setForm] = useState<OfferForm>(() => start ?? draft?.form ?? formOf(saved, defaultLabel));
  // The saved copy the boxes were filled from, and the newest saved copy this screen has been told about.
  const [loaded, setLoaded] = useState<SavedOffer | null>(draft ? draft.loaded : saved);
  const [seen, setSeen] = useState<number | null>(saved?.updatedAt ?? null);
  const [checked, setChecked] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<Box>>(() => new Set());
  const [saving, setSaving] = useState(false);
  // A date box left half filled holds no value the page can see; the browser says it cannot read it.
  const [dateUnreadable, setDateUnreadable] = useState(false);
  /** A small dollar down payment at Save: asked once whether it is meant, or a percent. */
  const [askDown, setAskDown] = useState<{ amount: string; typed: string } | null>(null);

  const read = readForm(form);
  // "20" in the dollars box on a $455,000 offer is almost surely 20 percent: say what it reads as, and how to give a
  // percent. Nothing is refused.
  const downHint = (() => {
    if (form.downIsPercent || !form.down.trim()) return null;
    const down = parseDollars(form.down);
    const price = parseDollars(form.price);
    if ("error" in down || "error" in price || down.cents <= 0 || down.cents > 10_000 || price.cents <= 0) return null;
    const typed = form.down.trim().replace(/^\$\s*/, "");
    return `A down payment of ${formatCents(down.cents)}. For ${typed} percent, press % of price.`;
  })();
  const errors = dateUnreadable ? { ...read.errors, closingDate: "Pick a real closing date." } : read.errors;
  const terms = dateUnreadable ? null : read.terms;
  const fill = (copy: SavedOffer | null) => {
    setForm(formOf(copy, defaultLabel));
    setLoaded(copy);
    setChecked(false);
    setTouched(new Set());
    setDateUnreadable(false);
  };
  // Saved again elsewhere: with no edits since the boxes were filled, show the new copy; with edits, keep them and
  // say so. Adjusted while rendering, not in an effect.
  const savedAt = saved?.updatedAt ?? null;
  if (!isNew && !gone && savedAt !== seen) {
    setSeen(savedAt);
    if (terms && saved && sameOffer(terms, saved)) setLoaded(saved);
    else if (sameForm(form, formOf(loaded, defaultLabel))) fill(saved);
  }
  const savedElsewhere = !isNew && !gone && (loaded?.updatedAt ?? null) !== savedAt;
  const changed = isNew ? !sameForm(form, formOf(null, defaultLabel)) : !(terms && saved && sameOffer(terms, saved));
  const shown = (box: Box) => (checked || touched.has(box) ? errors[box] : undefined);
  const touch = (box: Box) => setTouched((current) => (current.has(box) ? current : new Set([...current, box])));
  const set = <K extends keyof OfferForm>(field: K, value: OfferForm[K]) => setForm((current) => ({ ...current, [field]: value }));

  useEffect(() => onChanged(changed), [changed, onChanged]);
  // Keep the unsaved terms in this tab; forget them once nothing differs from what is saved.
  useEffect(() => {
    if (!draftKey) return;
    if (changed) writeOfferDraft(draftKey, property._id, offerId, { form, loaded });
    else clearOfferDraft(draftKey, property._id, offerId);
  }, [draftKey, property._id, offerId, changed, form, loaded]);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  // Opened: the first box takes the focus, so typing can start at once.
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: false }), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setChecked(true);
    const bad = BOX_ORDER.find((box) => errors[box]);
    if (bad || !terms) {
      savedToast.dismiss();
      toast.error("Some boxes need fixing. Each one says what is wrong under it.");
      const box = bad ? document.getElementById(boxId(bad)) : null;
      box?.focus({ preventScroll: true });
      box?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    // "$25" on a $605,000 offer is almost surely 25 percent. Asked once, unless this offer was saved with this very
    // amount: then the answer was kept.
    const downCents = terms.downPaymentCents;
    if (downHint && downCents !== undefined && !(saved && saved.downPaymentCents === downCents)) {
      setAskDown({ amount: formatCents(downCents), typed: form.down.trim().replace(/^\$\s*/, "") });
      return;
    }
    await save(terms);
  }

  async function save(terms: OfferTerms) {
    setSaving(true);
    try {
      if (isNew) await addOffer({ propertyId: property._id, terms });
      else await updateOffer({ id: offerId as Id<"propertyOffers">, terms, basedOn: savedAt ?? 0 });
      if (draftKey) clearOfferDraft(draftKey, property._id, offerId);
      savedToast.remember(toast.success(isNew ? "Offer added." : "Offer saved."));
      onChanged(false);
      onClose();
    } catch (error) {
      savedToast.dismiss();
      toast.error(errorText(error, "The offer could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  /** "Make it 25%": the number as typed becomes a percent of the price, and the offer is saved. */
  async function makePercent(typed: string) {
    const next = { ...form, downIsPercent: true, down: typed };
    setForm(next);
    const read = readForm(next);
    if (read.terms) await save(read.terms);
  }

  function closeEditor() {
    if (draftKey) clearOfferDraft(draftKey, property._id, offerId);
    onChanged(false);
    onClose();
  }

  const error = (box: Box) =>
    shown(box) ? (
      <p id={`${boxId(box)}-error`} className="mt-1.5 text-sm text-error">
        {shown(box)}
      </p>
    ) : null;
  const describedBy = (box: Box, help = true) =>
    [help ? `${boxId(box)}-help` : "", shown(box) ? `${boxId(box)}-error` : ""].filter(Boolean).join(" ") || undefined;
  const help = (box: Box, words: string) => (
    <p id={`${boxId(box)}-help`} className="mt-1.5 text-sm text-muted-foreground">
      {words}
    </p>
  );
  const textBox = (box: Box, label: string, words: string, extra: { maxLength?: number; money?: boolean } = {}) => (
    <div className="min-w-0">
      <Label htmlFor={boxId(box)}>{label}</Label>
      <Input
        id={boxId(box)}
        className={`mt-1.5 ${extra.money ? "tabular-nums" : ""}`}
        inputMode={extra.money ? "decimal" : undefined}
        maxLength={extra.maxLength ?? 20}
        value={form[box] as string}
        aria-invalid={Boolean(shown(box)) || undefined}
        aria-describedby={describedBy(box)}
        onChange={(e) => set(box, e.target.value as never)}
        onBlur={() => touch(box)}
      />
      {help(box, words)}
      {error(box)}
    </div>
  );

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby="offer-editor-heading"
      className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7"
    >
      <h3 id="offer-editor-heading" className="font-display text-lg">
        {isNew ? "A new offer" : `Changing ${saved?.label ?? loaded?.label ?? "the offer"}`}
      </h3>
      {withdrawn ? <p className="mt-1 text-sm">{OFFER_WITHDRAWN.editing}</p> : null}
      {gone ? (
        <div role="status" className="mt-4 rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
          <p>This offer was removed somewhere else, so it cannot be saved here. Your terms are still below.</p>
          {full ? (
            <p className="mt-1">This property already holds {OFFERS_MAX} offers, so these terms cannot be added as a new one.</p>
          ) : (
            <Button type="button" variant="link" className="mt-1 h-auto p-0 text-warning" onClick={() => onAddAsNew(form)}>
              Add these terms as a new offer
            </Button>
          )}
        </div>
      ) : null}
      {savedElsewhere ? (
        <div role="status" className="mt-4 rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
          <p>This offer was saved again somewhere else while you were changing it. Saving here replaces those terms with yours.</p>
          <Button type="button" variant="link" className="mt-1 h-auto p-0 text-warning" onClick={() => fill(saved)}>
            Show the saved terms instead
          </Button>
        </div>
      ) : null}

      {/* Nothing can be typed while the save is on its way, so nothing typed is lost when the editor closes. */}
      <fieldset disabled={saving} className="min-w-0">
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div className="min-w-0">
          <Label htmlFor={boxId("label")}>Offer name</Label>
          <Input
            ref={first}
            id={boxId("label")}
            className="mt-1.5"
            maxLength={OFFER_LIMITS.label}
            value={form.label}
            aria-invalid={Boolean(shown("label")) || undefined}
            aria-describedby={describedBy("label")}
            onChange={(e) => set("label", e.target.value)}
            onBlur={() => touch("label")}
          />
          {help("label", "Like Offer 1 or the buyer's name.")}
          {error("label")}
        </div>
        {textBox("price", "Offer price", "In dollars, like 425,000.", { money: true })}

        <div className="min-w-0">
          <Label htmlFor={boxId("financing")}>Financing</Label>
          <NativeSelect
            id={boxId("financing")}
            className="mt-1.5"
            value={form.financing}
            aria-describedby={describedBy("financing", false)}
            onChange={(e) => set("financing", e.target.value as "" | Financing)}
          >
            <option value="">Not entered</option>
            {FINANCING.map((kind) => (
              <option key={kind} value={kind}>
                {FINANCING_LABELS[kind]}
              </option>
            ))}
          </NativeSelect>
          {form.financing === "other" ? (
            <div className="mt-3">
              <Label htmlFor={boxId("financingOther")}>Other financing</Label>
              <Input
                id={boxId("financingOther")}
                className="mt-1.5"
                maxLength={OFFER_LIMITS.financingOther}
                value={form.financingOther}
                aria-describedby={describedBy("financingOther")}
                onChange={(e) => set("financingOther", e.target.value)}
                onBlur={() => touch("financingOther")}
              />
              {help("financingOther", "Like Seller financing.")}
            </div>
          ) : null}
        </div>

        <div className="min-w-0">
          <Label htmlFor={boxId("down")}>{form.downIsPercent ? "Down payment, percent of the price" : "Down payment, in dollars"}</Label>
          <Input
            id={boxId("down")}
            className="mt-1.5 tabular-nums"
            inputMode="decimal"
            maxLength={20}
            value={form.down}
            aria-invalid={Boolean(shown("down")) || undefined}
            aria-describedby={[describedBy("down"), downHint ? `${boxId("down")}-hint` : ""].filter(Boolean).join(" ") || undefined}
            onChange={(e) => set("down", e.target.value)}
            onBlur={() => touch("down")}
          />
          {help("down", form.downIsPercent ? "As the offer states it, like 20." : "As the offer states it, like 85,000.")}
          {downHint ? (
            <p id={`${boxId("down")}-hint`} className="mt-1.5 text-sm text-muted-foreground">
              {downHint}
            </p>
          ) : null}
          {error("down")}
          {/* Joined pressable buttons, as the flyer's size pickers; 44 px tall to the finger on a phone. */}
          <div role="group" aria-label="How the down payment is entered" className="mt-2 inline-flex overflow-hidden rounded-md border border-input bg-paper">
            {([false, true] as const).map((percent) => (
              <button
                key={String(percent)}
                type="button"
                aria-pressed={form.downIsPercent === percent}
                onClick={() => set("downIsPercent", percent)}
                className={`min-h-11 border-r border-input px-3 text-sm transition-colors last:border-r-0 sm:min-h-8 ${
                  form.downIsPercent === percent ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                {percent ? "% of price" : "Amount"}
              </button>
            ))}
          </div>
        </div>
        {textBox("earnest", "Earnest money deposit", "In dollars, like 10,000.", { money: true })}

        <div className="min-w-0">
          <Label htmlFor={boxId("closingDate")}>Closing date</Label>
          <Input
            id={boxId("closingDate")}
            type="date"
            className="mt-1.5"
            value={form.closingDate}
            aria-invalid={Boolean(shown("closingDate")) || undefined}
            aria-describedby={describedBy("closingDate")}
            onChange={(e) => {
              setDateUnreadable(e.target.validity?.badInput === true);
              set("closingDate", e.target.value);
            }}
            onBlur={(e) => {
              setDateUnreadable(e.target.validity?.badInput === true);
              touch("closingDate");
            }}
          />
          {help("closingDate", "The date written in the offer.")}
          {error("closingDate")}
        </div>
        {textBox("concessions", "Seller concessions", "In dollars, like 5,000.", { money: true })}
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Contingencies</legend>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {CONTINGENCIES.map((name) => (
            <label
              key={name}
              className={`flex min-h-11 items-center gap-2 text-sm sm:min-h-8 ${form.noContingencies ? "text-muted-foreground" : ""}`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0"
                checked={form.contingencies[name]}
                disabled={form.noContingencies}
                onChange={(e) => set("contingencies", { ...form.contingencies, [name]: e.target.checked })}
              />
              {CONTINGENCY_LABELS[name]}
            </label>
          ))}
          {/* A cash offer's plain fact, printed "None": not the same as leaving the ticks empty. */}
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
            <input
              type="checkbox"
              className="h-4 w-4 shrink-0"
              checked={form.noContingencies}
              onChange={(e) => {
                const none = e.target.checked;
                setForm((current) => ({
                  ...current,
                  noContingencies: none,
                  contingencies: none ? { ...NO_CONTINGENCIES } : current.contingencies,
                }));
              }}
            />
            No contingencies
          </label>
        </div>
      </fieldset>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        {textBox("otherContingencies", "Other contingencies", "Any not ticked above, as the offer states them.", {
          maxLength: OFFER_LIMITS.otherContingencies,
        })}
        <div className="min-w-0">
          <Label htmlFor={boxId("contingencyNotes")}>Contingency periods and notes</Label>
          <Textarea
            id={boxId("contingencyNotes")}
            className="mt-1.5 min-h-20"
            maxLength={OFFER_LIMITS.contingencyNotes}
            value={form.contingencyNotes}
            aria-describedby={describedBy("contingencyNotes")}
            onChange={(e) => set("contingencyNotes", e.target.value)}
          />
          {help("contingencyNotes", "As the offer states them, like Inspection 10 days.")}
        </div>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        {textBox("escalationUpTo", "Escalation, up to", "In dollars, like 450,000. Leave empty if there is none.", { money: true })}
        {textBox("escalationBy", "Escalation, in steps of", "In dollars, like 1,000.", { money: true })}
      </div>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {textBox("escalationNotes", "Escalation notes", "As the offer states them.", { maxLength: OFFER_LIMITS.escalationNotes })}
        <div className="min-w-0">
          <Label htmlFor={boxId("notes")}>Notes</Label>
          <Textarea
            id={boxId("notes")}
            className="mt-1.5 min-h-20"
            maxLength={OFFER_LIMITS.notes}
            value={form.notes}
            aria-describedby={describedBy("notes")}
            onChange={(e) => set("notes", e.target.value)}
          />
          {help("notes", "Printed on the sheet for the seller.")}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving || gone || (!changed && !isNew)}>
          {saving ? "Saving…" : isNew ? "Add this offer" : "Save"}
        </Button>
        <Button type="button" variant="ghost" disabled={saving} onClick={closeEditor}>
          {changed ? "Close without saving" : "Close"}
        </Button>
      </div>
      </fieldset>
      {changed ? <p className="mt-2 text-sm">These terms are not saved yet.</p> : null}

      <AlertDialog open={askDown !== null} onOpenChange={(open) => (open ? undefined : setAskDown(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>The down payment is {askDown?.amount}.</AlertDialogTitle>
            <AlertDialogDescription>Is that right, or did you mean {askDown?.typed} percent of the price?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                setAskDown(null);
                if (terms) void save(terms);
              }}
            >
              Keep {askDown?.amount}
            </AlertDialogAction>
            <AlertDialogAction
              onClick={() => {
                const typed = askDown?.typed ?? "";
                setAskDown(null);
                void makePercent(typed);
              }}
            >
              Make it {askDown?.typed}%
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
