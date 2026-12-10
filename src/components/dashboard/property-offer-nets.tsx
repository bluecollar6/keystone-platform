"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import type { FlyerAgent } from "@/lib/flyer-content";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OfferNow } from "../../../convex/lib/netSheet";
import { OFFER_NETS, offerNets, offerNetsWords, type OfferNetsSheet } from "../../../convex/lib/offerNets";

const dayOf = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/**
 * What the seller nets from each standing offer, side by side, from the SAVED net sheet's costs (lib/offerNets).
 * Read-only: nothing in it can be pressed but its PDF, nothing is ranked or recommended. Past four offers the
 * columns scroll sideways, as on Offers; a phone shows one card per offer. Shown once a sheet is saved and there is
 * a standing offer.
 */
export function OfferNetsBlock({
  saved,
  offers,
  changed,
  address,
  sellerName,
  agent,
}: {
  saved: OfferNetsSheet | null;
  offers: OfferNow[] | undefined;
  /** The net sheet has figures not saved yet: the block still shows the saved sheet, and says so. */
  changed: boolean;
  address: string;
  sellerName?: string | null;
  agent?: FlyerAgent | null;
}) {
  const [printing, setPrinting] = useState(false);
  if (!saved || offers === undefined) return null;
  const nets = offerNets(saved, offers);
  if (nets.columns.length === 0) return null;
  const words = offerNetsWords(nets, dayOf);
  const wide = words.columns.length > 4;

  async function download() {
    setPrinting(true);
    try {
      const { downloadOfferNetsPdf } = await import("@/components/dashboard/property-net-sheet-pdf");
      await downloadOfferNetsPdf({ address, sellerName, agent, preparedOn: new Date(), words });
    } catch {
      toast.error("The PDF could not be made. Try again.");
    } finally {
      setPrinting(false);
    }
  }

  return (
    <section aria-labelledby="offer-nets-heading" className="mt-10 border-t pt-8">
      <h3 id="offer-nets-heading" className="text-xl">
        {OFFER_NETS.title}
      </h3>
      {words.notes.map((note) => (
        <p key={note} className="mt-2 text-sm text-muted-foreground">
          {note}
        </p>
      ))}

      {/* Wider screens: one column per offer, in the agent's order; past four, the table scrolls sideways. */}
      <div
        // Past four it scrolls, so the keyboard can reach it and a screen reader can name it. The shared table's own
        // scroller is switched off here, or this one would have nothing to scroll.
        {...(wide ? { tabIndex: 0, role: "region", "aria-label": `${OFFER_NETS.title}, scrolls sideways` } : {})}
        className={`mt-5 hidden sm:block ${wide ? "overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&>[data-slot=table-container]]:overflow-visible" : ""}`}
      >
        <Table aria-label={OFFER_NETS.title} style={wide ? { minWidth: `${12 + words.columns.length * 11}rem` } : undefined}>
          <TableHeader className="bg-linen">
            <TableRow>
              <TableHead scope="col" className="w-48">
                <span className="sr-only">Figure</span>
              </TableHead>
              {words.columns.map((column) => (
                <TableHead key={column.offerId} scope="col" className="h-auto whitespace-normal py-2 align-bottom font-medium text-foreground [overflow-wrap:anywhere]">
                  {column.label}
                  <span className="block text-xs font-normal text-muted-foreground">{column.asOf}</span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {OFFER_NETS.rows.map((heading, row) => (
              <TableRow key={heading}>
                <TableHead scope="row" className="whitespace-normal align-top font-normal text-muted-foreground">
                  {heading}
                </TableHead>
                {words.columns.map((column) => (
                  <TableCell key={column.offerId} className={`align-top tabular-nums ${row === OFFER_NETS.rows.length - 1 ? "font-medium" : ""}`}>
                    {column.cells[row]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {words.columns.some((column) => column.note) ? (
              <TableRow>
                <TableHead scope="row" className="font-normal">
                  <span className="sr-only">Note</span>
                </TableHead>
                {words.columns.map((column) => (
                  <TableCell key={column.offerId} className="whitespace-normal align-top text-xs text-muted-foreground">
                    {column.note}
                  </TableCell>
                ))}
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      {/* A phone: one card per offer, in the same order. */}
      <ol className="mt-5 space-y-4 sm:hidden" aria-label={`${OFFER_NETS.title}, one by one`}>
        {words.columns.map((column) => (
          <li key={column.offerId} className="rounded-xl bg-card p-4 ring-1 ring-foreground/[0.07]">
            <h4 className="break-words font-medium">{column.label}</h4>
            <p className="text-xs text-muted-foreground">{column.asOf}</p>
            <dl className="mt-3 space-y-2 text-sm">
              {OFFER_NETS.rows.map((heading, row) => (
                <div key={heading}>
                  <dt className="text-muted-foreground">{heading}</dt>
                  <dd className="tabular-nums">{column.cells[row]}</dd>
                </div>
              ))}
            </dl>
            {column.note ? <p className="mt-2 text-xs text-muted-foreground">{column.note}</p> : null}
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={printing || changed} onClick={() => void download()}>
          <FileText className="h-4 w-4" strokeWidth={1.5} />
          {printing ? "Making the PDF…" : "Download PDF of the nets"}
        </Button>
      </div>
      {changed ? <p className="mt-2 text-sm text-muted-foreground">{OFFER_NETS.saveFirst}</p> : null}
    </section>
  );
}
