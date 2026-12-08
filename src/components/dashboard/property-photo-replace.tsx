"use client";

import { useRef, useState } from "react";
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
import { CopiedPhoto } from "@/components/dashboard/property-add-form";
import { usePhotoReplace } from "@/hooks/use-photo-replace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../convex/_generated/api";
import { MAX_PHOTO_BYTES, MAX_PHOTOS_PER_PROPERTY, PHOTO_READING_ESTIMATE_USD } from "../../../convex/lib/propertyStages";
import { videoBlocksReplace } from "../../../convex/lib/photoReplace";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const money = (usd: number) => `$${usd.toFixed(2)}`;

/** "A", "A and B", "A, B, and C". */
function inWords(items: string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * What a swap leaves alone, naming only what this property actually has: the facts always; the description
 * as approved or as a draft; the social posts and the flyer only once they exist.
 */
export function whatStays(property: Workspace["property"], hasPosts: boolean): string {
  const items = ["the facts"];
  if (property.description) items.push("the approved description");
  else if (property.descriptionDraft) items.push("the description draft");
  if (hasPosts) items.push("the social posts");
  if (property.flyer) items.push("the flyer's words and design");
  const sentence = inWords(items);
  return `${sentence[0].toUpperCase()}${sentence.slice(1)}.`;
}

/**
 * "Replace all photos": choose a new set (the photographer's), see it small with
 * what goes and what stays, then "Use these instead". The old photos stay until
 * every new one is in. Not offered once the property has a promo video, which
 * is made from these photos.
 */
export function ReplaceAllPhotos({ data, disabled }: { data: Workspace; disabled: boolean }) {
  const { property, photos, assistant } = data;
  const replace = usePhotoReplace();
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<File[]>([]);
  const [leftOut, setLeftOut] = useState<ReadonlySet<File>>(() => new Set());
  const [problems, setProblems] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const busy = progress !== null;
  // Whether any social posts exist, looked up only while the box is open.
  const social = useAuthedQuery(api.propertySocial.forProperty, asking ? { propertyId: property._id } : "skip") as
    | { posts: unknown[] }
    | null
    | undefined;
  const hasPosts = social ? social.posts.length > 0 : Boolean(property.socialPosts);

  const blocked = videoBlocksReplace(property.video);
  if (blocked) return <p className="basis-full text-sm text-muted-foreground">{blocked}</p>;

  const ticked = chosen.filter((file) => !leftOut.has(file));
  const using = ticked.slice(0, MAX_PHOTOS_PER_PROPERTY);
  const n = using.length;
  const m = photos.length;
  const read = photos.filter((photo) => photo.reading).length;
  const left = Math.max(0, assistant.budgetUsd - assistant.spentUsd);
  const readable = Math.floor(left / PHOTO_READING_ESTIMATE_USD + 1e-9);

  function choose(files: File[]) {
    const usable: File[] = [];
    const notes: string[] = [];
    for (const file of files) {
      if (!file.type.startsWith("image/")) notes.push(`${file.name} is not a photo and is left out.`);
      else if (file.size > MAX_PHOTO_BYTES) notes.push(`${file.name} is larger than 25 MB and is left out.`);
      else usable.push(file);
    }
    if (usable.length === 0) {
      for (const note of notes) toast.error(note);
      if (input.current) input.current.value = "";
      return;
    }
    setChosen(usable);
    setLeftOut(new Set());
    setProblems(notes);
    setFailure(null);
    setAsking(true);
  }

  /** Close the box. What it showed stays until it has finished closing, so it never flashes "with these 0". */
  function close() {
    setAsking(false);
    if (input.current) input.current.value = "";
  }

  /** Once the box has closed, let go of the chosen files. */
  function forget() {
    setChosen([]);
    setLeftOut(new Set());
    setProblems([]);
    setFailure(null);
  }

  async function swap() {
    setFailure(null);
    setProgress(`Uploading 1 of ${n}…`);
    // Exactly the photos the agent was looking at when they pressed: if a teammate changes them during the
    // upload, the server refuses instead of removing photos the agent never saw.
    const shown = photos.map((photo) => photo._id);
    try {
      const result = await replace(property._id, using, shown, setProgress);
      if (!result.ok) {
        // The choice is kept, so trying again is one click.
        setFailure(result.message);
        return;
      }
      close();
      toast.success(
        `${result.added === 1 ? "1 new photo is in" : `${result.added} new photos are in`}. ${
          result.removed === 1 ? "The 1 old one was removed" : `The ${result.removed} old ones were removed`
        }.`,
      );
    } finally {
      setProgress(null);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="Choose the new photos"
        tabIndex={-1}
        disabled={disabled}
        onChange={(e) => choose(Array.from(e.target.files ?? []))}
      />
      <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>
        Replace all photos
      </Button>
      <AlertDialog
        open={asking}
        onOpenChange={(open) => (busy ? undefined : open ? setAsking(true) : close())}
        onOpenChangeComplete={(open) => (open ? undefined : forget())}
      >
        {/* The box never grows past the screen: the title and the two buttons stay put, and the middle scrolls. */}
        <AlertDialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden data-[size=default]:sm:max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Replace all {m} {m === 1 ? "photo" : "photos"} with {n === 1 ? "this 1" : `these ${n}`}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              They go in the order shown, and the first becomes the cover. You can move them afterwards. Your current
              photos stay until every new one is in.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div data-testid="replace-box-body" className="-mx-6 min-h-0 space-y-4 overflow-y-auto px-6 text-sm leading-6">
            {problems.length > 0 ? (
              <ul className="space-y-0.5 text-muted-foreground">
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            ) : null}
            {ticked.length > MAX_PHOTOS_PER_PROPERTY ? (
              <p className="font-medium">
                {ticked.length} ticked, but only {MAX_PHOTOS_PER_PROPERTY} will be used: a property holds{" "}
                {MAX_PHOTOS_PER_PROPERTY} photos.
              </p>
            ) : null}
            {/* While uploading, the ticks are held as they were pressed (a disabled fieldset disables every box in it). */}
            <fieldset disabled={busy} aria-busy={busy} className="m-0 min-w-0 border-0 p-0 disabled:opacity-60">
            <ul aria-label="New photos" className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {chosen.map((file, index) => (
                <CopiedPhoto
                  key={`${index}-${file.name}`}
                  file={file}
                  number={index + 1}
                  kept={!leftOut.has(file)}
                  onKeep={(keep) =>
                    busy ? undefined : setLeftOut((current) => {
                      const next = new Set(current);
                      if (keep) next.delete(file);
                      else next.add(file);
                      return next;
                    })
                  }
                />
              ))}
            </ul>
            </fieldset>
            <div>
              <p className="font-medium">This removes</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 marker:text-gold-deep">
                <li>
                  The {plural(m, "photo", "photos")} on this property now
                  {read > 0 ? `, and what the assistant wrote about the ${read} it read` : ""}.
                </li>
                {property.flyer?.photoIds?.length ? (
                  <li>The main photo you picked for the flyer. The flyer will start with the new cover.</li>
                ) : null}
              </ul>
            </div>
            <div>
              <p className="font-medium">This stays as it is</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 marker:text-gold-deep">
                <li>{whatStays(property, hasPosts)}</li>
              </ul>
            </div>
            {assistant.configured && n > 0 ? (
              <p className="text-muted-foreground">
                The new photos are not read yet. Reading them is a separate step, about{" "}
                {money(n * PHOTO_READING_ESTIMATE_USD)}.
                {readable < n
                  ? ` This property has ${money(left)} left of its $${assistant.budgetUsd} assistant limit, enough to read about ${readable} of them.`
                  : ""}
              </p>
            ) : null}
            {failure ? (
              <p role="alert" className="rounded-lg bg-error-container px-4 py-3 text-on-error-container">
                {failure}
              </p>
            ) : null}
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep the current photos</AlertDialogCancel>
            <AlertDialogAction disabled={busy || n === 0} onClick={() => void swap()}>
              {progress ?? "Use these instead"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
