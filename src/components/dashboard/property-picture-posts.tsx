"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { loadBitmap } from "@/lib/design-image";
import { loadLookFonts } from "@/lib/look-fonts";
import {
  PICTURE_LINE_CHARS,
  PICTURE_SIZES,
  type PictureAssets,
  type PictureSize,
  drawPicturePost,
  picturePostContent,
  picturePostGaps,
} from "@/lib/picture-post";
import type { api } from "../../../convex/_generated/api";
import { lookOf } from "../../../convex/lib/look";
import { formatPriceCents } from "../../../convex/lib/priceChange";
import {
  SOCIAL_OCCASIONS,
  STAGE_SOCIAL_OCCASIONS,
  type PropertyStage,
  type SocialOccasion,
} from "../../../convex/lib/propertyStages";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;

const LINE_LABEL: Record<SocialOccasion, { label: string; hint: string; needed: boolean }> = {
  just_listed: { label: "A line on the picture (optional)", hint: "For example: Pool home on the canal", needed: false },
  open_house: { label: "Day and time", hint: "For example: Saturday 14 June, 1 to 4 pm", needed: true },
  price_change: { label: "The new price", hint: "For example: Now $379,000", needed: true },
  under_contract: { label: "A line on the picture (optional)", hint: "For example: In 6 days", needed: false },
  sold: { label: "A line on the picture (optional)", hint: "For example: Thank you to my sellers", needed: false },
};

/** How many of the property's photos are offered to choose from. */
const PHOTO_CHOICES = 12;

/**
 * Picture posts: a still picture for Facebook and Instagram, for the occasions
 * that belong to this stage, drawn in the agent's look. Made in the browser,
 * so it is free and always matches what is saved on the property.
 */
