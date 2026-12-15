"use client";

import { useState } from "react";
import Link from "next/link";
import { Flag } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../convex/_generated/api";
import { formatShowingWhen, showingWords } from "../../../../../convex/lib/showings";

type Found = FunctionReturnType<typeof api.propertyShowings.acrossProperties>;

const VIEWS = [
  { toGetBackTo: false, label: "All" },
  { toGetBackTo: true, label: "To get back to" },
];
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

/**
 * The showings logged on every property, in one list to read. Logging, changing and marking done stay on the
 * property (and on Today), so each fact has one place it is changed.
 */
export default function ShowingsPage() {
  const [toGetBackTo, setToGetBackTo] = useState(false);
  const found = useAuthedQuery(api.propertyShowings.acrossProperties, { toGetBackTo }) as Found | undefined;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl text-primary">Showings on all your properties</h1>
        <p className="mt-1.5 max-w-prose text-sm leading-6 text-muted-foreground">
          What was logged after each showing, newest first. Archived properties are left out. To log or change a showing, open its
          property.
        </p>
      </div>

      <div role="group" aria-label="Which showings to list" className="flex flex-wrap gap-x-7 gap-y-1 border-b border-border">
        {VIEWS.map((view) => (
          <button
            key={view.label}
            type="button"
            aria-pressed={toGetBackTo === view.toGetBackTo}
            onClick={() => setToGetBackTo(view.toGetBackTo)}
            className={`-mb-px min-h-11 border-b-2 px-0.5 text-sm font-medium transition-colors ${
              toGetBackTo === view.toGetBackTo ? "border-gold text-primary" : "border-transparent text-muted-foreground hover:text-primary"
            }`}
          >
            {view.label}
          </button>
        ))}
      </div>

      {found === undefined ? (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          Loading the showings…
        </p>
      ) : found.showings.length === 0 ? (
        <div className="py-12 text-center">
          <h2 className="font-display text-xl font-normal">
            {found.older ? "None among the newest showings" : toGetBackTo ? "Nobody to get back to on your properties that are not archived" : "No showings to list"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">
            {found.older ? (
              // Older ones were not looked at, so it cannot say there are none.
              <>
                Only the newest are looked through here, so there may be older ones. Look under Showings on each property: go to{" "}
                <Link href="/dashboard/properties" className={linkClass}>
                  Properties
                </Link>{" "}
                and open one.
              </>
            ) : toGetBackTo ? (
              "A showing is listed here while “I still need to get back to this agent” is ticked on it."
            ) : (
              <>
                Showings are logged on the property. From{" "}
                <Link href="/dashboard/properties" className={linkClass}>
                  Properties
                </Link>
                , open one that is Live and press Showings.
              </>
            )}
          </p>
        </div>
      ) : (
        <ol className="space-y-3" aria-label="Showings, newest first">
          {found.showings.map((showing) => {
            const who = [showing.showingAgent, showing.brokerage].filter(Boolean).join(", ");
            const when = formatShowingWhen(showing);
            return (
              <li key={showing._id} className="break-words rounded-xl bg-card p-4 ring-1 ring-foreground/[0.07]">
                <h2 className="font-sans text-base font-medium">
                  <Link
                    href={`/dashboard/properties/${showing.propertyId}?show=showings`}
                    aria-label={`${showing.address}: open its showings (${when})`}
                    className={linkClass}
                  >
                    {showing.address}
                  </Link>
                </h2>
                <p className="mt-1 text-sm">{when}</p>
                <p className="mt-1 text-sm text-muted-foreground">{showingWords(showing)}</p>
                <p className="mt-2 whitespace-pre-line text-sm">{showing.feedback ?? "No feedback written."}</p>
                {showing.followUp ? (
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                    <Flag className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    Get back to them
                  </p>
                ) : null}
                {who ? <p className="mt-2 text-sm text-muted-foreground">Shown by {who}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
      {found?.older && found.showings.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          Only the newest are listed here. Any older ones are under Showings on each property.
        </p>
      ) : null}
    </div>
  );
}
