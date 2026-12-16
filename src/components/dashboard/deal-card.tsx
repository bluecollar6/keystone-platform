import type { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import type { DealRow } from "@/hooks/use-deal-pages";
import { localToday } from "@/hooks/use-local-today";
import { closingWords, dayOf, dealDate, dealPrice } from "@/lib/deal-words";
import { isOpenDeal } from "../../../convex/lib/deals";

/** One deal in a list: on the Deals page and on its client's page. `about` is the line under the address. */
export function DealCard({ deal, today, about, children }: { deal: DealRow; today: string; about: string; children?: ReactNode }) {
  const closing = closingWords(deal, today);
  // A deal closed on another day than its closing date says that date too, after the day it closed.
  const planned =
    deal.closedAt !== undefined && deal.status === "closed" && deal.closingDate !== undefined && localToday(new Date(deal.closedAt)) !== dayOf(deal.closingDate)
      ? deal.closingDate
      : undefined;
  return (
    <li className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
      <div className="flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="break-words font-display text-lg font-normal">
            <Link href={`/dashboard/transactions/${deal._id}`} className="text-primary hover:underline">
              {deal.propertyAddress}
            </Link>
          </h3>
          <p className="mt-1 break-words text-sm text-muted-foreground">{about}</p>
        </div>
        {deal.price === undefined ? null : (
          <p className="shrink-0 font-display text-xl tabular-nums text-primary">{dealPrice(deal.price)}</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
        <span className={closing.passed ? "font-medium text-error" : ""}>{closing.text}</span>
        {planned === undefined ? null : <span>Had been planned for {dealDate(planned)}</span>}
        <span>
          {deal.total === 0
            ? "No checklist items"
            : // A finished deal's list is not work still to do: it says what was ticked.
              `${deal.done} of ${deal.total} checklist items ${isOpenDeal(deal.status) ? "done" : "were ticked"}`}
        </span>
        {deal.late > 0 ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-error">
            <AlertCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {deal.late} late
          </span>
        ) : deal.nextDue !== undefined ? (
          <span>Next date: {dealDate(deal.nextDue)}</span>
        ) : null}
      </div>
      {children}
    </li>
  );
}