export function PicturePostSection({ data, stage, startOn }: { data: Workspace; stage: PropertyStage; startOn?: SocialOccasion }) {
  const { property, photos, agent } = data;
  const allowed = STAGE_SOCIAL_OCCASIONS[stage];
  const savedNote = property.socialPosts && allowed.includes(property.socialPosts.occasion) ? property.socialPosts : undefined;
  // Starts on what is chosen in Social posts above, else what the written posts were for.
  const first = startOn && allowed.includes(startOn) ? startOn : (savedNote?.occasion ?? allowed[0]);
  const [occasion, setOccasion] = useState<SocialOccasion>(first);
  // Start from the details typed for the written posts of this occasion, when they suit a picture; for a price change
  // with none, from the property's price ("Now $379,000"), which the agent can change.
  const lineFor = (which: SocialOccasion) => {
    if (savedNote?.occasion === which && savedNote.note && LINE_LABEL[which].needed) return savedNote.note.slice(0, PICTURE_LINE_CHARS);
    if (which === "price_change" && typeof property.listPrice === "number" && property.listPrice > 0) {
      return `Now ${formatPriceCents(Math.round(property.listPrice * 100))}`;
    }
    return "";
  };
  const [line, setLine] = useState(() => lineFor(first));
  const [size, setSize] = useState<PictureSize>("square");
  const [photoId, setPhotoId] = useState(photos[0]?._id ?? null);
  const [assets, setAssets] = useState<PictureAssets>({ photo: null, headshot: null, logo: null });
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  const look = useMemo(
    () => lookOf(agent),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the look is these four values
    [agent.accentColor, agent.secondColor, agent.fontStyle, agent.postLayout],
  );
  const chosen = photos.find((photo) => photo._id === photoId) ?? photos[0];
  const photoUrl = chosen?.url ?? null;
  const content = useMemo(
    () => picturePostContent(property, agent, occasion, line),
    [property, agent, occasion, line],
  );
  const gaps = picturePostGaps(photos.length, agent);
  const needsLine = LINE_LABEL[occasion].needed && !line.trim();

  // The photo, headshot and logo are fetched once each, not on every keystroke.
  useEffect(() => {
    let current = true;
    void loadBitmap(photoUrl).then((photo) => {
      if (current) setAssets((old) => ({ ...old, photo }));
    });
    return () => {
      current = false;
    };
  }, [photoUrl]);
  useEffect(() => {
    let current = true;
    void Promise.all([loadBitmap(agent.headshotUrl), loadBitmap(agent.logoUrl)]).then(([headshot, logo]) => {
      if (current) setAssets((old) => ({ ...old, headshot, logo }));
    });
    return () => {
      current = false;
    };
  }, [agent.headshotUrl, agent.logoUrl]);

  useEffect(() => {
    let current = true;
    void loadLookFonts(look.fontStyle).then(() => {
      const context = canvas.current?.getContext("2d");
      if (!current || !canvas.current || !context) return;
      const dimensions = PICTURE_SIZES[size];
      canvas.current.width = dimensions.width;
      canvas.current.height = dimensions.height;
      drawPicturePost(context, dimensions, content, look, assets);
      setReady(true);
    });
    return () => {
      current = false;
    };
  }, [assets, content, look, size]);

  async function download() {
    if (needsLine) {
      toast.error(occasion === "open_house" ? "Type the open house day and time first." : "Type the new price first.");
      return;
    }
    if (!canvas.current) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.current?.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no picture");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = content.fileName(size);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      toast.success(
        savedNote
          ? "Picture downloaded. Add it to your post, then paste the words from Social posts above."
          : "Picture downloaded. Add it to your post on Facebook or Instagram.",
      );
    } catch {
      toast.error("The picture could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="pictures" aria-labelledby="pictures-heading" className="mt-10 scroll-mt-6">
      <h2 id="pictures-heading" className="text-2xl">
        Picture posts
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A picture for Facebook and Instagram in your colours and fonts
        {agent.logoUrl ? ", with your logo" : ""}. Free, and it updates as you type.{" "}
        <Link href="/dashboard/personalize?show=design" className="font-medium text-primary hover:underline">
          {agent.logoUrl && agent.headshotUrl ? "Change your look" : "Add your logo and headshot, or change your look"}
        </Link>
        .
      </p>
      {gaps.length > 0 ? (
        <p role="status" className="mt-2 text-sm">
          It will look better with {gaps.join(" and ")}. You can still make it now.
        </p>
      ) : null}

      <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,22rem)_1fr]">
        <div>
          <canvas
            ref={canvas}
            role="img"
            aria-label={`${content.label} picture for ${content.address}`}
            className="w-full rounded-md border bg-muted"
            style={{ aspectRatio: `${PICTURE_SIZES[size].width} / ${PICTURE_SIZES[size].height}` }}
          />
          {!ready ? <p className="mt-1 text-xs text-muted-foreground">Drawing the picture…</p> : null}
        </div>

        <div className="space-y-6">
          {allowed.length > 1 ? (
            <div>
              <Label htmlFor="picture-occasion">What is the picture about?</Label>
              <NativeSelect
                id="picture-occasion"
                className="mt-1.5"
                value={occasion}
                onChange={(e) => {
                  const next = e.target.value as SocialOccasion;
                  setOccasion(next);
                  // A day and time is not a price: the line starts empty, except a price change, which starts with the
                  // new price already known ("Now $X").
                  setLine(next === "price_change" ? lineFor(next) : "");
                }}
              >
                {allowed.map((value) => (
                  <option key={value} value={value}>{SOCIAL_OCCASIONS[value]}</option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          <div>
            <Label htmlFor="picture-line">{LINE_LABEL[occasion].label}</Label>
            <Input
              id="picture-line"
              className="mt-1.5"
              maxLength={PICTURE_LINE_CHARS}
              aria-describedby="picture-line-hint"
              value={line}
              onChange={(e) => setLine(e.target.value)}
            />
            {/* The example under the box, never grey text in it: grey text was taken for a saved value. */}
            <p id="picture-line-hint" className="mt-1.5 text-xs text-muted-foreground">{LINE_LABEL[occasion].hint}</p>
          </div>
          <fieldset>
            <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Shape</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {(Object.keys(PICTURE_SIZES) as PictureSize[]).map((key) => (
                <label
                  key={key}
                  className="flex cursor-pointer flex-col rounded-lg border bg-card px-3.5 py-2 text-sm transition-colors hover:border-gold/60 has-[:checked]:border-primary has-[:checked]:bg-primary-container/50 has-[:checked]:ring-1 has-[:checked]:ring-primary"
                >
                  <input type="radio" name="picture-size" className="sr-only" checked={size === key} onChange={() => setSize(key)} />
                  <span className="font-medium">{PICTURE_SIZES[key].name}</span>
                  <span className="text-xs text-muted-foreground">{PICTURE_SIZES[key].use}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {photos.length > 1 ? (
            <fieldset>
              <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Photo</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {photos.slice(0, PHOTO_CHOICES).map((photo, index) => (
                  <label
                    key={photo._id}
                    className="cursor-pointer overflow-hidden rounded-md border has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary"
                  >
                    <input
                      type="radio"
                      name="picture-photo"
                      className="sr-only"
                      aria-label={`Photo ${index + 1}${photo.reading?.roomType ? `, ${photo.reading.roomType}` : ""}`}
                      checked={chosen?._id === photo._id}
                      onChange={() => setPhotoId(photo._id)}
                    />
                    {photo.url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                      <img src={photo.url} alt="" className="h-14 w-20 object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-14 w-20 items-center justify-center text-xs">{index + 1}</span>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div>
            {needsLine ? (
              <p role="status" className="mb-2 text-sm">
                {occasion === "open_house"
                  ? "Type the open house day and time above to finish the picture."
                  : "Type the new price above to finish the picture."}
              </p>
            ) : null}
            <Button type="button" disabled={saving || !ready || needsLine} onClick={() => void download()}>
              {saving ? "Saving the picture…" : `Download the ${PICTURE_SIZES[size].name.toLowerCase()} picture`}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              Check every fact on the picture before you post it. You post it yourself; nothing is posted for you.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
