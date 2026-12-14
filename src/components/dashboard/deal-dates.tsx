"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { dayLabel } from "../../../convex/lib/plannedPosts";
import { monthName } from "@/components/dashboard/planned-month";
import { Button } from "@/components/ui/button";
import { useDealDates } from "@/hooks/use-deal-dates";
import { dayOf, dealDate, lateWords } from "@/lib/deal-words";

type Dates = ReturnType<typeof useDealDates>;

/** The last day there can be a date on. */
const LAST_DAY = "2100-12-31";

/**
 * Every open date of every open deal, from today on, soonest first, under the month and the day: nothing is behind a
 * month to step to. Late ones come first. Nothing is worked out here: the agent entered each date.
 */
export function DealDates({ today }: { today: string }) {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-xl font-normal">Coming up</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Closing dates, and checklist items not ticked yet, of your open deals, soonest first. Only dates entered on a deal are here: an
          item with no date is not.
        </p>
      </div>
      <LateBefore key={`late|${today}`} today={today} />
      <Upcoming key={`from|${today}`} today={today} />
    </div>
  );
}

/** Late ones, from before today. */
function LateBefore({ today }: { today: string }) {
  const dates = useDealDates({ to: dayOf(Date.parse(today) - 24 * 60 * 60 * 1000) });
  const some = dates.rows.length > 0;
  if (!some && !dates.more && !dates.again) return null;
  return (
    <section aria-labelledby={some ? "late-before" : undefined} className="space-y-3">
      {/* Only once there is a late one, so it never comes and goes for someone with none. */}
      {some ? (
        <h3 id="late-before" className="font-display text-lg font-normal">
          Late
        </h3>
      ) : null}
      {some ? <Rows label="Late" rows={dates.rows} today={today} /> : null}
      <Further dates={dates} way="before" />
    </section>
  );
}

/** From today on, under each month and each day. */
function Upcoming({ today }: { today: string }) {
  const dates = useDealDates({ from: today, to: LAST_DAY });
  const days = [...new Set(dates.rows.map((row) => row.day))];
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  return (
    <div className="space-y-8">
      {dates.everything && days.length === 0 ? (
        <div role="status" className="space-y-1 py-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No dates coming up.</p>
          <p>Add dates on a deal&rsquo;s page: its closing date, and a date on any checklist item.</p>
        </div>
      ) : null}
      {months.map((month) => (
        <section key={month} aria-labelledby={`dates-${month}`} className="space-y-6">
          <h3 id={`dates-${month}`} className="font-display text-xl font-normal">
            {monthName(month)}
          </h3>
          {days
            .filter((day) => day.startsWith(month))
            .map((day) => {
              const label = `${dayLabel(day, today)}${day === today ? " (today)" : ""}`;
              return (
                <section key={day} aria-label={label} className="space-y-3">
                  <h4 className={`font-display text-lg font-normal ${day === today ? "underline decoration-gold underline-offset-4" : ""}`}>{label}</h4>
                  <Rows label={label} rows={dates.rows.filter((row) => row.day === day)} today={today} />
                </section>
              );
            })}
        </section>
      ))}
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
  else if (done) words = some ? "Every date has been looked through." : way === "before" ? "Every earlier date has been looked through. None is late." : null;
  else if (dates.more && dates.reached !== null) words = `There may be more on ${dealDate(Date.parse(dates.reached))} and ${way} it.`;
  else if (dates.more) words = `${some ? "" : way === "before" ? "No late dates found yet. " : "No dates found yet. "}Not every checklist date has been looked through.`;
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
              {/* To the date itself on the deal's page: its checklist item, or its closing line. */}
              <Link href={`/dashboard/transactions/${row.transactionId}#${"itemId" in row && row.itemId ? `deal-item-${row.itemId}` : "deal-closing"}`} className="text-primary underline-offset-4 hover:underline">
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
            {/* Said, never refused: a date after the closing may be right. */}
            {"afterClosing" in row && row.afterClosing ? <p className="text-sm text-warning">After this deal&apos;s closing date</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
