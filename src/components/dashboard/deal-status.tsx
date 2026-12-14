"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { useRun } from "@/hooks/use-run";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { notDone, STATUS_MEANING } from "@/lib/deal-words";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DEAL_STATUS_WORDS, isOpenDeal, type DealStatus } from "../../../convex/lib/deals";

type Deal = { _id: Id<"transactions">; propertyAddress: string; status: DealStatus };
const CARD = "space-y-3 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]";

/** Where a deal stands, and the moves it can make from there. Closing and canceling are asked about first. */
export function DealStatusCard({ deal, notTicked, canEdit }: { deal: Deal; notTicked: number; canEdit: boolean }) {
  const updateStatus = useMutation(api.transactions.updateStatus);
  const { busy, run } = useRun();
  const [asking, setAsking] = useState<"closed" | "canceled" | null>(null);

  async function go(status: DealStatus, said: string) {
    if (await run(() => updateStatus({ id: deal._id, status }), notDone("The status was not changed."))) toast.success(said);
    setAsking(null);
  }

  return (
    <section aria-labelledby="deal-status" className={CARD}>
      <h2 id="deal-status" className="font-display text-xl font-normal">
        {DEAL_STATUS_WORDS[deal.status]}
      </h2>
      <p className="text-sm text-muted-foreground">{STATUS_MEANING[deal.status]}</p>
      {canEdit ? (
        <div className="flex flex-col gap-2">
          {deal.status === "active" ? (
            <Button disabled={busy} onClick={() => void go("pending", "Marked as under contract.")}>
              It is under contract
            </Button>
          ) : null}
          {deal.status === "pending" ? (
            <>
              <Button disabled={busy} onClick={() => setAsking("closed")}>
                Close the deal
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void go("active", "Back to active.")}>
                Back to active
              </Button>
            </>
          ) : null}
          {isOpenDeal(deal.status) ? (
            <Button variant="outline" disabled={busy} onClick={() => setAsking("canceled")}>
              Cancel the deal
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={busy}
              // A closed deal was under contract just before; a canceled one could have been either, so it starts at the first.
              onClick={() => (deal.status === "closed" ? void go("pending", "Reopened as under contract.") : void go("active", "Reopened as active."))}
            >
              Reopen as {deal.status === "closed" ? "under contract" : "active"}
            </Button>
          )}
        </div>
      ) : null}

      <AlertDialog open={asking !== null} onOpenChange={(open) => (open || busy ? undefined : setAsking(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "closed" ? "Close this deal?" : "Cancel this deal?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "closed"
                ? `Do this once the sale has closed. It moves to your Closed list and nothing on it is called late any more.${
                    notTicked > 0 ? ` ${notTicked} checklist item${notTicked === 1 ? " is" : "s are"} not ticked.` : ""
                  } You can reopen it.`
                : "It moves to your Canceled list and keeps its checklist, notes and documents. You can reopen it."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={busy}>
              Not now
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void (asking === "closed" ? go("closed", "Closed.") : go("canceled", "Canceled. It is in your Canceled list."));
              }}
            >
              {busy ? "Saving…" : asking === "closed" ? "Close the deal" : "Cancel the deal"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Delete a deal for good. Says what goes with it, and that canceling keeps the record. */
export function DealDelete({
  deal,
  documentCount,
  fileCount,
  onDeleting,
  onDeleted,
}: {
  deal: Deal;
  /** Undefined until they are loaded: the question waits for the true number. */
  documentCount: number | undefined;
  /** How many of them are files uploaded here, which are deleted too. */
  fileCount: number;
  /** True as the delete starts, false if it was refused. The deal leaves the page before the answer comes back. */
  onDeleting: (deleting: boolean) => void;
  onDeleted: () => void;
}) {
  const remove = useMutation(api.transactions.remove);
  const { busy, run } = useRun();
  const [asking, setAsking] = useState(false);

  async function confirm() {
    onDeleting(true);
    if (await run(() => remove({ id: deal._id }), notDone("The deal was not deleted."))) {
      onDeleted();
      return;
    }
    onDeleting(false);
    setAsking(false);
  }

  const goes = documentCount
    ? `Its checklist, notes, timeline and ${documentCount} document${documentCount === 1 ? "" : "s"}`
    : "Its checklist, notes and timeline";
  const files = fileCount === 0 ? "" : fileCount === 1 ? " The file uploaded here is deleted too." : ` The ${fileCount} files uploaded here are deleted too.`;
  const instead =
    deal.status === "canceled"
      ? "Canceled deals stay on your list, so you can also leave it as it is."
      : deal.status === "closed"
        ? "Closed deals stay on your list, so you can also leave it as it is."
        : "To keep a record of it, cancel the deal instead. Canceled deals stay on your list.";

  return (
    <section aria-labelledby="deal-delete" className="space-y-2 border-t border-border pt-6">
      <h2 id="deal-delete" className="text-sm font-medium">
        Delete this deal
      </h2>
      <p className="text-xs text-muted-foreground">{instead}</p>
      <Button variant="outline" disabled={documentCount === undefined} onClick={() => setAsking(true)}>
        {documentCount === undefined ? "Loading…" : "Delete deal"}
      </Button>

      <AlertDialog open={asking} onOpenChange={(open) => (open || busy ? undefined : setAsking(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="min-w-0 max-w-full break-words">Delete &ldquo;{deal.propertyAddress}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {goes} go with it.{files} This cannot be undone. {instead}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default" disabled={busy}>
              Keep it
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void confirm();
              }}
            >
              {busy ? "Deleting…" : "Delete for good"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
