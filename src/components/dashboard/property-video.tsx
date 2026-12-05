"use client";

import { useState } from "react";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { VideoStudio } from "@/components/dashboard/property-video-studio";
import { api } from "../../../convex/_generated/api";
import { etaText } from "../../../convex/lib/propertyVideo";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * The promo video for one property. Two paid steps, each with its price on
 * the button: plan the film, then make it. Progress comes from the property's
 * own record, which the server keeps up to date, so the page can be closed
 * while the film is made.
 */
export function VideoSection({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property, video: info } = data;
  const video = property.video;
  const plan = useAction(api.propertyVideoActions.plan);
  const make = useAction(api.propertyVideoActions.make);
  const refresh = useAction(api.propertyVideoActions.refresh);
  const [busy, setBusy] = useState(false);
  const [studio, setStudio] = useState(false);

  async function run(work: () => Promise<{ ok: true } | { ok: false; message: string }>, done: string) {
    setBusy(true);
    try {
      const result = await work();
      if (result.ok) toast.success(done);
      else toast.error(result.message);
    } catch {
      toast.error("That did not go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const planLabel = `Plan the video for about ${money(info.planEstimateUsd)}`;
  const startPlan = () =>
    run(() => plan({ propertyId: property._id }), "Started. You can leave this page: the plan will be here when you come back.");
  const working = video && (video.state === "sending" || video.state === "planning" || video.state === "making");
  const photosShort = property.photoCount < info.minPhotos;

  return (
    <section id="video" aria-labelledby="video-heading" className="mt-10 scroll-mt-6 border-t pt-6">
      <h2 id="video-heading" className="text-lg font-semibold">
        Promo video
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A walk-through film made from this property&apos;s photos: every photo becomes a moving shot, in the order
        you would show the home. It is done in two steps, and each shows its price before anything is spent.
      </p>

      {!info.connected ? (
        <p className="mt-3 text-sm text-muted-foreground">Videos cannot be made until the video maker is connected.</p>
      ) : !video ? (
        photosShort ? (
          <p role="status" className="mt-3 text-sm">
            A video needs at least {info.minPhotos} photos. This property has {property.photoCount}. Add more in Prep.
          </p>
        ) : canEdit ? (
          <div className="mt-3">
            <p className="text-sm">
              <strong>Step 1, the plan.</strong> The {property.photoCount} photos are sorted into rooms, the best are
              chosen and a camera move is picked for each. Nothing is filmed yet. Afterwards you see the exact price
              of the film before deciding to make it.
            </p>
            <Button type="button" className="mt-3" disabled={busy} onClick={() => void startPlan()}>
              {busy ? "Starting…" : planLabel}
            </Button>
          </div>
        ) : null
      ) : working ? (
        <div role="status" className="mt-3 rounded-md border p-3 text-sm">
          <p className="font-medium">
            {video.label || (video.state === "making" ? "Making the video" : "Planning the video")}…
          </p>
          <p className="mt-1 text-muted-foreground">
            {[
              etaText(video.etaSeconds),
              video.state === "making"
                ? "A film usually takes 30 to 90 minutes."
                : "Planning usually takes 5 to 15 minutes.",
              "You can leave this page.",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        </div>
      ) : video.state === "planned" ? (
        <div className="mt-3">
          <p role="status" className="text-sm">
            <strong>The plan is ready: {video.scenes} scenes.</strong> Step 2 is making the film. It costs about{" "}
            {money(video.estimateUsd ?? 0)}
            {video.upToUsd && video.upToUsd > (video.estimateUsd ?? 0)
              ? `, and up to ${money(video.upToUsd)} if some scenes need a second try`
              : ""}
            .
          </p>
          {canEdit ? (
            <Button
              type="button"
              className="mt-3"
              disabled={busy}
              onClick={() =>
                void run(
                  () => make({ propertyId: property._id, shownUsd: video.estimateUsd ?? 0 }),
                  "The film is being made. You can leave this page.",
                )
              }
            >
              {busy ? "Starting…" : `Make the video for about ${money(video.estimateUsd ?? 0)}`}
            </Button>
          ) : null}
        </div>
      ) : video.state === "stopped" ? (
        <div className="mt-3">
          <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm">
            {video.message || "The video stopped."}
          </p>
          {canEdit ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void run(() => refresh({ propertyId: property._id }), "Checked.")}
              >
                {busy ? "Checking…" : "Check again (free)"}
              </Button>
              {!video.scenes ? (
                <Button type="button" disabled={busy} onClick={() => void startPlan()}>
                  {video.photosSent < video.photosTotal ? "Carry on sending the photos" : planLabel}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {info.filmUrl ? (
        <div className="mt-4">
          <video
            controls
            preload="metadata"
            poster={info.posterUrl ?? undefined}
            src={info.filmUrl}
            aria-label={`Promo video of ${property.address}`}
            className="w-full max-w-2xl rounded-md border bg-black"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href={info.filmUrl}
              download={`${property.address} video.mp4`}
              className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted"
            >
              Download the video
            </a>
            {info.reels.map((reel, index) =>
              reel.url ? (
                <a
                  key={reel.url}
                  href={reel.url}
                  download={`${property.address} reel ${index + 1}.mp4`}
                  className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted"
                >
                  Phone reel {index + 1}
                  {reel.seconds ? ` (${reel.seconds}s)` : ""}
                </a>
              ) : null,
            )}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {info.reels.length
              ? "The wide film is for your website and YouTube. The tall phone reels are for Instagram, TikTok and Stories."
              : "The wide film is for your website and YouTube. Tall phone reels are cut after the film and appear here when they are done."}
          </p>
        </div>
      ) : null}

      {canEdit && info.connected && video && (video.scenes || info.filmUrl) ? (
        <div className="mt-4">
          <Button type="button" variant="outline" aria-expanded={studio} onClick={() => setStudio((open) => !open)}>
            {studio ? "Close the film editor" : info.filmUrl ? "Change the film" : "Change the plan before filming"}
          </Button>
          {studio ? (
            <VideoStudio propertyId={property._id} address={property.address} working={Boolean(working)} planEstimateUsd={info.planEstimateUsd} />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
