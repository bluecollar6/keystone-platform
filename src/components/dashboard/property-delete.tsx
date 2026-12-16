"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { serverRefusal } from "@/lib/server-message";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { keptCount, REMOVE_THEM_FIRST } from "../../../convex/lib/propertyKeeps";

/**
 * Delete a property for good. Always asks first, and says exactly what goes
 * with it. `compact` is the small bin button used on a row of the list.
 */
export function PropertyDeleteButton({
  id,
  address,
  compact,
  onDeleted,
}: {
  id: Id<"properties">;
  address: string;
  compact?: boolean;
  onDeleted?: () => void;
}) {
  const remove = useMutation(api.propertyRemove.remove);
  const archive = useMutation(api.properties.setArchived);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // Asked only while the box is open. A house with showings or offers is kept: archived, not deleted for good.
  const keeps = useAuthedQuery(api.propertyRemove.keeps, asking ? { id } : "skip") as
    | { showings: number; offers: number; archived: boolean }
    | null
    | undefined;
  const kept = keeps && (keeps.showings > 0 || keeps.offers > 0) ? keeps : null;
  // Until the count is in, Delete cannot be pressed, so a quick click never lands on a button about to change.
  const checking = keeps === undefined;

  async function archiveIt() {
    setBusy(true);
    try {
      await archive({ id, archived: true });
      toast.success(`${address} was archived.`);
      setAsking(false);
    } catch (error) {
      toast.error(serverRefusal(error, "The property could not be archived. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    try {
      const result = await remove({ id });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${address} was deleted.`);
      setAsking(false);
      onDeleted?.();
    } catch (error) {
      toast.error(serverRefusal(error, "The property could not be deleted. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {compact ? (
        <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${address}`} onClick={() => setAsking(true)}>
          <Trash2 aria-hidden="true" className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
        </Button>
      ) : (
        <Button type="button" variant="outline" className="text-destructive hover:border-destructive/40 hover:bg-error-container hover:text-destructive" onClick={() => setAsking(true)}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          Delete this property
        </Button>
      )}
      <AlertDialog open={asking} onOpenChange={(open) => (busy ? undefined : setAsking(open))}>
        {kept ? (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive {address} instead?</AlertDialogTitle>
              <AlertDialogDescription>
                It has {keptCount(kept.showings, kept.offers)}. A house with showings or offers is kept, not deleted for good.{" "}
                {kept.archived ? "It is archived already, so it is off your list." : "Archive it to hide it from your list."} {REMOVE_THEM_FIRST}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
              {kept.archived ? null : (
                <AlertDialogAction disabled={busy} onClick={() => void archiveIt()}>
                  {busy ? "Archiving…" : "Archive it"}
                </AlertDialogAction>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {address} for good?</AlertDialogTitle>
            <AlertDialogDescription>
              Its net sheet, offers, showings, open house list, price history, photos, description, social posts, flyer and promo video are deleted with it.
              The open house visitors stay in your contacts. This cannot be undone. To
              only hide it from your list, archive it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy || checking} onClick={() => void confirm()}>
              {busy ? "Deleting…" : checking ? "Checking what it keeps…" : "Delete for good"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  );
}
