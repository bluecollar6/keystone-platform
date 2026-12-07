"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation } from "convex/react";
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
import { cropPicture, prepareHeadshot, preparePastPost } from "@/lib/design-image";
import type { FlyerAgent } from "@/lib/flyer-content";
import { sharedColors } from "@/lib/look-palette";
import { pdfPageToPicture } from "@/lib/pdf-picture";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  FLYER_COPY_ESTIMATE_USD,
  FLYER_DETAIL_FIELDS,
  FLYER_DETAIL_LABELS,
  type FlyerCopy,
  type FlyerDetailField,
  type FlyerDetails,
} from "../../../convex/lib/flyerCopy";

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

type FoundPicture = { kind: "headshot" | "logo"; blob: Blob; url: string };
/** What the flyer says about its agent that Personalize has no answer for yet. */
type Found = { details: { field: FlyerDetailField; value: string }[]; pictures: FoundPicture[]; kept: string[] };

/**
 * The agent's printed details and their portrait and logo cut from the page,
 * for the lines Personalize still has empty. Whatever the agent has already
 * filled in is theirs: it is never offered again and never replaced.
 */
async function findOnFlyer(picture: Blob, copy: FlyerCopy, details: FlyerDetails, agent: FlyerAgent): Promise<Found> {
  const lines = FLYER_DETAIL_FIELDS.flatMap((field) => {
    const value = details[field];
    return value && !agent[field]?.trim() ? [{ field, value }] : [];
  });
  const pictures: FoundPicture[] = [];
  for (const kind of ["headshot", "logo"] as const) {
    const box = copy.blocks.find((block) => block.kind === kind);
    if (!box || (kind === "logo" ? agent.logoUrl : agent.headshotUrl)) continue;
    try {
      const cut = await cropPicture(picture, box, { clearPaleBackground: kind === "logo" });
      const blob = cut && kind === "headshot" ? await prepareHeadshot(cut) : cut;
      if (blob) pictures.push({ kind, blob, url: URL.createObjectURL(blob) });
    } catch {
      // A picture that cannot be cut out is simply not offered.
    }
  }
  // What the flyer also shows but the agent has already filled in: named in the pop-up so nothing looks missed.
  const kept = [
    ...FLYER_DETAIL_FIELDS.filter((field) => details[field] && agent[field]?.trim()).map((field) => FLYER_DETAIL_LABELS[field].toLowerCase()),
    ...(["headshot", "logo"] as const).filter((kind) => copy.blocks.some((block) => block.kind === kind) && (kind === "logo" ? agent.logoUrl : agent.headshotUrl)),
  ];
  return { details: lines, pictures, kept };
}

/**
 * "Have a flyer you already like?" The agent uploads one of their own past
 * flyers; the assistant writes down its layout; the page beside this shows the
 * current listing drawn that way; and the agent keeps it or not.
 *
 * The same reading also finds the agent's own printed details, portrait and
 * logo. When Personalize still has gaps those could fill, a pop-up asks whether
 * to use them; an agent whose Personalize is already filled in is not asked,
 * and their own details stay as they are.
 *
 * `onTry` hands the editor a layout to show (null to stop showing it).
 */
