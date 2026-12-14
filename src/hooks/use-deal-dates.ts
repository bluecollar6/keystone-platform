"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

/** Items read at a time, the dates wanted before it stops asking by itself, and how often it asks for them. */
const READ = 50;
const WANTED = 25;
const TURNS = 8;

/**
 * The open dates of a stretch of days: closings, and checklist items not ticked. With a first day they come soonest
 * first; without one they are everything up to the last day, latest first. Items come page by page, and only the
 * dates as far as the items have come are given, so no day looks complete before it is. `key` the component by `to`.
 * `ask`: how many dates are wanted before it stops asking by itself, and how many more times it asks for them; the
 * Dates screen's own numbers when not given.
 */
export function useDealDates(stretch: { from?: string; to: string }, ask: { wanted?: number; turns?: number } = {}) {
  const firstWanted = ask.wanted ?? WANTED;
  const firstTurns = ask.turns ?? TURNS;
  const { isAuthenticated } = useConvexAuth();
  const items = usePaginatedQuery(api.transactions.openItemDates, isAuthenticated ? stretch : "skip", { initialNumItems: READ });
  const found = useQuery(api.transactions.openClosings, isAuthenticated ? stretch : "skip");

  // Pages can come back with nothing to show (items of closed deals), so it asks again, though not without end.
  const [wanted, setWanted] = useState(firstWanted);
  const [turns, setTurns] = useState(firstTurns);
  // It stopped and was asked to go on. What was on the screen then stays there while it looks again.
  const [again, setAgain] = useState(false);
  const [everyClosing, setEveryClosing] = useState(false);
  const { loadMore } = items;
  const asking = items.status === "CanLoadMore" && items.results.length < wanted && turns > 0;
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => {
      loadMore(READ);
      setTurns((left) => left - 1);
    });
    return () => clearTimeout(timer);
  }, [asking, loadMore, turns]);

  const back = stretch.from === undefined;
  const everything = items.status === "Exhausted" && found !== undefined;
  /** The last day the items have come to, which may have more; null once all are in. */
  const reached = items.status === "Exhausted" || items.results.length === 0 ? null : items.results[items.results.length - 1].day;
  const more = items.status === "CanLoadMore" && !asking;
  const closings = (found?.closings ?? []).filter(({ day }) => {
    if (everyClosing) return true;
    // Every item looked at so far was of a deal no longer open: the closings are all there is to show until it goes on.
    if (reached === null) return items.status === "Exhausted" || more;
    return back ? day >= reached : day <= reached;
  });
  const rows = [
    ...closings.map((one) => ({ ...one, key: `closing-${one.transactionId}`, title: "Closing", closing: true })),
    ...items.results.map(({ _id, ...one }) => ({ ...one, key: _id as string, closing: false })),
  ].sort((a, b) => (a.day === b.day ? 0 : a.day < b.day === back ? 1 : -1));

  return {
    rows,
    reached,
    everything,
    looking: found === undefined || asking || items.status === "LoadingFirstPage" || items.status === "LoadingMore",
    more,
    again,
    moreClosings: found?.more ?? false,
    showMore: () => {
      setWanted(items.results.length + firstWanted);
      setTurns(firstTurns);
      setAgain(true);
      // Nothing but the closings was there to show, and all of them were.
      if (reached === null) setEveryClosing(true);
    },
  };
}
