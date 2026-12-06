"use client";

import { useEffect, useState } from "react";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { VideoStudio } from "@/components/dashboard/property-video-studio";
import { api } from "../../../convex/_generated/api";
import { etaText } from "../../../convex/lib/propertyVideo";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;

const money = (n: number) => `$${n.toFixed(2)}`;
const clock = (at: number) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const ago = (ms: number) => {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? "less than a minute ago" : minutes === 1 ? "1 minute ago" : minutes < 90 ? `${minutes} minutes ago` : `${Math.round(minutes / 6) / 10} hours ago`;
};

/** The time now, refreshed every few seconds while something is being timed. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

const STEPS = ["Send the photos", "Plan the film", "Film it", "Finished"] as const;
// What is going on in each step, in plain words, and how long it usually takes when the video maker gives no time.
const DOING = {
  sending: { text: "Your photos are being copied to the video maker. Nothing is spent in this step.", usual: "a few minutes", seconds: 4 * 60 },
  planning: {
    text: "The AI is sorting the photos into rooms, choosing the best ones, putting them in the order of a tour and writing a camera move for each. Nothing is filmed in this step.",
    usual: "5 to 15 minutes",
    seconds: 10 * 60,
  },
  making: {
    text: "Each scene is filmed, then checked for faults such as a bent door or a changed room. A scene with a fault is filmed again. Then the film is cut together and the phone reels are made.",
    usual: "30 to 90 minutes",
    seconds: 60 * 60,
  },
};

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
  const working = Boolean(video && (video.state === "sending" || video.state === "planning" || video.state === "making"));
  const now = useNow(working);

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
  const photosShort = property.photoCount < info.minPhotos;
  // Which of the four steps the film is on. A stopped job stays on the step it stopped in.
  const at = !video
    ? -1
    : video.state === "ready" || (video.state !== "making" && info.filmUrl)
      ? 3
      : video.state === "making" || video.state === "planned" || (video.state === "stopped" && video.scenes)
        ? 2
        : video.state === "planning" || (video.state === "stopped" && video.photosSent >= video.photosTotal)
          ? 1
          : 0;
  const editor =
    canEdit && info.connected && video && (video.scenes || info.filmUrl) ? (
      <Button type="button" variant="outline" aria-expanded={studio} onClick={() => setStudio((open) => !open)}>
        {studio ? "Close the film editor" : info.filmUrl ? "Change the film" : "Change the plan before filming"}
      </Button>
    ) : null;

  let progress = null;
  if (video && working) {
    const doing = DOING[video.state as keyof typeof DOING];
    const sending = video.state === "sending";
    const started = video.startedAt ?? video.updatedAt;
    const elapsed = Math.max(0, (now - started) / 1000);
    // The video maker's own time left, counted down between its updates; otherwise the usual time.
    const left = video.etaSeconds ? Math.max(0, video.etaSeconds - (now - video.updatedAt) / 1000) : null;
    const share = sending
      ? video.photosSent / Math.max(1, video.photosTotal)
      : left !== null
        ? elapsed / Math.max(1, elapsed + left)
        : Math.min(0.95, elapsed / doing.seconds);
    const percent = Math.round(Math.min(1, Math.max(0.02, share)) * 100);
    const timeLeft = sending
      ? `${video.photosSent} of ${video.photosTotal} photos sent`
      : left === null
        ? `This step usually takes ${doing.usual}`
        : left < 30
          ? "Almost done"
          : `${etaText(left).replace(/^a/, "A")}, done around ${clock(now + left * 1000)}`;
    progress = (
      <div role="status" className="mt-3 text-sm">
        <p className="font-medium">{video.label || (video.state === "making" ? "Making the video" : "Planning the video")}…</p>
        <div
          role="progressbar"
          aria-label="How far along this step is"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 font-medium">{timeLeft}</p>
        <p className="mt-1 text-muted-foreground">
          Started {ago(now - started)}. {doing.text}
        </p>
        {video.queue?.length ? (
          <p className="mt-1 text-muted-foreground">
            {video.queue.length === 1 ? "1 more scene is" : `${video.queue.length} more scenes are`} waiting to be made after this one.
          </p>
        ) : null}
        <p className="mt-1 text-muted-foreground">
          This updates by itself every half minute (last update {ago(now - video.updatedAt)}). You can close this page:
          the work carries on.
        </p>
      </div>
    );
  }

  return (
    <section id="video" aria-labelledby="video-heading" className="mt-10 scroll-mt-6 border-t pt-6">
      <h2 id="video-heading" className="text-lg font-semibold">
        Promo video
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A walk-through film made from this property&apos;s photos: every photo becomes a moving shot, in the order
        you would show the home. You pay in two steps, the plan and then the film, and each shows its price first.
      </p>

      {!info.connected ? (
        <p className="mt-3 text-sm text-muted-foreground">Videos cannot be made until the video maker is connected.</p>
      ) : (
        <div className="mt-4 rounded-xl border p-4">
          <ol aria-label="Steps to the film" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {STEPS.map((step, index) => (
              <li
                key={step}
                aria-current={index === at ? "step" : undefined}
                className={index === at ? "font-semibold text-primary" : index < at ? "text-foreground" : "text-muted-foreground"}
              >
                {index < at ? "✓ " : `${index + 1}. `}
                {step}
              </li>
            ))}
          </ol>

          {!video ? (
            photosShort ? (
              <p role="status" className="mt-3 text-sm">
                A video needs at least {info.minPhotos} photos. This property has {property.photoCount}. Add more in Prep.
              </p>
            ) : (
              <p className="mt-3 text-sm">
                <strong>Start with the plan.</strong> The {property.photoCount} photos are sent over, sorted into rooms,
                the best are chosen and a camera move is picked for each. It takes about 10 to 20 minutes and nothing is
                filmed yet. Afterwards you see the exact price of the film before deciding to make it.
              </p>
            )
          ) : working ? (
            progress
          ) : video.state === "planned" ? (
            <p role="status" className="mt-3 text-sm">
              <strong>The plan is ready: {video.scenes} scenes.</strong> Next is filming them, which takes 30 to 90
              minutes. It costs about {money(video.estimateUsd ?? 0)}
              {video.upToUsd && video.upToUsd > (video.estimateUsd ?? 0)
                ? `, and up to ${money(video.upToUsd)} if some scenes need a second try`
                : ""}
              . You can look at the plan and change it first, for free.
            </p>
          ) : video.state === "stopped" ? (
            <p role="alert" className="mt-3 rounded-md border border-destructive/40 p-3 text-sm">
              {video.message || "The video stopped."}
            </p>
          ) : video.state === "ready" ? (
            <p role="status" className="mt-3 text-sm">
              <strong>The film is finished.</strong> It is below, ready to watch and download.
            </p>
          ) : null}

          {/* Every button for this section sits in this one row, the main one first. */}
          {canEdit ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
              {!video && !photosShort ? (
                <Button type="button" disabled={busy} onClick={() => void startPlan()}>
                  {busy ? "Starting…" : planLabel}
                </Button>
              ) : null}
              {video?.state === "planned" ? (
                <Button
                  type="button"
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
              {video?.state === "stopped" ? (
                <>
                  <Button type="button" disabled={busy} onClick={() => void run(() => refresh({ propertyId: property._id }), "Checked.")}>
                    {busy ? "Checking…" : "Check again (free)"}
                  </Button>
                  {!video.scenes ? (
                    <Button type="button" variant="outline" disabled={busy} onClick={() => void startPlan()}>
                      {video.photosSent < video.photosTotal ? "Carry on sending the photos" : planLabel}
                    </Button>
                  ) : null}
                </>
              ) : null}
              {editor}
            </div>
          ) : null}
        </div>
      )}

      {studio && editor && video ? (
        <VideoStudio propertyId={property._id} address={property.address} working={working} planEstimateUsd={info.planEstimateUsd} />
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

    </section>
  );
}
