"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { dayLabel } from "../../../convex/lib/plannedPosts";
import { monthFrom, monthName } from "@/components/dashboard/planned-month";
import { Button } from "@/components/ui/button";
import { useDealDates } from "@/hooks/use-deal-dates";
import { dayOf, dealDate, lateWords } from "@/lib/deal-words";

type Dates = ReturnType<typeof useDealDates>;

/** The last day of a "YYYY-MM" month. */
const lastDay = (month: string) => dayOf(Date.parse(`${monthFrom(month, 1)}-01`) - 1);

/** Every open date of every open deal, a month at a time. Nothing is worked out here: the agent entered each date. */
export function DealDates({ today }: { today: string }) {
  const now = today.slice(0, 7);
  const [month, setMonth] = useState(now);
  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-2">
          <h2 aria-live="polite" className="mr-auto font-display text-xl font-normal">
            {monthName(month)}
          </h2>
          {month === now ? null : (
            <Button type="button" variant="ghost" size="sm" onClick={() => setMonth(now)}>
              This month
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" aria-label="Month before" onClick={() => setMonth(monthFrom(month, -1))}>
            <ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="sm" aria-label="Month after" onClick={() => setMonth(monthFrom(month, 1))}>
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Closing dates, and checklist items not ticked yet, of your open deals. Only dates entered on a deal are here: an item with no
          date is not.
        </p>
      </div>
      {month === now ? <LateBefore key={`late|${now}`} month={now} today={today} /> : null}
      <Month key={month} month={month} today={today} />
    </div>
  );
}

/** Late ones of the months before this one, which have no place in the month below. */
function LateBefore({ month, today }: { month: string; today: string }) {
  const dates = useDealDates({ to: lastDay(monthFrom(month, -1)) });
  if (dates.everything && dates.rows.length === 0) return null;
  return (
    <section aria-labelledby="late-before" className="space-y-3">
      <h3 id="late-before" className="font-display text-lg font-normal">
        Late from earlier months
      </h3>
      {dates.rows.length > 0 ? <Rows label="Late from earlier months" rows={dates.rows} today={today} /> : null}
      <Further dates={dates} way="before" />
    </section>
  );
}

function Month({ month, today }: { month: string; today: string }) {
  const dates = useDealDates({ from: `${month}-01`, to: lastDay(month) });
  const days = [...new Set(dates.rows.map((row) => row.day))];
  if (dates.everything && days.length === 0) {
    return (
      <div role="status" className="space-y-1 py-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">No open dates in {monthName(month)}.</p>
        <p>Add dates on a deal&rsquo;s page: its closing date, and a date on any checklist item.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {days.map((day) => {
        const label = `${dayLabel(day, today)}${day === today ? " (today)" : ""}`;
        return (
          <section key={day} aria-label={label} className="space-y-3">
            <h3 className={`font-display text-lg font-normal ${day === today ? "underline decoration-gold underline-offset-4" : ""}`}>{label}</h3>
            <Rows label={label} rows={dates.rows.filter((row) => row.day === day)} today={today} />
          </section>
        );
      })}
      <Further dates={dates} way="after" />
    </div>
  );
}

/** What is still to come below the dates shown, and the button for it. */
function Further({ dates, way }: { dates: Dates; way: "before" | "after" }) {
  return (
    <>
      {dates.looking ? (
        <p role="status" className="text-sm text-muted-foreground">
          {dates.rows.length > 0 ? "Looking for more dates…" : way === "before" ? "Looking for late dates…" : "Loading dates…"}
        </p>
      ) : dates.more ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <p>
            {dates.reached === null
              ? "None found yet, and not every date has been looked through."
              : `There may be more on ${dealDate(Date.parse(dates.reached))} and ${way} it.`}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={dates.showMore}>
            {way === "before" ? "Show more late dates" : "Show more dates"}
          </Button>
        </div>
      ) : null}
      {dates.moreClosings ? (
        <p className="text-sm text-muted-foreground">There are more closing dates than fit here. Every open deal is under Open, above.</p>
      ) : null}
    </>
  );
}

function Rows({ label, rows, today }: { label: string; rows: Dates["rows"]; today: string }) {
  return (
    <ul aria-label={label} className="divide-y divide-border rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
      {rows.map((row) => {
        const late = lateWords(row, today);
        return (
          <li key={row.key} className="space-y-1 px-5 py-4 sm:px-6">
            <p className="break-words font-medium">{row.title}</p>
            <p className="break-words text-sm text-muted-foreground">
              <Link href={`/dashboard/transactions/${row.transactionId}`} className="text-primary underline-offset-4 hover:underline">
                {row.propertyAddress}
              </Link>
              {` · ${row.contactName}`}
            </p>
            {late ? (
              <p className="flex items-center gap-1.5 text-sm font-medium text-error">
                <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                {late}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
