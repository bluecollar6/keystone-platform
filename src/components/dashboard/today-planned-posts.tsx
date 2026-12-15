"use client";

import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { dayOf } from "@/components/dashboard/planned-posts";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLocalToday } from "@/hooks/use-local-today";
import { featureOn } from "@/lib/feature-readiness";

type Planned = FunctionReturnType<typeof api.social.planned>;

/**
 * Today's one line for planned posts due today, by the same day rule as Planned posts' own Today group. Shown only
 * while Planned posts is switched on and something is due today; never while loading. Late ones are left to that screen.
 */
export function TodayPlannedPosts() {
  const on = featureOn("social");
  const planned = useAuthedQuery(api.social.planned, on ? {} : "skip") as Planned | undefined;
  const today = useLocalToday();
  if (!on || !planned) return null;
  const due = planned.toPost.filter((post) => dayOf(post) === today).length;
  if (due === 0) return null;
  return (
    <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
      {due} {due === 1 ? "post" : "posts"} to put up today:{" "}
      <Link href="/dashboard/social" className="font-medium text-primary underline-offset-4 hover:underline">
        Planned posts
      </Link>
      .
    </p>
  );
}
