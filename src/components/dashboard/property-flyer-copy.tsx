"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation } from "convex/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { preparePastPost } from "@/lib/design-image";
import { sharedColors } from "@/lib/look-palette";
import { pdfPageToPicture } from "@/lib/pdf-picture";
import { api } from "../../../convex/_generated/api";
import { FLYER_COPY_ESTIMATE_USD, type FlyerCopy } from "../../../convex/lib/flyerCopy";

type Picked = { picture: Blob; colors: string[]; preview: string };

/** A flyer as one picture the assistant can look at. A PDF's first page is drawn first. */
async function readFlyerFile(file: File): Promise<Picked | null> {
  let source: Blob = file;
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const page = await pdfPageToPicture(file, 1400);
    if (!page) return null;
    try {
      source = await (await fetch(page)).blob();
    } finally {
      URL.revokeObjectURL(page);
    }
  }
  const ready = await preparePastPost(source, 1400);
  if (!ready) return null;
  return { picture: ready.picture, colors: sharedColors([ready.colors], 12), preview: URL.createObjectURL(ready.picture) };
}

/**
 * "Have a flyer you already like?" The agent uploads one of their own past
 * flyers; the assistant writes down its layout; the page beside this shows the
 * current listing drawn that way; and the agent keeps it or not.
 *
 * `onTry` hands the editor a layout to show (null to stop showing it).
 */
export function FlyerCopyPanel({
  hasCopy,
  trial,
  onTry,
  onKept,
  onClose,
}: {
  /** The agent already has a copied layout. */
  hasCopy: boolean;
  /** The layout being tried on the page now, if any. */
  trial: FlyerCopy | null;
  onTry: (copy: FlyerCopy | null) => void;
  onKept: () => void;
  onClose: () => void;
}) {
  const read = useAction(api.flyerCopyActions.read);
  const saveCopy = useMutation(api.propertyFlyer.saveCopy);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState<"" | "opening" | "reading" | "saving">("");
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const preview = picked?.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setProblem("");
    onTry(null);
    setBusy("opening");
    const ready = await readFlyerFile(file);
    setBusy("");
    if (!ready) {
      setPicked(null);
      setProblem("That file could not be opened. Use a JPG, PNG or PDF of your flyer.");
      return;
    }
    setPicked(ready);
  }

  async function copyIt() {
    if (!picked) return;
    setBusy("reading");
    setProblem("");
    try {
      const result = await read({
        picture: { data: await picked.picture.arrayBuffer(), contentType: picked.picture.type },
        measuredColors: picked.colors,
      });
      if (!result.ok) setProblem(result.message);
      else onTry(result.copy);
    } catch {
      setProblem("The flyer could not be read. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function keep() {
    if (!trial) return;
    setBusy("saving");
    try {
      const result = await saveCopy({ copy: trial });
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      toast.success("Saved as My flyer. Every new flyer will start in this layout.");
      onKept();
    } catch {
      setProblem("That could not be saved. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function forget() {
    setBusy("saving");
    try {
      await saveCopy({ copy: null });
      toast.success("Your copied layout was removed. The ready-made designs are still here.");
      onKept();
    } catch {
      setProblem("That could not be removed. Try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section aria-labelledby="flyer-copy-heading" className="rounded-lg border bg-card p-4">
      <h3 id="flyer-copy-heading" className="font-display text-lg">Copy the layout of a flyer you already use</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Upload one of your own flyers. The assistant notes where the photos, address, price and your details sit, and its
        colours, and draws this listing the same way. Its old photos and wording are not kept. Lettering is the closest
        match of ours, and artwork that is not a plain block of colour is left out.
      </p>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        aria-label="A flyer you already use"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="mt-3 flex flex-wrap items-start gap-3">
        {picked ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser, not a static asset
          <img src={picked.preview} alt="The flyer you uploaded" className="h-40 w-auto rounded-sm shadow-soft ring-1 ring-foreground/10" />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          {trial ? (
            <>
              <p role="status" className="text-sm">
                {trial.summary || "Your flyer's layout was copied."} The page on this screen now shows this listing drawn that way.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={busy !== ""} onClick={() => void keep()}>
                  {busy === "saving" ? "Saving…" : "Use this for my flyers"}
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={busy !== ""} onClick={() => onTry(null)}>
                  Not right, discard it
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button type="button" size="sm" variant="outline" disabled={busy !== ""} onClick={() => input.current?.click()}>
                {busy === "opening" ? "Opening…" : picked ? "Choose a different flyer" : "Choose a flyer (JPG, PNG or PDF)"}
              </Button>
              {picked ? (
                <Button type="button" size="sm" disabled={busy !== ""} onClick={() => void copyIt()}>
                  {busy === "reading" ? "Reading your flyer…" : `Copy this layout for about $${FLYER_COPY_ESTIMATE_USD.toFixed(2)}`}
                </Button>
              ) : null}
              {busy === "reading" ? <p role="status" className="text-xs text-muted-foreground">This takes about half a minute.</p> : null}
            </>
          )}
          {problem ? <p role="alert" className="text-sm font-medium">{problem}</p> : null}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-4 border-t pt-3">
        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={onClose}>
          Close
        </button>
        {hasCopy && !trial ? (
          <button type="button" className="text-xs font-medium text-primary hover:underline" disabled={busy !== ""} onClick={() => void forget()}>
            Remove my copied layout
          </button>
        ) : null}
      </div>
    </section>
  );
}
