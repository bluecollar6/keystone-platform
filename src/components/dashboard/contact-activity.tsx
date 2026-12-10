"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { featureOn } from "@/lib/feature-readiness";
import { Button } from "@/components/ui/button";

type Activity = { items: { _id: string; at: number; text: string }[]; more: boolean };

/** Each press of "Show older" adds this many; the server never gives more than MOST. */
const STEP = 20;
const MOST = 100;
const EMAILS_ELSEWHERE = "Emails this person opened are on the Timeline.";

/** "Dec 9, 2026, 3:12 PM", on the viewer's own clock. */
const when = (time: number) => new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * The contact page's Activity: what this person did on the agent's website, at a QR code or at an online open house
 * sign-in, newest first. Emails are on the Timeline and paper sign-ins under Open houses, so neither is said twice.
 */
export function ContactActivity({ contactId }: { contactId: Id<"contacts"> }) {
  const [limit, setLimit] = useState(STEP);
  const found = useAuthedQuery(api.contactActivity.listByContact, { contactId, limit }) as Activity | undefined;
  // While older ones load, the ones already here stay on the screen.
  const [last, setLast] = useState<Activity | undefined>(undefined);
  if (found && found !== last) setLast(found);
  const shown = found ?? last;

  const list = useRef<HTMLOListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Where the reader goes when the button they pressed is gone: the first of the rows it brought.
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    if (!found || firstNew.current === null) return;
    const at = firstNew.current;
    firstNew.current = null;
    // Still on the button, or already somewhere else: leave them there.
    if (button.current || (document.activeElement && document.activeElement !== document.body)) return;
    (list.current?.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [found]);

  if (!shown) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading activity…
      </p>
    );
  }
  if (shown.items.length === 0) {
    return (
      <div className="max-w-xl space-y-2 text-sm leading-6 text-muted-foreground">
        <p>
          {featureOn("portal")
            ? "Nothing here yet. Homes this person looks at, saves or asks to see on your website show here."
            : "Nothing here yet. This fills in once your client website is on and this person looks at homes there."}
        </p>
        <p>{EMAILS_ELSEWHERE}</p>
      </div>
    );
  }
  const loading = found === undefined;
  return (
    <div>
      <ol ref={list} aria-label="Activity, newest first" className="divide-y divide-border">
        {shown.items.map((item) => (
          <li key={item._id} tabIndex={-1} className="py-3 text-sm first:pt-0">
            <p className="break-words font-medium">{item.text}</p>
            <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">{when(item.at)}</p>
          </li>
        ))}
      </ol>
      {shown.more && (limit < MOST || loading) ? (
        <Button
          ref={button}
          type="button"
          variant="outline"
          className="mt-4 min-h-11 sm:min-h-9"
          aria-disabled={loading || undefined}
          onClick={() => {
            if (loading) return;
            firstNew.current = shown.items.length;
            setLimit((current) => Math.min(MOST, current + STEP));
          }}
        >
          {loading ? "Loading…" : "Show older"}
        </Button>
      ) : null}
      {shown.more && limit >= MOST && !loading ? <p className="mt-4 text-sm text-muted-foreground">These are the newest {MOST}.</p> : null}
      <p className="mt-4 text-sm text-muted-foreground">{EMAILS_ELSEWHERE}</p>
    </div>
  );
}
