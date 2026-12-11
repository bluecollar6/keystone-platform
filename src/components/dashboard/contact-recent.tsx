"use client";

import { useState } from "react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ACTIVITY_MEANING } from "../../../convex/lib/recentActivity";

/** The contact page's account of what this person did lately, in words and never as a score. */
export function ContactRecent({ contactId, labelClass }: { contactId: Id<"contacts">; labelClass: string }) {
  // Fixed when the page opens: a time that moved with each drawing would ask the server again each time.
  const [now] = useState(() => Date.now());
  const did = useAuthedQuery(api.scoring.recentFor, { contactId, now }) as string[] | undefined;
  return (
    <section className="border-t pt-8">
      <h3 className={`${labelClass} mb-3`}>What they did in the last 30 days</h3>
      {did === undefined ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : did.length === 0 ? (
        // Not "nothing": the page may list an open house visit of theirs, which is not counted here.
        <p className="text-sm">Nothing counted in the last 30 days.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {did.map((one) => (
            <li key={one}>{one[0].toUpperCase() + one.slice(1)}</li>
          ))}
        </ul>
      )}
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{ACTIVITY_MEANING}</p>
    </section>
  );
}
