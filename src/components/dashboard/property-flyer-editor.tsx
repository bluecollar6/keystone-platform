"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pictureForPdf } from "@/lib/design-image";
import { flyerContent, flyerGaps, flyerLayoutOf, flyerShows } from "@/lib/flyer-content";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { checkAd } from "../../../convex/lib/adCheck";
import {
  FLYER_HEADLINE_CHARS,
  FLYER_LAYOUTS,
  FLYER_LAYOUT_SPECS,
  FLYER_LINE_CHARS,
  FLYER_LINK_CHARS,
  FLYER_SHOW_KEYS,
  FLYER_TEXT_MAX,
  type FlyerEdits,
  type FlyerShow,
  cleanLink,
} from "../../../convex/lib/flyer";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Edits = Omit<FlyerEdits, "photoIds"> & { photoIds?: Id<"propertyPhotos">[] };

const SHOW_LABELS: Record<keyof FlyerShow, string> = {
  price: "The asking price",
  points: "The bullet points",
  headshot: "My headshot",
  logo: "My logo",
};

const FLAG_TITLES = { brokerage: "Brokerage name", fair_housing: "Fair housing", fact: "Check this fact" } as const;

/** How long to wait after the last change before redrawing the preview or saving. */
const PREVIEW_WAIT = 600;
const SAVE_WAIT = 900;

/**
 * The flyer editor: a real preview of the page on one side, and on the other
 * the layout, photos, words and pieces of this property's flyer. Changes are
 * saved to the property as the agent makes them, and never touch the approved
 * listing description.
 */
