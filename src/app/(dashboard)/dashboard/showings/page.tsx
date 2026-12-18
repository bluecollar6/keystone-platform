"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { CalendarDays, Flag } from "lucide-react";
import { toast } from "sonner";
import type { FunctionReturnType } from "convex/server";
import { Button } from "@/components/ui/button";
import { DashboardPage, LIST_FOCUS, LIST_HEAD, LIST_SHEET } from "@/components/dashboard/page-shell";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { serverMessage } from "@/lib/server-message";
import { api } from "../../../../../convex/_generated/api";
import { formatShowingWhen, showingWords } from "../../../../../convex/lib/showings";

type Found = FunctionReturnType<typeof api.propertyShowings.acrossProperties>;
type Showing = Found["showings"][number];

const VIEWS = [
  { toGetBackTo: false, label: "All" },
  { toGetBackTo: true, label: "To get back to" },
];
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

/**
 * The showings logged on every property, in one list to read. Logging and changing stay on the property, so each
 * fact has one place it is changed; Done here clears just the "get back to them" tick, as Done on Today does.
 */
export default function ShowingsPage() {
  const [toGetBackTo, setToGetBackTo] = useState(false);
  const found = useAuthedQuery(api.propertyShowings.acrossProperties, { toGetBackTo }) as Found | undefined;
  // Undefined while it is being found out: Done shows only once it is known this person can edit.
  const canEdit = useEditAccess();
  const setFollowUp = useMutation(api.propertyShowings.setFollowUp);
  // The rows being saved, each on its own, and what went wrong on each, said beside it.
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [problems, setProblems] = useState<Readonly<Record<string, string>>>({});
  const heading = useRef<HTMLHeadingElement>(null);

  async function markDone(showing: Showing) {
    const id = showing._id;
    if (saving.has(id)) return;
    setSaving((now) => new Set(now).add(id));
    setProblems((now) => {
      const next = { ...now };
      delete next[id];
      return next;
    });
    try {
      const answer = await setFollowUp({ id, followUp: false, basedOn: showing.updatedAt });
      if (answer.ok) {
        toast.success("Marked as done.");
        // The button goes once the list updates (and the row too, under To get back to): the reader is put on the heading.
        heading.current?.focus();
      } else {
        setProblems((now) => ({ ...now, [id]: "This showing changed or was removed somewhere else. Look at it again." }));
      }
    } catch (error) {
      setProblems((now) => ({ ...now, [id]: serverMessage(error, "The showing could not be saved. Try again.") }));
    } finally {
      setSaving((now) => new Set([...now].filter((one) => one !== id)));
    }
  }

  return (
    <DashboardPage
      area="properties"
      title="Showings on all your properties"
      headingRef={heading}
      description="What was logged after each showing, newest first. Archived properties are left out. To log or change a showing, open its property."
    >
    <div className="space-y-6">
      <div className={LIST_SHEET}>
      <div role="group" aria-label="Which showings to list" className={`flex flex-wrap gap-x-7 gap-y-1 px-4 sm:px-6 ${LIST_HEAD}`}>
        {VIEWS.map((view) => (
          <button
            key={view.label}
            type="button"
            aria-pressed={toGetBackTo === view.toGetBackTo}
            onClick={() => setToGetBackTo(view.toGetBackTo)}
            className={`-mb-px min-h-11 border-b-2 px-0.5 text-sm font-medium transition-colors ${LIST_FOCUS} ${
              toGetBackTo === view.toGetBackTo ? "border-gold text-primary" : "border-transparent text-muted-foreground hover:text-primary"
            }`}
          >
            {view.label}
          </button>
        ))}
      </div>

      {found === undefined ? (
        <p role="status" className="px-6 py-12 text-center text-sm text-muted-foreground">
          Loading the showings…
        </p>
      ) : found.showings.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <span aria-hidden="true" className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep">
            <CalendarDays className="size-6" strokeWidth={1.25} />
          </span>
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
        <ol aria-label="Showings, newest first">
          {found.showings.map((showing) => {
            const who = [showing.showingAgent, showing.brokerage].filter(Boolean).join(", ");
            const when = formatShowingWhen(showing);
            return (
              <li key={showing._id} className="break-words border-b px-4 py-5 last:border-b-0 sm:px-6">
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
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      <Flag className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      Get back to them
                    </p>
                    {canEdit === true ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={saving.has(showing._id)}
                        aria-label={`Done: get back to them about ${showing.address}, ${when}`}
                        onClick={() => void markDone(showing)}
                      >
                        Done
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {problems[showing._id] ? (
                  <p role="alert" className="mt-2 text-sm text-destructive">
                    {problems[showing._id]}
                  </p>
                ) : null}
                {who ? <p className="mt-2 text-sm text-muted-foreground">Shown by {who}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
      </div>
      {found?.older && found.showings.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          Only the newest are listed here. Any older ones are under Showings on each property.
        </p>
      ) : null}
    </div>
    </DashboardPage>
  );
}
