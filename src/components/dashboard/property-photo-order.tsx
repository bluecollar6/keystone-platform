"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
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
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { PHOTO_GROUP_LABELS, type PhotoGroup, videoBlocksOrder, walkthroughOrder } from "../../../convex/lib/photoOrder";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Photo = Workspace["photos"][number];

/** The room a photo shows, as the assistant (or the agent) wrote it, or null when it is not read yet. */
const roomOf = (photo: Photo | undefined) => photo?.reading?.roomType.trim() || null;
const capital = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;

/** What happened, shown in the gold notice. `before` is the order to put back. */
type Done =
  | { kind: "already" }
  | { kind: "alreadyWithCover" }
  | { kind: "done"; before: Id<"propertyPhotos">[]; coverChanged: boolean; cover: Id<"propertyPhotos">; unread: number };

/**
 * "Put in walkthrough order": the property's photos in the order a buyer walks
 * through the house, from the readings already stored. Free. When the cover
 * would change, the agent sees both covers first and can keep theirs; afterwards
 * the previous order can be put back in one click.
 */
export function WalkthroughOrder({ data, disabled }: { data: Workspace; disabled: boolean }) {
  const { property, photos } = data;
  const usual = useAuthedQuery(api.personalize.photoOrder, {}) as { order: PhotoGroup[]; own: boolean } | undefined;
  const putInOrder = useMutation(api.propertyPhotoOrder.putInWalkthroughOrder);
  const putBack = useMutation(api.propertyPhotoOrder.putBack);
  const [working, setWorking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  // The cover the agent chose to keep first: while it is still first, the button keeps it without asking again.
  const [keptCover, setKeptCover] = useState<Id<"propertyPhotos"> | null>(null);
  // After the previous order is put back, the cursor returns to the button (once it can take it again).
  const button = useRef<HTMLButtonElement>(null);
  const focusButton = useRef(false);
  useEffect(() => {
    if (focusButton.current && button.current && !button.current.disabled) {
      focusButton.current = false;
      button.current.focus();
    }
  });

  const blocked = videoBlocksOrder(property.video);
  if (blocked) {
    return (
      <div className="mt-6">
        <p className="text-sm text-muted-foreground">{blocked}</p>
      </div>
    );
  }
  const first = usual?.order[0];
  const usualLink = (
    <Link href="/dashboard/personalize?show=photo-order" className="font-medium text-primary hover:underline">
      {usual?.own ? "Change your usual order" : "Set your own usual order"}
    </Link>
  );
  const unread = photos.filter((photo) => !photo.reading).length;
  if (unread === photos.length) {
    // Nothing read yet: say what the button will do and whose order it follows, and the free way to move photos meanwhile.
    return (
      <div className="mt-6">
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">
          Walkthrough order comes after the photos are read: then one free click puts them in the order a buyer walks through the
          house.
          {usual?.own && first
            ? ` It will follow your usual order from Personalize, starting with the ${PHOTO_GROUP_LABELS[first].toLowerCase()}.`
            : ""}{" "}
          {usualLink}
        </p>
        <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">
          Until then you can move photos yourself: drag one, or use the arrows under it.
        </p>
      </div>
    );
  }

  const keepingCover = keptCover !== null && keptCover === photos[0]?._id;
  const ordered = usual ? walkthroughOrder(photos, usual.order, keepingCover) : photos;
  const coverAfter = ordered[0];
  // The undo only works on the same photos; once one is added or removed it is not offered.
  const ids = new Set(photos.map((photo) => photo._id));
  const canPutBack =
    done?.kind === "done" && done.before.length === photos.length && done.before.every((id) => ids.has(id));

  async function apply(keepCover: boolean) {
    setAsking(false);
    setWorking(true);
    try {
      const result = await putInOrder({ propertyId: property._id, keepCover });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (!result.changed) {
        setDone({ kind: keepCover ? "alreadyWithCover" : "already" });
        return;
      }
      setDone({ kind: "done", before: result.before, coverChanged: result.coverChanged, cover: result.cover, unread: result.unread });
    } catch {
      toast.error("The photos could not be put in order. Try again.");
    } finally {
      setWorking(false);
    }
  }

  function press() {
    if (!usual) return;
    if (ordered.every((photo, index) => photo._id === photos[index]._id)) {
      setDone({ kind: keepingCover ? "alreadyWithCover" : "already" });
      return;
    }
    // When the cover stays, the server is told to keep it, so nothing that changed meanwhile can move it unasked.
    if (coverAfter._id !== photos[0]._id) setAsking(true);
    else void apply(true);
  }

  function keepMine() {
    setKeptCover(photos[0]._id);
    void apply(true);
  }

  async function undo() {
    if (done?.kind !== "done") return;
    setWorking(true);
    try {
      const result = await putBack({ propertyId: property._id, orderedIds: done.before });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("The previous order is back.");
      setDone(null);
      focusButton.current = true;
    } catch {
      toast.error("The previous order could not be put back. Try again.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button ref={button} type="button" variant="outline" disabled={disabled || working || !usual} onClick={press}>
          {working && !done ? "Putting them in order…" : "Put in walkthrough order"}
        </Button>
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">
          {usual?.own && first
            ? `In your usual order from Personalize, starting with the ${PHOTO_GROUP_LABELS[first].toLowerCase()}. Free, and you can move any photo afterwards.`
            : "Front of the home first, then room by room the way a buyer walks through, then the back, the pool and the views from the air. Free, and you can move any photo afterwards."}
        </p>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {unread === 1 ? "1 photo is not read yet, so it goes last, where it is now. " : ""}
        {unread > 1 ? `${unread} photos are not read yet, so they go last, in the order they are in now. ` : ""}
        {usualLink}
      </p>

      {done ? (
        <div role="status" className="mt-3 rounded-lg border border-gold/50 bg-gold-wash/40 p-4 text-sm">
          {done.kind === "already" ? (
            <p>Your photos are already in walkthrough order. Nothing was changed.</p>
          ) : done.kind === "alreadyWithCover" ? (
            <p>With your cover first, the rest are already in walkthrough order.</p>
          ) : (
            <>
              <p>
                Your photos are in walkthrough order.
                {done.coverChanged
                  ? ` The cover is now the ${(roomOf(photos.find((photo) => photo._id === done.cover)) ?? "photo not read yet").toLowerCase()}.`
                  : " The cover is the same."}
                {done.unread === 1 ? " The 1 not read yet is at the end." : ""}
                {done.unread > 1 ? ` The ${done.unread} not read yet are at the end.` : ""}
              </p>
              <p className="mt-1">Is one in the wrong place? Move it, or correct its room under “What the assistant saw”.</p>
              {canPutBack ? (
                <Button type="button" variant="outline" size="sm" className="mt-3" disabled={working} onClick={() => void undo()}>
                  Put back the previous order
                </Button>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      <AlertDialog open={asking} onOpenChange={(open) => !open && setAsking(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>This changes the cover</AlertDialogTitle>
            <AlertDialogDescription>
              The cover is the first photo. Your list of properties shows it, and picture posts and flyers start with it unless
              you chose another. In walkthrough order it is the {(roomOf(coverAfter) ?? "photo not read yet").toLowerCase()}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid grid-cols-2 gap-4">
            {[
              ["Cover now", photos[0]],
              ["Cover after", coverAfter],
            ].map(([label, photo]) => {
              const shown = photo as Photo;
              const caption = `${label as string} · ${capital(roomOf(shown) ?? "not read yet")}`;
              return (
                <figure key={label as string}>
                  {shown.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={shown.url} alt={caption} className="aspect-[4/3] w-full rounded-md object-cover" />
                  ) : (
                    <div className="aspect-[4/3] w-full rounded-md bg-muted" />
                  )}
                  <figcaption className="mt-1.5 text-xs text-muted-foreground">{caption}</figcaption>
                </figure>
              );
            })}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Leave the photos as they are</AlertDialogCancel>
            <Button type="button" variant="outline" onClick={keepMine}>
              Keep my cover first
            </Button>
            <AlertDialogAction onClick={() => void apply(false)}>Change the cover too</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
