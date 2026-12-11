"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayLabel, type Place } from "../../../convex/lib/plannedPosts";
import { Button } from "@/components/ui/button";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const two = (value: number) => String(value).padStart(2, "0");
/** "2026-12" some months on or back. */
export const monthFrom = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};
export const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** The month in weeks from Sunday: each day as "YYYY-MM-DD", null before the first and after the last. */
export function weeksOf(month: string): Array<Array<string | null>> {
  const [year, number] = month.split("-").map(Number);
  const before = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const cells = [...Array<null>(before).fill(null), ...Array.from({ length: days }, (_, at) => `${month}-${two(at + 1)}`)];
  while (cells.length % 7 > 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

type Shown = { words: string; places: Place[]; posted: unknown };

/** Lines a day's box has room for. */
const LINES = 2;

/**
 * The planned posts of a month, each on its day (one posted, on the day it was posted). Pressing a day shows its posts
 * under the month, as the list shows them, and lets the agent plan one for it.
 */
export function PlannedMonth<Post extends Shown>({
  today,
  posts,
  show,
  onPlan,
}: {
  today: string;
  posts: Array<{ day: string | null; post: Post }>;
  show: (post: Post) => ReactNode;
  /** Left out for someone who cannot plan one now. */
  onPlan?: (day: string) => void;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const on = (date: string) => posts.filter((one) => one.day === date).map((one) => one.post);
  const go = (to: string) => {
    setMonth(to);
    // The day shown under the month is always one of this month's.
    setDay(to === today.slice(0, 7) ? today : `${to}-01`);
  };
  const chosen = on(day);
  // Late ones of the months before have no box here, so they are said.
  const late = posts.flatMap((one) => (one.day !== null && !one.post.posted && one.day < today && one.day.slice(0, 7) < month ? [one.day] : [])).sort();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <h2 aria-live="polite" className="mr-auto font-display text-xl font-normal">
          {monthName(month)}
        </h2>
        {month === today.slice(0, 7) ? null : (
          <Button type="button" variant="ghost" size="sm" onClick={() => go(today.slice(0, 7))}>
            This month
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" aria-label="Month before" onClick={() => go(monthFrom(month, -1))}>
          <ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" size="sm" aria-label="Month after" onClick={() => go(monthFrom(month, 1))}>
          <ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </Button>
      </div>

      {late.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-3 text-sm">
          {late.length === 1 ? "1 late post is in an earlier month." : `${late.length} late posts are in earlier months.`}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setMonth(late[0].slice(0, 7));
              setDay(late[0]);
            }}
          >
            Show the first
          </Button>
        </p>
      ) : null}

      <table aria-label={`Planned posts in ${monthName(month)}`} className="w-full table-fixed border-collapse overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col" abbr={name} className="px-2 py-2 text-left text-xs font-medium text-muted-foreground">
                {name.slice(0, 3)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week, at) => (
            <tr key={at}>
              {week.map((date, place) => {
                if (!date) return <td key={place} className="border-t border-border bg-muted/30" />;
                const here = on(date);
                const count = here.length === 0 ? "no posts" : here.length === 1 ? "1 post" : `${here.length} posts`;
                return (
                  <td key={place} className="h-24 border-t border-border p-0 align-top">
                    <button
                      type="button"
                      aria-pressed={date === day}
                      aria-current={date === today ? "date" : undefined}
                      aria-label={`${dayLabel(date, today)}: ${count}`}
                      onClick={() => setDay(date)}
                      className={`flex h-full min-h-24 w-full flex-col items-stretch gap-1 p-2 text-left transition-colors hover:bg-secondary-fixed ${date === day ? "bg-gold-wash ring-1 ring-inset ring-gold" : ""}`}
                    >
                      <span className={`text-xs tabular-nums ${date === today ? "font-semibold text-primary underline decoration-gold underline-offset-4" : "text-muted-foreground"}`}>
                        {Number(date.slice(8))}
                      </span>
                      {here.slice(0, LINES).map((post, line) => (
                        <span key={line} className={`truncate text-xs ${post.posted ? "text-muted-foreground" : "font-medium"}`}>
                          {post.posted ? "Posted: " : ""}
                          {post.words}
                        </span>
                      ))}
                      {here.length > LINES ? <span className="text-xs text-muted-foreground">and {here.length - LINES} more</span> : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <section aria-label={dayLabel(day, today)} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-normal">{dayLabel(day, today)}</h3>
          {onPlan && day >= today ? (
            <Button type="button" variant="outline" size="sm" onClick={() => onPlan(day)}>
              Plan a post for this day
            </Button>
          ) : null}
        </div>
        {chosen.length > 0 ? <ul className="space-y-3">{chosen.map(show)}</ul> : <p className="text-sm text-muted-foreground">No posts on this day.</p>}
      </section>
    </div>
  );
}
