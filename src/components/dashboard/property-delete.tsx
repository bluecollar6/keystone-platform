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
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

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
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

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
    } catch {
      toast.error("The property could not be deleted. Try again.");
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
            <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void confirm()}>
              {busy ? "Deleting…" : "Delete for good"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
