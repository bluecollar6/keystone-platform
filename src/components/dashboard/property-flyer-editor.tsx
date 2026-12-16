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
import { NativeSelect } from "@/components/ui/native-select";
import { ChevronDown, Upload } from "lucide-react";
import { pictureForPdf } from "@/lib/design-image";
import { pdfPageToPicture } from "@/lib/pdf-picture";
import { flyerContent, flyerGaps, flyerShows, flyerSizesOf, flyerSpecOf } from "@/lib/flyer-content";
import { FlyerCopyPanel } from "@/components/dashboard/property-flyer-copy";
import { FlyerBrokerageQuestion } from "@/components/dashboard/flyer-brokerage-question";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { checkAd } from "../../../convex/lib/adCheck";
import {
  FLYER_HEADLINE_CHARS,
  FLYER_LAYOUTS,
  FLYER_LAYOUT_SPECS,
  FLYER_LINE_CHARS,
  FLYER_LINK_CHARS,
  FLYER_RIBBONS,
  FLYER_RIBBON_LABELS,
  FLYER_SIZES,
  FLYER_SIZE_LABELS,
  FLYER_TEXT_MAX,
  type FlyerEdits,
  type ReadyLayout,
  type FlyerRibbon,
  type FlyerSize,
  cleanLink,
} from "../../../convex/lib/flyer";
import { type FlyerCopy, cleanFlyerCopy } from "../../../convex/lib/flyerCopy";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Edits = Omit<FlyerEdits, "photoIds"> & { photoIds?: Id<"propertyPhotos">[] };

/** A small drawing of a design: where the photos, the colour band and the words sit on the page. */
function DesignPicture({ layout, color }: { layout: ReadyLayout; color: string }) {
  const photo = "rounded-[1px] bg-foreground/25";
  const line = "h-[2px] rounded bg-foreground/30";
  const hero = { showcase: "h-[50%]", classic: "h-[34%]", gallery: "h-[28%]", story: "h-[26%]" }[layout];
  return (
    <span aria-hidden="true" className="flex h-[66px] w-[51px] shrink-0 flex-col gap-[2px] overflow-hidden rounded-sm border bg-white p-[2px]">
      <span className={`${photo} ${hero} w-full`} />
      <span className="h-[7px] w-full rounded-[1px]" style={{ backgroundColor: color }} />
      {layout === "gallery" ? (
        <span className="grid grid-cols-3 gap-[2px]">
          {[0, 1, 2, 3, 4, 5].map((n) => <span key={n} className={`${photo} h-[7px]`} />)}
        </span>
      ) : null}
      <span className="flex min-h-0 flex-1 gap-[2px]">
        <span className="flex flex-1 flex-col gap-[2px] pt-[1px]">
          {Array.from({ length: layout === "story" ? 7 : layout === "gallery" ? 2 : layout === "showcase" ? 3 : 5 }, (_, n) => (
            <span key={n} className={`${line} ${n % 3 === 2 ? "w-2/3" : "w-full"}`} />
          ))}
        </span>
        {layout === "classic" ? (
          <span className="flex w-[14px] flex-col gap-[2px]">
            {[0, 1, 2].map((n) => <span key={n} className={`${photo} h-[7px]`} />)}
          </span>
        ) : null}
      </span>
      <span className="h-[1px] w-full" style={{ backgroundColor: color }} />
      <span className={`${line} w-1/2`} />
    </span>
  );
}

/** A small drawing of the agent's own copied layout: its panels and photos where they sit, and lines for the words. */
function CopyPicture({ copy, color }: { copy: FlyerCopy; color: string }) {
  const fill = { dark: "#1c2b28", white: "#ffffff", accent: color, second: copy.secondColor ?? color, light: "#f1f3f2" };
  return (
    <span aria-hidden="true" className="relative block h-[66px] w-[51px] shrink-0 overflow-hidden rounded-sm border bg-white">
      {copy.blocks.map((block, index) => (
        <span
          key={index}
          className="absolute"
          style={{
            left: `${block.x * 100}%`,
            top: `${block.y * 100}%`,
            width: `${block.w * 100}%`,
            height: block.kind === "panel" || block.kind === "photo" ? `${block.h * 100}%` : "2px",
            backgroundColor: block.kind === "panel" ? fill[block.color] : block.kind === "photo" ? "#b9c0be" : "#8a9391",
            opacity: block.kind === "panel" || block.kind === "photo" ? 1 : 0.7,
          }}
        />
      ))}
    </span>
  );
}

