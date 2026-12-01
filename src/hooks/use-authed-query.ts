"use client";

import { useQuery, useConvexAuth } from "convex/react";

/**
 * Wrapper around useQuery that skips the query when not authenticated.
 * Prevents "Not authenticated" errors during the initial auth loading phase.
 *
 * Usage:
 *   const data = useAuthedQuery(api.contacts.list, { search: "foo" });
 *
 * Returns undefined while loading or not authenticated.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useAuthedQuery(queryFn: any, args?: Record<string, unknown> | "skip") {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(queryFn, isAuthenticated && args !== "skip" ? (args ?? {}) : "skip");
}
