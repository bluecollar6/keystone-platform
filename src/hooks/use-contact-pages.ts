"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, usePaginatedQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { CONTACT_COUNT_CEILING, CONTACT_PAGE_ROWS } from "../../convex/lib/contactPaging";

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
};

type Source = "website" | "openHouse" | "referral" | "socialMedia" | "manual" | "other";

/**
 * The contact list, read from the server 500 contacts at a time in the chosen
 * order, with the search and filters applied there. It keeps loading until it
 * has the rows the screen needs, and in any case until it has looked through
 * 2,000 contacts, so every count up to 2,000 is exact. The search goes to the
 * server 300 ms after the last keystroke.
 */
export function useContactPages({ sort, descending, search, source, tag, unsubscribedOnly, needed }: ContactPagesArgs) {
  const { isAuthenticated } = useConvexAuth();
  const [sent, setSent] = useState(search.trim());
  useEffect(() => {
    const timer = setTimeout(() => setSent(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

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

  // How many more pages were asked for since these args were set; each page looks through up to 500 contacts.
  const [loads, setLoads] = useState({ key, count: 0 });
  const count = loads.key === key ? loads.count : 0;
  const looked = (count + 1) * CONTACT_PAGE_ROWS;
  const wantsMore = status === "CanLoadMore" && (results.length < needed || looked <= CONTACT_COUNT_CEILING);
  useEffect(() => {
    if (!wantsMore) return;
    loadMore(CONTACT_PAGE_ROWS);
    // Records that the next page was asked for, in the same render as the request it describes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoads({ key, count: count + 1 });
  }, [wantsMore, key, count, loadMore]);

  const exhausted = status === "Exhausted";
  return {
    results,
    status,
    /** Everyone has been looked through: the numbers are exact. */
    exhausted,
    /** Stopped past 2,000 contacts with more still to look through. */
    overCeiling: status === "CanLoadMore" && !wantsMore,
    /** Still fetching, in the background or for the page shown. */
    stillLooking: status === "LoadingFirstPage" || status === "LoadingMore" || wantsMore,
  };
}