/** Three joined buttons for small, medium and large. */
function SizePicker({ label, value, onChange }: { label: string; value: FlyerSize; onChange: (size: FlyerSize) => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="text-sm font-medium">{label}</p>
      <div className="mt-2 inline-flex overflow-hidden rounded-md border border-input bg-paper">
        {FLYER_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            aria-pressed={size === value}
            onClick={() => onChange(size)}
            className={`border-r border-input px-3 py-1.5 text-sm transition-colors last:border-r-0 ${size === value ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
          >
            {FLYER_SIZE_LABELS[size]}
          </button>
        ))}
      </div>
    </div>
  );
}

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
  // The page as a picture, or as the PDF itself where the browser could not turn it into one.
  const [preview, setPreview] = useState<{ url: string; picture: boolean } | null>(null);
  const [choosingPhoto, setChoosingPhoto] = useState(false);
  // What the preview last showed. While it differs from what is on the page now, the page is being redrawn.
  const [drawnKey, setDrawnKey] = useState("");
  const [missingPhotos, setMissingPhotos] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [making, setMaking] = useState(false);
  // The words are tucked away behind one small button until asked for.
  const [wordsOpen, setWordsOpen] = useState(false);
  const dirty = useRef(false);
  const latest = useRef<Blob | null>(null);
  // Turning a photo into something a PDF can hold is slow, so each is done once.
  const pictures = useRef(new Map<string, Promise<string | null>>());

  const change = (patch: Partial<Edits>) => {
    dirty.current = true;
    setAgreed(false);
    setEdits((old) => ({ ...old, ...patch }));
  };

  // A layout just copied from the agent's own flyer, shown on the page so they can keep it or not. Nothing is saved while it is tried.
  const [trial, setTrial] = useState<FlyerCopy | null>(null);
  const [copying, setCopying] = useState(false);
  const ownCopy = useMemo(() => cleanFlyerCopy(agent.flyerCopy), [agent.flyerCopy]);
  const agentNow = useMemo(() => (trial ? { ...agent, flyerCopy: trial } : agent), [agent, trial]);
  const editsNow = useMemo(() => (trial ? { ...edits, layout: "custom" as const } : edits), [edits, trial]);
  const spec = flyerSpecOf(agentNow, editsNow);
  const { layout, room } = spec;
  const shows = flyerShows(agent, edits);
  const sizes = flyerSizesOf(agent, edits);
  const content = useMemo(() => flyerContent(property, agentNow, editsNow), [property, agentNow, editsNow]);
  const contentKey = JSON.stringify(content);

  // The photos on the flyer: the agent's own pick, or the first ones on the property.
  const chosen = useMemo(() => {
    const byId = new Map(photos.map((photo) => [photo._id, photo]));
    // The agent's main photo first, then the rest in the property's own order.
    const picked = (edits.photoIds ?? []).flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
    return [...picked, ...photos.filter((photo) => !picked.includes(photo))];
  }, [photos, edits.photoIds]);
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
        .then(async ({ blob, missing }) => {
          const picture = await pdfPageToPicture(blob);
          if (!current) {
            if (picture) URL.revokeObjectURL(picture);
            return;
          }
          latest.current = blob;
          setMissingPhotos(missing);
          setPreview((old) => {
            if (old) URL.revokeObjectURL(old.url);
            return picture ? { url: picture, picture: true } : { url: URL.createObjectURL(blob), picture: false };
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
      toast.success("The flyer is back to the listing's words and your usual design.");
    } catch {
      toast.error("That could not be undone. Try again.");
    }
  }

  async function makeUsual() {
    try {
      await setUsual({ layout, show: shows, textSize: sizes.textSize, photoSize: sizes.photoSize });
      toast.success(`Saved. Every new flyer will start as ${spec.name}, with these sizes.`);
    } catch {
      toast.error("That could not be saved. Try again.");
    }
  }

  const makeMain = (id: Id<"propertyPhotos">) => change({ photoIds: id === photos[0]?._id ? undefined : [id] });

  const brokerageAsked = agent.brokerageGiven === false;
  const blocked = brokerageAsked || stops.length > 0 || (looks.length > 0 && !agreed) || linkProblem;
  const descriptionLeft = room - description.replace(/\s+/g, " ").trim().length;

  return (
    <section id="flyer" aria-labelledby="flyer-heading" className="mt-10 scroll-mt-6">
      <h2 id="flyer-heading" className="text-2xl">
        Flyer
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A one-page flyer to print or send, made from this listing in your colours and fonts. Pick a design; the page
        shown here is exactly what will print. Free, and your choices are kept on this property.{" "}
        <Link href="/dashboard/personalize?show=design" className="font-medium text-primary hover:underline">
          {agent.logoUrl && agent.headshotUrl ? "Change your look or contact line" : "Add your logo and headshot, or change your look"}
        </Link>
        .
      </p>
      {gaps.length > 0 ? (
        <p role="status" className="mt-2 text-sm">
          It will look better with {gaps.join(", ")}. You can still make it now.
        </p>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10">
        {/* ── The page ── */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="relative overflow-hidden rounded-sm bg-white shadow-lg ring-1 ring-foreground/10" style={{ aspectRatio: "612 / 792" }}>
            {preview?.picture ? (
              // eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser, not a static asset
              <img src={preview.url} alt={`Flyer for ${property.address}`} className={`absolute inset-0 h-full w-full transition-opacity ${drawing ? "opacity-60" : ""}`} />
            ) : preview ? (
              <iframe
                key={preview.url}
                title={`Flyer for ${property.address}`}
                src={`${preview.url}#toolbar=0&navpanes=0&view=Fit`}
                className="absolute inset-0 h-full w-full bg-white"
              />
            ) : null}
            {drawing ? (
              <p role="status" className="absolute left-2 top-2 rounded-md bg-card/95 px-2.5 py-1 text-xs shadow-sm ring-1 ring-foreground/[0.07]">
                {preview ? "Updating…" : "Drawing the page…"}
              </p>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Exactly what will print.
            {missingPhotos > 0 ? ` ${missingPhotos === 1 ? "One photo" : `${missingPhotos} photos`} could not be placed on it.` : ""}
          </p>
        </div>

        {/* ── The controls ── */}
        <fieldset disabled={!canEdit} className="min-w-0 space-y-7">
          <legend className="sr-only">Change this flyer</legend>

          <fieldset>
            <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Design</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {FLYER_LAYOUTS.map((value) => (
                <label
                  key={value}
                  title={FLYER_LAYOUT_SPECS[value].blurb}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-2.5 transition-colors hover:border-gold/60 has-[:checked]:border-primary has-[:checked]:bg-primary-container/50 has-[:checked]:ring-1 has-[:checked]:ring-primary"
                >
                  <input type="radio" name="flyer-layout" className="sr-only" checked={layout === value} disabled={Boolean(trial)} onChange={() => change({ layout: value })} />
                  <DesignPicture layout={value} color={content.accentColor} />
                  <span className="text-sm font-medium">{FLYER_LAYOUT_SPECS[value].name}</span>
                </label>
              ))}
              {ownCopy ? (
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-2.5 transition-colors hover:border-gold/60 has-[:checked]:border-primary has-[:checked]:bg-primary-container/50 has-[:checked]:ring-1 has-[:checked]:ring-primary">
                  <input type="radio" name="flyer-layout" className="sr-only" checked={layout === "custom" && !trial} onChange={() => change({ layout: "custom" })} />
                  <CopyPicture copy={ownCopy} color={layout === "custom" ? content.accentColor : ownCopy.accentColor} />
                  <span className="text-sm font-medium">My flyer</span>
                </label>
              ) : (
                // The way in to copying a flyer the agent already uses: a card of its own beside the ready-made designs, so it is not missed.
                <button
                  type="button"
                  aria-label="Use my own flyer: upload one and copy its layout"
                  aria-expanded={copying}
                  onClick={() => setCopying(true)}
                  className="col-span-2 flex items-center gap-3 rounded-lg border border-dashed bg-card p-2.5 text-left transition-colors hover:border-gold/60"
                >
                  <span aria-hidden="true" className="flex h-[66px] w-[51px] shrink-0 items-center justify-center rounded-sm border border-dashed">
                    <Upload className="h-5 w-5 text-muted-foreground" />
                  </span>
                  <span>
                    <span className="block text-sm font-medium">Use my own flyer</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Upload a flyer you already use and every new one is laid out the same way.
                    </span>
                  </span>
                </button>
              )}
            </div>
            {ownCopy && !copying ? (
              <button type="button" className="mt-2 text-xs font-medium text-primary hover:underline" onClick={() => setCopying(true)}>
                Copy a different flyer of yours, or remove My flyer
              </button>
            ) : null}
          </fieldset>

          {copying ? (
            <FlyerCopyPanel
              agent={agent}
              hasCopy={Boolean(ownCopy)}
              trial={trial}
              onTry={setTrial}
              onKept={() => {
                // The kept layout is now the agent's usual one, so this flyer follows it unless it has its own choice.
                if (trial) change({ layout: "custom" });
                else if (edits.layout === "custom") change({ layout: undefined });
                setTrial(null);
                setCopying(false);
              }}
              onClose={() => {
                setTrial(null);
                setCopying(false);
              }}
            />
          ) : null}

          <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
            <div>
              <Label htmlFor="flyer-color">Colour</Label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="flyer-color"
                  type="color"
                  className="h-9 w-11 cursor-pointer rounded-md border border-input bg-paper p-0.5"
                  value={content.accentColor}
                  onChange={(e) => change({ color: e.target.value })}
                />
                {edits.color ? (
                  <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => change({ color: undefined })}>
                    Back to my colour
                  </button>
                ) : null}
              </div>
            </div>
            <SizePicker label="Text size" value={sizes.textSize} onChange={(textSize) => change({ textSize })} />
            {layout === "custom" ? null : (
              <SizePicker label="Photo size" value={sizes.photoSize} onChange={(photoSize) => change({ photoSize })} />
            )}
          </div>

          {photos.length > 0 ? (
            <fieldset>
              <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Main photo</legend>
              <div className="mt-2 flex items-center gap-3">
                {chosen[0]?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                  <img src={chosen[0].url} alt="The main photo on the flyer" className="h-16 w-24 rounded-md object-cover ring-1 ring-foreground/10" />
                ) : null}
                {photos.length > 1 ? (
                  <Button type="button" variant="outline" size="sm" aria-expanded={choosingPhoto} onClick={() => setChoosingPhoto((open) => !open)}>
                    {choosingPhoto ? "Keep this picture" : "Choose a different picture"}
                  </Button>
                ) : null}
              </div>
              {photos.length < spec.photos ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  This design has room for {spec.photos} photos; this property has {photos.length} so far.
                </p>
              ) : null}
              {choosingPhoto ? (
                <ul className="mt-3 flex flex-wrap gap-2 rounded-lg border bg-card p-2.5">
                  {photos.map((photo, index) => {
                    const main = chosen[0]?._id === photo._id;
                    const name = `Photo ${index + 1}${photo.reading?.roomType ? `, ${photo.reading.roomType}` : ""}`;
                    return (
                      <li key={photo._id}>
                        <button
                          type="button"
                          aria-pressed={main}
                          aria-label={main ? `${name}: the main photo` : `${name}: make it the main photo`}
                          className={`block overflow-hidden rounded-md border ${main ? "border-primary ring-2 ring-primary" : "hover:opacity-80"}`}
                          onClick={() => {
                            makeMain(photo._id);
                            setChoosingPhoto(false);
                          }}
                        >
                          {photo.url ? (
                            // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                            <img src={photo.url} alt="" className="h-12 w-[4.5rem] object-cover" loading="lazy" />
                          ) : (
                            <span className="flex h-12 w-[4.5rem] items-center justify-center text-xs">{index + 1}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </fieldset>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="flyer-ribbon">Label on the photo</Label>
              <NativeSelect
                id="flyer-ribbon"
                className="mt-1.5"
                value={edits.ribbon ?? ""}
                onChange={(e) => change({ ribbon: (e.target.value || undefined) as FlyerRibbon | undefined })}
              >
                <option value="">None</option>
                {FLYER_RIBBONS.map((ribbon) => (
                  <option key={ribbon} value={ribbon}>{FLYER_RIBBON_LABELS[ribbon]}</option>
                ))}
              </NativeSelect>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={shows.price} onChange={(e) => change({ show: { ...edits.show, price: e.target.checked } })} />
              Show the asking price
            </label>
            <div>
              <Label htmlFor="flyer-open-house">Open house day and time</Label>
              <Input
                id="flyer-open-house"
                className="mt-1.5"
                maxLength={FLYER_LINE_CHARS}
                aria-describedby="flyer-open-house-hint"
                value={edits.openHouseLine ?? ""}
                onChange={(e) => change({ openHouseLine: e.target.value })}
              />
              {/* Examples under the boxes, never grey text in them: grey text was taken for a saved value. */}
              <p id="flyer-open-house-hint" className="mt-1.5 text-xs text-muted-foreground">For example: Saturday 14 June, 1 to 4 pm</p>
            </div>
            <div>
              <Label htmlFor="flyer-link">Web address for a QR code</Label>
              <Input
                id="flyer-link"
                className="mt-1.5"
                maxLength={FLYER_LINK_CHARS}
                inputMode="url"
                aria-describedby="flyer-link-hint"
                aria-invalid={linkProblem}
                value={edits.qrLink ?? ""}
                onChange={(e) => change({ qrLink: e.target.value })}
              />
              <p id="flyer-link-hint" className="mt-1.5 text-xs text-muted-foreground">For example: yourname.com/12-palm-way</p>
            </div>
          </div>
          <p role={linkProblem ? "alert" : undefined} className={`!mt-1.5 text-xs ${linkProblem ? "font-medium" : "text-muted-foreground"}`}>
            {linkProblem
              ? "That does not look like a web address. Paste the listing's address from your browser, or clear the box."
              : "Both are optional. Leave them empty and the flyer has no open house banner and no QR code."}
          </p>

          <div>
            <Button type="button" variant="outline" size="sm" aria-expanded={wordsOpen} aria-controls="flyer-words" onClick={() => setWordsOpen((open) => !open)}>
              <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${wordsOpen ? "rotate-180" : ""}`} />
              {wordsOpen ? "Close the words" : "Edit the words"}
            </Button>
            {!wordsOpen ? (
              <span role="status" className="ml-2 text-xs text-muted-foreground">
                {wordsChanged ? "Changed for this flyer." : "From your listing."}
                {descriptionLeft < 0 ? " Shortened to fit." : ""}
              </span>
            ) : null}
            {wordsOpen ? (
              <div id="flyer-words" className="mt-3 rounded-lg border bg-card p-4">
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
                    className="mt-1.5 min-h-28"
                    maxLength={FLYER_TEXT_MAX}
                    value={description}
                    onChange={(e) => change({ description: e.target.value })}
                  />
                  <p role="status" className={`mt-1 text-xs ${descriptionLeft < 0 ? "font-medium" : "text-muted-foreground"}`}>
                    {descriptionLeft >= 0
                      ? `Room for about ${descriptionLeft.toLocaleString("en-US")} more characters in this design.`
                      : `About ${Math.abs(descriptionLeft).toLocaleString("en-US")} characters too long for this design, so the page stops at the last sentence that fits. Shorten it, make the text or photo smaller, or choose "More words".`}
                  </p>
                </div>
                <div className="mt-3">
                  <Label htmlFor="flyer-points">Bullet points, one on each line</Label>
                  <Textarea
                    id="flyer-points"
                    className="mt-1.5 min-h-20"
                    value={points.join("\n")}
                    onChange={(e) => change({ points: e.target.value.split("\n") })}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">This design shows the first {spec.points}.</p>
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
              </div>
            ) : null}
          </div>

          <section aria-labelledby="flyer-check-heading" className="rounded-lg border bg-card p-4">
            <h3 id="flyer-check-heading" className="font-display text-lg">Wording check</h3>
            {flags.length === 0 ? (
              <p role="status" className="mt-1 text-sm">
                {brokerageAsked
                  ? "Nothing found. The numbers in the words match the property, and no wording about people or neighbourhoods was spotted."
                  : "Nothing found. Your brokerage name is on the flyer, the numbers in the words match the property, and no wording about people or neighbourhoods was spotted."}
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

      {brokerageAsked ? <FlyerBrokerageQuestion standIn={agent.brokerageName ?? ""} /> : null}
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t pt-6">
        <Button type="button" disabled={making || blocked} onClick={() => void download()}>
          {making ? "Making the flyer…" : "Download the flyer (PDF)"}
        </Button>
        {canEdit ? (
          <>
            <Button type="button" variant="outline" onClick={() => void makeUsual()}>
              Use this design for every new flyer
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
          {brokerageAsked
            ? "Answer the brokerage question above before downloading."
            : stops.length > 0
            ? "Add your brokerage name before this flyer can be downloaded."
            : linkProblem
              ? "Fix or clear the web address before downloading."
              : "Read the wording check above and tick the box, or change the words, before downloading."}
        </p>
      ) : null}
    </section>
  );
}
