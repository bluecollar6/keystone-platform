"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { isOpenDeal, type DealStatus } from "../../convex/lib/deals";

export type DealRow = FunctionReturnType<typeof api.transactions.listPage>["page"][number];
export const DEALS_SHOWN = 25;

/**
 * The deals of one status, 25 at a time. Open ones come soonest closing first and then those with no closing date;
 * finished ones latest closing first. A search is applied on the server page by page, so this keeps asking until it
 * has the rows to show or has looked through them all. `key` the component that uses it by its search.
 */
export function useDealPages(status: DealStatus, search: string, today: string) {
  const { isAuthenticated } = useConvexAuth();
  const open = isOpenDeal(status);
  const args = { status, today, ...(search ? { search } : {}) };
  const first = usePaginatedQuery(
    api.transactions.listPage,
    isAuthenticated ? { ...args, ...(open ? { dated: true } : {}) } : "skip",
    { initialNumItems: DEALS_SHOWN },
  );
  const datedDone = first.status === "Exhausted";
  // Asked for only once every dated deal is in, because they go below them.
  const undated = usePaginatedQuery(
    api.transactions.listPage,
    isAuthenticated && open && datedDone ? { ...args, dated: false } : "skip",
    { initialNumItems: DEALS_SHOWN },
  );
  const current = open && datedDone ? undated : first;
  const rows: DealRow[] = open && datedDone ? [...first.results, ...undated.results] : first.results;

  const [wanted, setWanted] = useState(DEALS_SHOWN);
  const { loadMore } = current;
  const asking = current.status === "CanLoadMore" && rows.length < wanted;
  useEffect(() => {
    if (asking) loadMore(DEALS_SHOWN);
  }, [asking, loadMore]);

  return {
    rows,
    looking: asking || current.status === "LoadingFirstPage" || current.status === "LoadingMore",
    /** Every deal has been looked through. */
    everything: current.status === "Exhausted",
    more: current.status === "CanLoadMore" && !asking,
    showMore: () => setWanted(rows.length + DEALS_SHOWN),
  };
}
