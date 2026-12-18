"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { Button } from "@/components/ui/button";
import { TODAY_ROWS, TODAY_SHEET } from "@/components/dashboard/today-look";
import { api } from "../../../convex/_generated/api";
import { TODAY_FOLLOW_UPS } from "../../../convex/lib/todayFollowUps";

type FollowUps = FunctionReturnType<typeof api.today.followUps>;
type Row = FollowUps["rows"][number];

/** The agent's own calendar day, "YYYY-MM-DD", as the open house dates are typed. */
function localToday(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The agent's today, worked out again when they come back to the tab, so a page left open overnight takes the new day. */
function useTodayOnReturn(): string {
  const [today, setToday] = useState(localToday);
  useEffect(() => {
    const refresh = () => setToday(localToday());
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}

const rowKey = (row: Row) => (row.kind === "showing" ? row.showingId : `${row.propertyId}:${row.visitedOn}`);

/**
 * Today's "To get back to" (A13): the showings ticked "I still need to get back to this agent" and the open houses of
 * the last two weeks, each a link to the house's own tool, with Done (and Undo) for members who can edit. Shown only
 * when there is something to get back to, or when the last one was just marked done here. Nothing is sent.
 */
export function TodayFollowUps() {
  const today = useTodayOnReturn();
  const found = useAuthedQuery(api.today.followUps, { today }) as FollowUps | undefined;
  // Undefined while it is being found out: neither Done nor the viewer's line shows until it is known.
  const canEdit = useEditAccess();
  const setFollowUp = useMutation(api.propertyShowings.setFollowUp);
  const followedUp = useMutation(api.today.openHouseFollowedUp);
  const undoFollowedUp = useMutation(api.today.openHouseFollowUpUndo);
  // The rows being saved, each on its own: pressing Done on a second never frees the first.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [doneHere, setDoneHere] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  const moreShowings = found ? TODAY_FOLLOW_UPS.moreShowings(found.moreShowings) : null;
  const moreOpenHouses = found ? TODAY_FOLLOW_UPS.moreOpenHouses(found.moreOpenHouses) : null;
  const empty = found !== undefined && found.rows.length === 0 && !moreShowings && !moreOpenHouses;
  if (!found || (empty && !doneHere)) return null;

  /** Put back what Done did. The server answers whether it changed somewhere else since; an error means it was not reached. */
  async function undo(putBack: () => Promise<{ ok: boolean }>, changed: string) {
    try {
      const answer = await putBack();
      if (answer.ok) toast.success(TODAY_FOLLOW_UPS.undone);
      else toast.error(changed);
    } catch {
      toast.error(TODAY_FOLLOW_UPS.undoFailed, { action: { label: TODAY_FOLLOW_UPS.tryAgain, onClick: () => void undo(putBack, changed) } });
    }
  }

  /**
   * The row marked done goes, and its button with it: the focus moves to the next row's Done, else the one before,
   * else any row left, else the heading. Never when the agent has already moved on, and the page never jumps.
   */
  function moveFocus(from: string, order: string[], button: HTMLElement) {
    const at = document.activeElement;
    if (at && at !== document.body && at !== button) return;
    const place = order.indexOf(from);
    const near = [...order.slice(place + 1), ...order.slice(0, place).reverse(), ...buttons.current.keys()];
    const next = near.filter((key) => key !== from).map((key) => buttons.current.get(key)).find((one) => one && !one.disabled);
    (next ?? heading.current)?.focus({ preventScroll: true });
  }

  function saidDone(message: string, putBack: () => Promise<{ ok: boolean }>, changed: string) {
    toast.success(message, { action: { label: TODAY_FOLLOW_UPS.undo, onClick: () => void undo(putBack, changed) } });
  }

  async function done(row: Row, button: HTMLElement) {
    const key = rowKey(row);
    const order = found?.rows.map(rowKey) ?? [];
    setBusy((now) => new Set(now).add(key));
    // From the press on: when this was the last row, the list is empty before the answer is back, and the heading must stay.
    setDoneHere(true);
    try {
      if (row.kind === "showing") {
        const answer = await setFollowUp({ id: row.showingId, followUp: false, basedOn: row.updatedAt });
        if (!answer.ok) toast.error(TODAY_FOLLOW_UPS.showingChanged);
        else {
          const again = { id: row.showingId, followUp: true, basedOn: answer.updatedAt };
          saidDone(TODAY_FOLLOW_UPS.showingDone, () => setFollowUp(again), TODAY_FOLLOW_UPS.showingChanged);
          moveFocus(key, order, button);
        }
      } else {
        const day = { propertyId: row.propertyId, visitedOn: row.visitedOn };
        const answer = await followedUp(day);
        if (!answer.ok) toast.error(TODAY_FOLLOW_UPS.openHouseGone);
        else {
          const mark = { ...day, doneAt: answer.doneAt, before: answer.before };
          saidDone(TODAY_FOLLOW_UPS.openHouseDone, () => undoFollowedUp(mark), TODAY_FOLLOW_UPS.openHouseChanged);
          moveFocus(key, order, button);
        }
      }
    } catch {
      toast.error(TODAY_FOLLOW_UPS.failed);
    } finally {
      setBusy((now) => new Set([...now].filter((one) => one !== key)));
    }
  }

  const linkClass = "font-medium text-primary underline-offset-4 hover:underline";
  return (
    <section aria-labelledby="follow-ups-heading" className={TODAY_SHEET}>
      <div className="border-b pb-4">
        <h2 ref={heading} id="follow-ups-heading" tabIndex={-1} className="text-xl outline-none">
          {TODAY_FOLLOW_UPS.heading}
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{TODAY_FOLLOW_UPS.intro}</p>
        {canEdit === undefined || found.rows.length === 0 ? null : (
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{canEdit ? TODAY_FOLLOW_UPS.sameTick : TODAY_FOLLOW_UPS.viewer}</p>
        )}
      </div>
      {empty ? <p className="border-b py-4 text-sm text-muted-foreground">{TODAY_FOLLOW_UPS.nothingLeft}</p> : null}
      <ul className={TODAY_ROWS}>
        {found.rows.map((row) => {
          const key = rowKey(row);
          const words =
            row.kind === "showing" ? (
              <>
                {TODAY_FOLLOW_UPS.showingBefore(row.showingAgent, row.brokerage)}
                <Link href={`/dashboard/properties/${row.propertyId}?show=showings`} className={linkClass}>
                  {row.address}
                </Link>
                {TODAY_FOLLOW_UPS.showingAfter(row.when)}
              </>
            ) : (
              <>
                {TODAY_FOLLOW_UPS.openHouseBefore(row.people)}
                <Link href={`/dashboard/properties/${row.propertyId}?show=openHouse`} className={linkClass}>
                  {row.address}
                </Link>
                {TODAY_FOLLOW_UPS.openHouseAfter(row.day)}
              </>
            );
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-4">
              <div className="min-w-0 flex-1 text-sm leading-6">
                <p>{words}</p>
                {row.kind === "openHouse" && row.addedSinceDone !== undefined ? (
                  <p className="text-muted-foreground">{TODAY_FOLLOW_UPS.addedSinceDone(row.addedSinceDone)}</p>
                ) : null}
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  ref={(element) => {
                    if (element) buttons.current.set(key, element);
                    else buttons.current.delete(key);
                  }}
                  disabled={busy.has(key)}
                  aria-label={
                    row.kind === "showing"
                      ? `Done: get back to ${row.showingAgent ?? "the showing agent"} about ${row.address}`
                      : `Done: follow up on the open house at ${row.address} on ${row.day}`
                  }
                  onClick={(event) => void done(row, event.currentTarget)}
                >
                  Done
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {[moreShowings, moreOpenHouses].map((line) =>
        line ? (
          <p key={line} className="border-b py-4 text-sm text-muted-foreground">
            {line}
          </p>
        ) : null,
      )}
    </section>
  );
}