export function FlyerEditor({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property, photos, agent } = data;
  const saveFlyer = useMutation(api.propertyFlyer.save);
  const acceptCheck = useMutation(api.propertyFlyer.acceptCheck);
  const setUsual = useMutation(api.propertyFlyer.setUsual);

  const [edits, setEdits] = useState<Edits>(() => {
    const { updatedAt: _updatedAt, accepted: _accepted, ...saved } = property.flyer ?? { updatedAt: 0 };
    return saved;
  });
  const [saveState, setSaveState] = useState<"" | "saving" | "saved" | "failed">("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // What the preview last showed. While it differs from what is on the page now, the page is being redrawn.
  const [drawnKey, setDrawnKey] = useState("");
  const [missingPhotos, setMissingPhotos] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [making, setMaking] = useState(false);
  const dirty = useRef(false);
  const latest = useRef<Blob | null>(null);
  // Turning a photo into something a PDF can hold is slow, so each is done once.
  const pictures = useRef(new Map<string, Promise<string | null>>());

  const change = (patch: Partial<Edits>) => {
    dirty.current = true;
    setAgreed(false);
    setEdits((old) => ({ ...old, ...patch }));
  };

  const layout = flyerLayoutOf(agent, edits);
  const spec = FLYER_LAYOUT_SPECS[layout];
  const shows = flyerShows(agent, edits);
  const content = useMemo(() => flyerContent(property, agent, edits), [property, agent, edits]);
  const contentKey = JSON.stringify(content);

  // The photos on the flyer: the agent's own pick, or the first ones on the property.
  const chosen = useMemo(() => {
    const byId = new Map(photos.map((photo) => [photo._id, photo]));
    const picked = (edits.photoIds ?? []).flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
    return picked.length ? picked : photos.slice(0, spec.photos);
  }, [photos, edits.photoIds, spec.photos]);
  const usedUrls = chosen.slice(0, spec.photos).flatMap((photo) => (photo.url ? [photo.url] : []));
  const usedKey = usedUrls.join("|");
  const pageKey = [contentKey, usedKey, agent.logoUrl, agent.headshotUrl].join("|");
  const drawing = drawnKey !== pageKey;

  const headline = edits.headline ?? property.headline ?? "";
  const description = edits.description ?? property.description ?? "";
  const points = edits.points ?? property.sellingPoints ?? [];
  const wordsChanged = edits.headline !== undefined || edits.description !== undefined || edits.points !== undefined;
  const linkProblem = Boolean(edits.qrLink?.trim()) && !cleanLink(edits.qrLink);

  const flags = useMemo(
    () =>
      checkAd({
        texts: [headline, description, ...(shows.points ? points : []), edits.openHouseLine],
        facts: property,
        brokerageName: agent.brokerageName,
      }),
    [headline, description, points, shows.points, edits.openHouseLine, property, agent.brokerageName],
  );
  const stops = flags.filter((flag) => flag.level === "stop");
  const looks = flags.filter((flag) => flag.level === "look");
  const gaps = flyerGaps(property, photos.length, agent, edits);

  // ── Saving, a moment after the last change ──
  useEffect(() => {
    if (!dirty.current || !canEdit) return;
    const timer = window.setTimeout(() => {
      dirty.current = false;
      setSaveState("saving");
      saveFlyer({ id: property._id, flyer: edits })
        .then(() => setSaveState("saved"))
        .catch(() => setSaveState("failed"));
    }, SAVE_WAIT);
    return () => window.clearTimeout(timer);
  }, [edits, canEdit, property._id, saveFlyer]);

  // ── The preview: the real PDF, redrawn a moment after the last change ──
  async function draw(): Promise<{ blob: Blob; missing: number }> {
    const picture = (url: string, options: Parameters<typeof pictureForPdf>[1]) => {
      const key = `${url}|${options?.round ? "round" : ""}`;
      let pending = pictures.current.get(key);
      if (!pending) {
        pending = pictureForPdf(url, options);
        pictures.current.set(key, pending);
      }
      return pending;
    };
    const [images, logo, headshot, qr, { renderFlyer }] = await Promise.all([
      Promise.all(usedUrls.map((url) => picture(url, { photo: true, edge: 1600 }))),
      content.showLogo && agent.logoUrl ? picture(agent.logoUrl, {}) : null,
      content.showHeadshot && agent.headshotUrl ? picture(agent.headshotUrl, { round: true, edge: 300 }) : null,
      content.qrLink
        ? import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(content.qrLink, { margin: 0, width: 300, errorCorrectionLevel: "M" }))
        : null,
      import("@/components/dashboard/property-flyer-pdf"),
    ]);
    const usable = images.filter((image): image is string => image !== null);
    const blob = await renderFlyer(content, { photos: usable, logo, headshot, qr });
    return { blob, missing: images.length - usable.length };
  }

  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      draw()
        .then(({ blob, missing }) => {
          if (!current) return;
          latest.current = blob;
          setMissingPhotos(missing);
          setPreviewUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return URL.createObjectURL(blob);
          });
        })
        .catch(() => {
          if (current) latest.current = null;
        })
        .finally(() => {
          if (current) setDrawnKey(pageKey);
        });
    }, PREVIEW_WAIT);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redrawn when what is on the page changes
  }, [pageKey]);

  async function download() {
    setMaking(true);
    try {
      // Anything still waiting to be saved goes first, so the record matches the file.
      if (dirty.current && canEdit) {
        dirty.current = false;
        await saveFlyer({ id: property._id, flyer: edits });
        setSaveState("saved");
      }
      if (looks.length > 0 && canEdit) {
        await acceptCheck({ id: property._id, flags: looks.map((flag) => `${FLAG_TITLES[flag.kind]}: ${flag.found}`) });
      }
      const blob = !drawing && latest.current ? latest.current : (await draw()).blob;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = content.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      toast.success("Flyer downloaded. Open it to print or send.");
    } catch {
      toast.error("The flyer could not be made. Try again.");
    } finally {
      setMaking(false);
    }
  }

  async function startAgain() {
    try {
      dirty.current = false;
      await saveFlyer({ id: property._id, flyer: null });
      setEdits({});
      setAgreed(false);
      setSaveState("");
      toast.success("The flyer is back to the listing's words and your usual layout.");
    } catch {
      toast.error("That could not be undone. Try again.");
    }
  }

  async function makeUsual() {
    try {
      await setUsual({ layout, show: shows });
      toast.success(`Saved. Every new flyer will start with the ${spec.name} layout and these pieces.`);
    } catch {
      toast.error("That could not be saved. Try again.");
    }
  }

  function togglePhoto(id: Id<"propertyPhotos">) {
    // Only the photos this layout has room for count as "on the flyer".
    const ids = chosen.slice(0, spec.photos).map((photo) => photo._id);
    if (ids.includes(id)) {
      // Taking away the last photo would leave the flyer with none of the agent's choosing, so the first ones come back.
      const rest = ids.filter((other) => other !== id);
      change({ photoIds: rest.length ? rest : undefined });
    } else if (spec.photos === 1) {
      change({ photoIds: [id] });
    } else if (ids.length >= spec.photos) {
      toast.error(`This layout holds ${spec.photos} photos. Take one off first, or choose Photo gallery for more.`);
    } else {
      change({ photoIds: [...ids, id] });
    }
  }

  const makeLarge = (id: Id<"propertyPhotos">) =>
    change({ photoIds: [id, ...chosen.map((photo) => photo._id).filter((other) => other !== id)] });

  const blocked = stops.length > 0 || (looks.length > 0 && !agreed) || linkProblem;
  const descriptionLeft = spec.descriptionChars - description.replace(/\s+/g, " ").trim().length;

  return (
    <section id="flyer" aria-labelledby="flyer-heading" className="mt-10 scroll-mt-6 border-t pt-6">
      <h2 id="flyer-heading" className="text-lg font-semibold">
        Flyer
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A one-page flyer to print or send, in your colours and fonts. Change the layout, photos and words here; the
        page shown here is exactly what will print. Free, and your changes are kept on this property.{" "}
        <Link href="/dashboard/personalize#design" className="font-medium text-primary hover:underline">
          {agent.logoUrl && agent.headshotUrl ? "Change your look or contact line" : "Add your logo and headshot, or change your look"}
        </Link>
        .
      </p>
      {gaps.length > 0 ? (
        <p role="status" className="mt-2 text-sm">
          It will look better with {gaps.join(", ")}. You can still make it now.
        </p>
      ) : null}

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        {/* ── The page ── */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="relative overflow-hidden rounded-md border bg-muted" style={{ aspectRatio: "612 / 792" }}>
            {previewUrl ? (
              <iframe
                key={previewUrl}
                title={`Flyer for ${property.address}`}
                src={`${previewUrl}#toolbar=0&navpanes=0&view=Fit`}
                className="absolute inset-0 h-full w-full bg-white"
              />
            ) : null}
            {drawing ? (
              <p role="status" className="absolute left-2 top-2 rounded bg-background/90 px-2 py-1 text-xs shadow">
                {previewUrl ? "Updating the page…" : "Drawing the page…"}
              </p>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            This is the real page. If it stays blank on a phone, download the flyer to see it.
            {missingPhotos > 0 ? ` ${missingPhotos === 1 ? "One photo" : `${missingPhotos} photos`} could not be placed on it.` : ""}
          </p>
        </div>

        {/* ── The controls ── */}
        <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
          <legend className="sr-only">Change this flyer</legend>

          <fieldset>
            <legend className="text-sm font-semibold">Layout</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {FLYER_LAYOUTS.map((value) => (
                <label
                  key={value}
                  className="cursor-pointer rounded-md border px-3 py-2 has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary"
                >
                  <input type="radio" name="flyer-layout" className="sr-only" checked={layout === value} onChange={() => change({ layout: value })} />
                  <span className="block text-sm font-medium">{FLYER_LAYOUT_SPECS[value].name}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{FLYER_LAYOUT_SPECS[value].blurb}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {photos.length > 0 ? (
            <fieldset>
              <legend className="text-sm font-semibold">Photos</legend>
              <p className="text-xs text-muted-foreground">
                This layout uses {spec.photos === 1 ? "one photo. Click the one you want" : `${spec.photos} photos. Click a photo to put it on or take it off`}.
                {spec.photos > 1 ? " Number 1 is the large one." : ""}
                {photos.length < spec.photos ? ` This property has ${photos.length === 1 ? "one photo" : `${photos.length} photos`} so far, so the page will have empty space. Add more photos, or choose Big photo.` : ""}
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {photos.map((photo, index) => {
                  const place = chosen.findIndex((other) => other._id === photo._id);
                  const used = place !== -1 && place < spec.photos;
                  const name = `Photo ${index + 1}${photo.reading?.roomType ? `, ${photo.reading.roomType}` : ""}`;
                  return (
                    <li key={photo._id} className="w-20">
                      <button
                        type="button"
                        aria-pressed={used}
                        aria-label={used ? `${name}: number ${place + 1} on the flyer. Take it off` : `${name}: put it on the flyer`}
                        className={`relative block overflow-hidden rounded-md border ${used ? "border-primary ring-2 ring-primary" : "opacity-70"}`}
                        onClick={() => togglePhoto(photo._id)}
                      >
                        {photo.url ? (
                          // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                          <img src={photo.url} alt="" className="h-14 w-20 object-cover" loading="lazy" />
                        ) : (
                          <span className="flex h-14 w-20 items-center justify-center text-xs">{index + 1}</span>
                        )}
                        {used ? (
                          <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                            {place + 1}
                          </span>
                        ) : null}
                      </button>
                      {used && place > 0 ? (
                        <button type="button" className="mt-0.5 w-full text-xs font-medium text-primary hover:underline" onClick={() => makeLarge(photo._id)}>
                          Make it large
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ) : null}

          <fieldset>
            <legend className="text-sm font-semibold">Words on this flyer</legend>
            <p className="text-xs text-muted-foreground">
              These start as your approved listing words. Changing them here changes this flyer only.
            </p>
            <div className="mt-2">
              <Label htmlFor="flyer-headline">Headline</Label>
              <Input
                id="flyer-headline"
                className="mt-1.5"
                maxLength={FLYER_HEADLINE_CHARS}
                value={headline}
                onChange={(e) => change({ headline: e.target.value })}
              />
            </div>
            <div className="mt-3">
              <Label htmlFor="flyer-description">Description</Label>
              <Textarea
                id="flyer-description"
                className="mt-1.5 min-h-32"
                maxLength={FLYER_TEXT_MAX}
                value={description}
                onChange={(e) => change({ description: e.target.value })}
              />
              <p role="status" className={`mt-1 text-xs ${descriptionLeft < 0 ? "font-medium" : "text-muted-foreground"}`}>
                {descriptionLeft >= 0
                  ? `Room for about ${descriptionLeft.toLocaleString("en-US")} more characters in this layout.`
                  : `About ${Math.abs(descriptionLeft).toLocaleString("en-US")} characters too long for this layout, so the page stops at the last sentence that fits. Shorten it, or choose "More words".`}
              </p>
            </div>
            <div className="mt-3">
              <Label htmlFor="flyer-points">Bullet points, one on each line</Label>
              <Textarea
                id="flyer-points"
                className="mt-1.5 min-h-24"
                value={points.join("\n")}
                onChange={(e) => change({ points: e.target.value.split("\n") })}
              />
              <p className="mt-1 text-xs text-muted-foreground">This layout shows the first {spec.points}.</p>
            </div>
            {wordsChanged ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => change({ headline: undefined, description: undefined, points: undefined })}
              >
                Put back the listing&apos;s words
              </Button>
            ) : null}
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">What is on it</legend>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {FLYER_SHOW_KEYS.map((key) => {
                const unavailable = (key === "logo" && !agent.logoUrl) || (key === "headshot" && !agent.headshotUrl);
                return (
                  <label key={key} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={shows[key] && !unavailable}
                      disabled={unavailable}
                      onChange={(e) => change({ show: { ...edits.show, [key]: e.target.checked } })}
                    />
                    {SHOW_LABELS[key]}
                    {unavailable ? <span className="text-xs text-muted-foreground">(not added yet)</span> : null}
                  </label>
                );
              })}
            </div>
            <div className="mt-3">
              <Label htmlFor="flyer-open-house">Open house day and time (optional)</Label>
              <Input
                id="flyer-open-house"
                className="mt-1.5"
                maxLength={FLYER_LINE_CHARS}
                placeholder="Saturday 14 June, 1 to 4 pm"
                value={edits.openHouseLine ?? ""}
                onChange={(e) => change({ openHouseLine: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">Adds an open house banner under the address. Leave it empty for none.</p>
            </div>
            <div className="mt-3">
              <Label htmlFor="flyer-link">Web address for a QR code (optional)</Label>
              <Input
                id="flyer-link"
                className="mt-1.5"
                maxLength={FLYER_LINK_CHARS}
                inputMode="url"
                placeholder="yourname.com/12-palm-way"
                aria-invalid={linkProblem}
                value={edits.qrLink ?? ""}
                onChange={(e) => change({ qrLink: e.target.value })}
              />
              <p role={linkProblem ? "alert" : undefined} className={`mt-1 text-xs ${linkProblem ? "font-medium" : "text-muted-foreground"}`}>
                {linkProblem
                  ? "That does not look like a web address. Paste the listing's address from your browser, or clear the box."
                  : "Paste the listing's page. People scan the code on the flyer with their phone to open it."}
              </p>
            </div>
          </fieldset>

          <section aria-labelledby="flyer-check-heading" className="rounded-md border p-3">
            <h3 id="flyer-check-heading" className="text-sm font-semibold">Wording check</h3>
            {flags.length === 0 ? (
              <p role="status" className="mt-1 text-sm">
                Nothing found. Your brokerage name is on the flyer, the numbers in the words match the property, and no
                wording about people or neighbourhoods was spotted.
              </p>
            ) : (
              <ul role="status" className="mt-2 space-y-2">
                {flags.map((flag) => (
                  <li key={`${flag.kind}-${flag.found}`} className="text-sm">
                    <span className="font-medium">
                      {FLAG_TITLES[flag.kind]}
                      {flag.found ? `: “${flag.found}”` : ""}
                    </span>
                    <span className="block text-muted-foreground">{flag.why}</span>
                    {flag.kind === "brokerage" ? (
                      <Link href="/dashboard/personalize" className="font-medium text-primary hover:underline">
                        Add your brokerage name
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {looks.length > 0 && stops.length === 0 ? (
              <label className="mt-3 flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                I have read {looks.length === 1 ? "this" : "these"} and the flyer is right as it is
              </label>
            ) : null}
            <p className="mt-2 text-xs text-muted-foreground">
              This looks for known wording and wrong numbers. It is not a legal review, so read the flyer yourself before
              you send it.
            </p>
          </section>
        </fieldset>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button type="button" disabled={making || blocked} onClick={() => void download()}>
          {making ? "Making the flyer…" : "Download the flyer (PDF)"}
        </Button>
        {canEdit ? (
          <>
            <Button type="button" variant="outline" onClick={() => void makeUsual()}>
              Use this layout and these ticks for every new flyer
            </Button>
            {property.flyer || Object.keys(edits).length > 0 ? (
              <Button type="button" variant="ghost" onClick={() => void startAgain()}>
                Start again from the listing
              </Button>
            ) : null}
          </>
        ) : null}
        <span role="status" className="text-sm text-muted-foreground">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Changes saved" : saveState === "failed" ? "Your last change did not save. Change something to try again." : ""}
        </span>
      </div>
      {blocked ? (
        <p role="status" className="mt-2 text-sm">
          {stops.length > 0
            ? "Add your brokerage name before this flyer can be downloaded."
            : linkProblem
              ? "Fix or clear the web address before downloading."
              : "Read the wording check above and tick the box, or change the words, before downloading."}
        </p>
      ) : null}
    </section>
  );
}
