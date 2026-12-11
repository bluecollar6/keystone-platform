"use client";

import { useEffect, useRef, useState } from "react";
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
  const some = dates.rows.length > 0;
  if (!some && !dates.more && !dates.again) return null;
  return (
    <section aria-labelledby={some ? "late-before" : undefined} className="space-y-3">
      {/* Only once there is a late one, so it never comes and goes for someone with none. */}
      {some ? (
        <h3 id="late-before" className="font-display text-lg font-normal">
          Late from earlier months
        </h3>
      ) : null}
      {some ? <Rows label="Late from earlier months" rows={dates.rows} today={today} /> : null}
      <Further dates={dates} way="before" />
    </section>
  );
}

function Month({ month, today }: { month: string; today: string }) {
  const dates = useDealDates({ from: `${month}-01`, to: lastDay(month) });
  const days = [...new Set(dates.rows.map((row) => row.day))];
  return (
    <div className="space-y-6">
      {dates.everything && days.length === 0 ? (
        <div role="status" className="space-y-1 py-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No open dates in {monthName(month)}.</p>
          <p>Add dates on a deal&rsquo;s page: its closing date, and a date on any checklist item.</p>
        </div>
      ) : null}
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

/** What is still to come below the dates shown, and the button for it, which stays in its place while it looks again. */
function Further({ dates, way }: { dates: Dates; way: "before" | "after" }) {
  const some = dates.rows.length > 0;
  const done = dates.again && dates.everything;
  // The button goes once there is no more. Whoever was on it is put on the words that took its place.
  const end = useRef<HTMLParagraphElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (!done || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement === document.body) end.current?.focus();
  }, [done]);

  let words: string | null = null;
  if (dates.looking) words = some ? "Looking for more dates…" : way === "before" ? "Looking for late dates…" : "Loading dates…";
  else if (done) words = some ? "Every date has been looked through." : way === "before" ? "Every date of earlier months has been looked through. None is late." : null;
  else if (dates.more && dates.reached !== null) words = `There may be more on ${dealDate(Date.parse(dates.reached))} and ${way} it.`;
  else if (dates.more) words = `${some ? "" : way === "before" ? "No late dates found yet in earlier months. " : "No dates found yet. "}Not every checklist date has been looked through.`;
  const button = dates.more || (dates.again && dates.looking);

  return (
    <>
      {words ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <p ref={end} tabIndex={-1} role="status" className="outline-none">
            {words}
          </p>
          {button ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              // Not `disabled`, which would take the keyboard's place away; the words beside it say why it waits.
              aria-disabled={dates.looking || undefined}
              className={dates.looking ? "opacity-50" : undefined}
              onClick={() => {
                if (dates.looking) return;
                pressed.current = true;
                dates.showMore();
              }}
            >
              {way === "before" ? "Show more late dates" : "Show more dates"}
            </Button>
          ) : null}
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
