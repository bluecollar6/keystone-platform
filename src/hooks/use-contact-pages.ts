"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { CONTACT_COUNT_CEILING, CONTACT_PAGE_ROWS, contactSearchText } from "../../convex/lib/contactPaging";

export type ContactSort = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";

export type ContactPagesArgs = {
  sort: ContactSort;
  descending: boolean;
  search: string;
  source?: string;
  tag?: string;
  unsubscribedOnly: boolean;
  /** How many matching contacts the screen needs right now (to fill the page it shows). */
  needed: number;
  /** Changed when the whole list is set at once (Back, Forward, a reload): the search then goes without waiting. */
  instant?: number;
};

type Source = "website" | "openHouse" | "referral" | "socialMedia" | "manual" | "other";
type Row = FunctionReturnType<typeof api.contacts.listPage>["page"][number];

/**
 * The contact list, read from the server 500 contacts at a time in the chosen
 * order, with the search and filters applied there. It keeps loading until it
 * has the rows the screen needs, and in any case until it has looked through
 * 2,000 contacts, so every count up to 2,000 is exact.
 *
 * Typed text goes to the server 300 ms after the last keystroke (at most 200
 * characters); an emptied search goes at once. While a new order or filter is
 * on its way, the rows already shown stay on screen (`stale`), so nothing blanks.
 */
export function useContactPages({ sort, descending, search, source, tag, unsubscribedOnly, needed, instant }: ContactPagesArgs) {
  const { isAuthenticated } = useConvexAuth();
  const typed = contactSearchText(search);
  const [debounced, setDebounced] = useState(typed);
  const [instantSeen, setInstantSeen] = useState(instant);
  if (instant !== instantSeen) {
    setInstantSeen(instant);
    setDebounced(typed);
  }
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(typed), typed ? 300 : 0);
    return () => clearTimeout(timer);
  }, [typed]);
  // What was actually sent: emptying the box takes effect at once, not 300 ms later.
  const sent = typed ? debounced : "";

  const args = {
    sort,
    descending,
    ...(sent ? { search: sent } : {}),
    ...(source ? { source: source as Source } : {}),
    ...(tag ? { tag } : {}),
    ...(unsubscribedOnly ? { unsubscribedOnly: true } : {}),
  };
  const key = JSON.stringify(args);
  const { results, status, loadMore } = usePaginatedQuery(api.contacts.listPage, isAuthenticated ? args : "skip", {
    initialNumItems: CONTACT_PAGE_ROWS,
  });

  // How many more pages were asked for since the list last started from its first page; each page looks through
  // up to 500 contacts. Every restart (new arguments, or Convex starting again after an out-of-date cursor) begins
  // with "LoadingFirstPage", so the count starts again there.
  const [loads, setLoads] = useState({ key, count: 0 });
  if (status === "LoadingFirstPage" && (loads.key !== key || loads.count !== 0)) setLoads({ key, count: 0 });
  const count = loads.key === key && status !== "LoadingFirstPage" ? loads.count : 0;
  const looked = (count + 1) * CONTACT_PAGE_ROWS;
  const wantsMore = status === "CanLoadMore" && (results.length < needed || looked <= CONTACT_COUNT_CEILING);
  useEffect(() => {
    if (!wantsMore) return;
    loadMore(CONTACT_PAGE_ROWS);
    // Records that the next page was asked for, in the same render as the request it describes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoads({ key, count: count + 1 });
  }, [wantsMore, key, count, loadMore]);

  // The last rows that arrived, kept on screen while a new order or filter loads its first page. Compared by a
  // short signature so it is stored only when something changed.
  const signature = `${key}|${status}|${results.length}|${results[0]?._id ?? ""}|${results.at(-1)?._id ?? ""}`;
  const [kept, setKept] = useState<{ signature: string; rows: Row[]; everyone: boolean } | null>(null);
  if (status !== "LoadingFirstPage" && kept?.signature !== signature) {
    setKept({ signature, rows: results, everyone: status === "Exhausted" });
  }
  const stale = status === "LoadingFirstPage" && kept !== null;

  const exhausted = status === "Exhausted";
  return {
    results: stale ? kept.rows : results,
    status,
    /** The search the rows on screen were asked for, which can lag the box by 300 ms while typing. */
    search: sent,
    /** A new order or filter is loading; the rows shown are the previous ones. */
    stale,
    /** The previous rows shown while loading were everyone the previous order found. */
    staleEveryone: stale && kept.everyone,
    /** Everyone has been looked through: the numbers are exact. */
    exhausted,
    /** Stopped past 2,000 contacts with more still to look through. */
    overCeiling: status === "CanLoadMore" && !wantsMore,
    /** Still fetching, in the background or for the page shown. */
    stillLooking: status === "LoadingFirstPage" || status === "LoadingMore" || wantsMore,
  };
}