export function FlyerCopyPanel({
  agent,
  place = "flyer",
  onFilled,
  hasCopy,
  trial,
  onTry,
  onKept,
  onClose,
}: {
  /** What Personalize holds for this agent now, so only what is new is offered. */
  agent: FlyerAgent;
  /** Where the panel is shown. On a property's flyer the copied layout is drawn on the page; in Personalize there is no page to show it on. */
  place?: "flyer" | "personalize";
  /** Told which contact details were just saved to Personalize, so a form on screen can show them. */
  onFilled?: (details: FlyerDetails) => void;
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
  const fillDetails = useMutation(api.personalize.fillDetails);
  const generateUploadUrl = useMutation(api.personalize.generateDesignUploadUrl);
  const setImage = useMutation(api.personalize.setDesignImage);
  const [found, setFound] = useState<Found | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState<"" | "opening" | "reading" | "saving">("");
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const preview = picked?.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => found?.pictures.forEach((picture) => URL.revokeObjectURL(picture.url)), [found]);
  const tickedCount = found ? [...found.details.map((line) => line.field), ...found.pictures.map((picture) => picture.kind)].filter((key) => ticked[key]).length : 0;
  const [filling, setFilling] = useState(false);

  /** Save the ticked details and pictures to Personalize. Returns how many were saved and how many failed. */
  async function saveTicked(): Promise<{ saved: number; failed: number }> {
    if (!found) return { saved: 0, failed: 0 };
    let saved = 0;
    let failed = 0;
    const lines = found.details.filter((line) => ticked[line.field]);
    if (lines.length) {
      try {
        const result = await fillDetails(Object.fromEntries(lines.map((line) => [line.field, line.value])));
        onFilled?.(Object.fromEntries(lines.filter((line) => result.saved.includes(line.field)).map((line) => [line.field, line.value])));
        saved += result.saved.length;
        failed += lines.length - result.saved.length;
      } catch {
        failed += lines.length;
      }
    }
    for (const picture of found.pictures.filter((item) => ticked[item.kind])) {
      try {
        const uploadUrl = await generateUploadUrl({});
        const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": picture.blob.type }, body: picture.blob });
        if (!response.ok) throw new Error("upload failed");
        const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
        const result = await setImage({ kind: picture.kind, storageId });
        if (result.ok) saved++;
        else failed++;
      } catch {
        failed++;
      }
    }
    return { saved, failed };
  }
  const savedWords = ({ saved, failed }: { saved: number; failed: number }) =>
    `${saved ? ` ${saved === 1 ? "One detail was" : `${saved} details were`} added to Personalize.` : ""}${failed ? ` ${failed === 1 ? "One" : failed} could not be saved; add ${failed === 1 ? "it" : "them"} in Personalize.` : ""}`;

  async function fillPersonalize() {
    setFilling(true);
    try {
      const outcome = await saveTicked();
      if (outcome.saved) toast.success(savedWords(outcome).trim());
      else toast.error("Those details could not be saved. Type them in Personalize instead.");
      setFound(null);
    } finally {
      setFilling(false);
    }
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setProblem("");
    onTry(null);
    setFound(null);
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
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      const onFlyer = await findOnFlyer(picked.picture, result.copy, result.details ?? {}, agent);
      setFound(onFlyer.details.length || onFlyer.pictures.length ? onFlyer : null);
      setTicked(Object.fromEntries([...onFlyer.details.map((line) => line.field), ...onFlyer.pictures.map((picture) => picture.kind)].map((key) => [key, true])));
      onTry(result.copy);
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
        colours, and {place === "flyer" ? "draws this listing the same way" : "lays out your new flyers the same way"}. If Personalize is missing your name, phone, brokerage, headshot or
        logo, it offers to fill them in from the flyer. Its old photos and wording are not kept. Lettering is the closest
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
                {trial.summary || "Your flyer's layout was copied."}{" "}
                {place === "flyer"
                  ? "The page on this screen now shows this listing drawn that way."
                  : "Keep it and every new flyer starts in this layout. You can see it on any property, under Marketing, then Flyer."}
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
      <AlertDialog open={Boolean(found)} onOpenChange={(open) => (open || filling ? undefined : setFound(null))}>
        <AlertDialogContent className="data-[size=default]:sm:max-w-lg [&>*]:min-w-0">
          <AlertDialogHeader>
            <AlertDialogTitle>Use the details on this flyer to fill in Personalize?</AlertDialogTitle>
            <AlertDialogDescription>
              Your flyer shows these, and Personalize does not have them yet. Say yes and they go on everything made for
              you. Untick anything that is wrong. What you have already filled in stays as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="space-y-2.5">
            {(found?.details ?? []).map((line) => (
              <li key={line.field}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-primary"
                    checked={Boolean(ticked[line.field])}
                    onChange={(e) => setTicked((now) => ({ ...now, [line.field]: e.target.checked }))}
                  />
                  <span className="min-w-0 break-words">
                    <span className="text-muted-foreground">{FLYER_DETAIL_LABELS[line.field]}: </span>
                    <span className="font-medium">{line.value}</span>
                  </span>
                </label>
              </li>
            ))}
            {(found?.pictures ?? []).map((picture) => (
              <li key={picture.kind}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={Boolean(ticked[picture.kind])}
                    onChange={(e) => setTicked((now) => ({ ...now, [picture.kind]: e.target.checked }))}
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element -- cut from the uploaded flyer in the browser */}
                  <img
                    src={picture.url}
                    alt=""
                    className={picture.kind === "headshot" ? "h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-foreground/10" : "h-10 max-w-24 shrink-0 rounded-sm bg-white object-contain ring-1 ring-foreground/10"}
                  />
                  <span className="min-w-0">
                    <span className="font-medium">{picture.kind === "headshot" ? "Your headshot" : "Your logo"}</span>
                    <span className="block text-xs text-muted-foreground">
                      Cut from this flyer, so the original file will be sharper.
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {found?.kept.length ? (
            <p className="text-xs text-muted-foreground">
              Also on the flyer, but you have already filled {found.kept.length === 1 ? "this" : "these"} in, so yours{" "}
              {found.kept.length === 1 ? "stays" : "stay"}: {found.kept.join(", ")}.
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={filling}>No thanks</AlertDialogCancel>
            <AlertDialogAction
              disabled={filling || tickedCount === 0}
              onClick={(event) => {
                event.preventDefault();
                void fillPersonalize();
              }}
            >
              {filling ? "Saving…" : "Yes, fill them in"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
