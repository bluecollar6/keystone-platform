"use client";

import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { dayOf, isLate } from "@/components/dashboard/planned-posts";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLocalToday } from "@/hooks/use-local-today";
import { featureOn } from "@/lib/feature-readiness";

type Planned = FunctionReturnType<typeof api.social.planned>;

/**
 * Today's one line for planned posts that are late or due today, by Planned posts' own rules for its Late and Today
 * groups. Shown only while Planned posts is switched on and something is late or due today; never while loading.
 */
export function TodayPlannedPosts() {
  const on = featureOn("social");
  const planned = useAuthedQuery(api.social.planned, on ? {} : "skip") as Planned | undefined;
  const today = useLocalToday();
  if (!on || !planned) return null;
  const due = planned.toPost.filter((post) => dayOf(post) === today).length;
  const late = planned.toPost.filter((post) => isLate(post, today)).length;
  if (due === 0 && late === 0) return null;
  const lateWords = `${late} ${late === 1 ? "post is" : "posts are"} late`;
  const dueWords = `${due} ${due === 1 ? "post" : "posts"} to put up today`;
  const words = late === 0 ? dueWords : due === 0 ? lateWords : `${lateWords} and ${due} to put up today`;
  return (
    <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
      {words}:{" "}
      <Link href="/dashboard/social" className="font-medium text-primary underline-offset-4 hover:underline">
        Planned posts
      </Link>
      .
    </p>
  );
}
