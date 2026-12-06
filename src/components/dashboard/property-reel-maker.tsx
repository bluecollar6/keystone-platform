"use client";

import { useCallback, useEffect, useState } from "react";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "../../../convex/_generated/api";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Loaded = Extract<FunctionReturnType<typeof api.propertyReelActions.view>, { ok: true }>;

/** How often the page looks again while the video maker is at work. */
const LOOK_AGAIN_MS = 15_000;

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  const match = message.match(/Uncaught Error: ([^\n]+)/);
  return match ? match[1].trim() : fallback;
}

/**
 * Roughly how long a reel of this many shots runs. The video maker cuts on the
 * beat: the opening holds four beats, the close eight, each shot between two,
 * at about two beats a second.
 */
export function reelSeconds(shots: number): number {
  return shots < 2 ? 0 : Math.round((4 + 8 + 2 * (shots - 2)) / 2);
}

/**
 * Make a reel from the shots the agent ticks. The shots are the ones in the
 * house's promo film; cutting a reel from them is free. A shot that does not
 * look right can be filmed again from here, at the price on its button.
 */
export function ReelMaker({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property, video } = data;
  const load = useAction(api.propertyReelActions.view);
  const make = useAction(api.propertyReelActions.make);
  const filmAgain = useAction(api.propertyVideoStudioActions.remakeScenes);
  const hasFilm = Boolean(video.filmUrl);

  const [view, setView] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState("");
  const [reel, setReel] = useState(1);
  // The shots ticked for each reel, once the agent has touched them. Until then, the reel's saved choice.
  const [ticked, setTicked] = useState<Record<number, string[]>>({});
  const [asking, setAsking] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const show = useCallback((result: FunctionReturnType<typeof api.propertyReelActions.view>) => {
    if (result.ok) {
      setView(result);
      setProblem("");
    } else setProblem(result.message);
  }, []);
  const failed = useCallback((error: unknown) => {
    setProblem(errorText(error, "The video maker could not be reached. Try again in a moment."));
  }, []);
  const refresh = useCallback(() => load({ propertyId: property._id }).then(show, failed), [load, property._id, show, failed]);

  // Loaded when the reel maker is opened.
  useEffect(() => {
    if (hasFilm) void load({ propertyId: property._id }).then(show, failed);
  }, [hasFilm, load, property._id, show, failed]);

  const atWork = Boolean(view && (view.making || view.busy));
  useEffect(() => {
    if (!atWork) return;
    const timer = window.setInterval(() => void refresh(), LOOK_AGAIN_MS);
    return () => window.clearInterval(timer);
  }, [atWork, refresh]);

  if (!video.connected) {
    return <p className="mt-3 text-sm text-muted-foreground">Reels cannot be made until the video maker is connected.</p>;
  }
  if (!hasFilm) {
    return (
      <p role="status" className="mt-3 text-sm">
        A reel is cut from the moving shots of this house’s promo video, so the video comes first. Make it in
        Marketing, under Promo video. Then come back here to choose the shots for a reel.
      </p>
    );
  }
  if (problem && !view) {
    return (
      <div className="mt-3 text-sm">
        <p role="alert">{problem}</p>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void refresh()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!view) return <p className="mt-3 text-sm text-muted-foreground">Getting the film’s shots…</p>;
  if (view.shots.length === 0) {
    return <p role="status" className="mt-3 text-sm">{view.why || "This film has no shots to choose from yet."}</p>;
  }

  const current = view.reels.find((candidate) => candidate.number === reel) ?? view.reels[0];
  const saved = current?.chosen ?? [];
  const chosen = ticked[reel] ?? saved;
  const made = video.reels[reel - 1];
  const seconds = reelSeconds(chosen.length);

  function toggle(id: string) {
    setTicked((old) => {
      const now = old[reel] ?? saved;
      return { ...old, [reel]: now.includes(id) ? now.filter((other) => other !== id) : [...now, id] };
    });
  }

  async function cut(shots: string[]) {
    setWorking(true);
    try {
      const result = await make({ propertyId: property._id, reel, shots });
      if (result.ok) {
        toast.success(
          shots.length
            ? `Making reel ${reel} from your ${shots.length} shots. It takes a few minutes and costs nothing.`
            : `Making reel ${reel} again with the video maker’s own choice of shots.`,
        );
        if (!shots.length) setTicked((old) => ({ ...old, [reel]: [] }));
        await refresh();
      } else toast.error(result.message);
    } catch (error) {
      toast.error(errorText(error, "The video maker could not be reached. Try again in a moment."));
    } finally {
      setWorking(false);
    }
  }

  async function again(shot: Loaded["shots"][number]) {
    setAsking(null);
    setWorking(true);
    try {
      const result = await filmAgain({ propertyId: property._id, photos: [shot.photo], shownUsd: shot.againUsd });
      if (result.ok) {
        toast.success(`Filming shot ${shot.number} again. The film and its reels are then made again with it.`);
        await refresh();
      } else toast.error(result.message);
    } catch (error) {
      toast.error(errorText(error, "The video maker could not be reached. Try again in a moment."));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mt-4">
      {atWork ? (
        <p role="status" className="mb-4 rounded-md border bg-muted/40 p-3 text-sm">
          {view.busy
            ? "The film is being changed. Its shots can be chosen again when that is done."
            : `${view.doing || "Making the reel"}. This takes a few minutes. You can leave this page; the new reel appears here when it is done.`}
        </p>
      ) : null}

      <fieldset>
        <legend className="text-sm font-medium">Which reel?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {view.reels.map((option) => (
            <label
              key={option.number}
              className="flex cursor-pointer flex-col rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary"
            >
              <input
                type="radio"
                name="reel-number"
                className="sr-only"
                checked={reel === option.number}
                onChange={() => setReel(option.number)}
              />
              <span className="font-medium">Reel {option.number}</span>
              <span className="text-xs text-muted-foreground">
                {option.chosen.length ? `Your ${option.chosen.length} shots` : option.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,13rem)_1fr]">
        <div>
          <p className="text-sm font-medium">Reel {reel} now</p>
          {made?.url ? (
            <>
              <video
                key={made.url}
                src={made.url}
                controls
                playsInline
                preload="metadata"
                aria-label={`Reel ${reel} as it is now`}
                className="mt-2 aspect-[9/16] w-full rounded-md border bg-black"
              />
              <a
                href={made.url}
                download={`${property.address} reel ${reel}.mp4`}
                className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
              >
                Download reel {reel}
              </a>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Not made yet. It appears here when it is done.</p>
          )}
        </div>

        <fieldset disabled={!canEdit}>
          <legend className="text-sm font-medium">Tick the shots for reel {reel}</legend>
          <p className="mt-1 text-xs text-muted-foreground">
            These are the moving shots in the film, in the film’s order, shown by the photo each starts from. The reel
            plays the ticked ones in this order.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {view.shots.map((shot) => {
              const on = chosen.includes(shot.id);
              return (
                <li key={shot.id} className={`rounded-md border p-1.5 ${on ? "border-primary ring-2 ring-primary" : ""}`}>
                  <label className="block cursor-pointer">
                    {shot.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                      <img src={shot.photoUrl} alt="" className="aspect-[4/3] w-full rounded object-cover" loading="lazy" />
                    ) : (
                      <span className="flex aspect-[4/3] w-full items-center justify-center rounded bg-muted text-xs">No picture</span>
                    )}
                    <span className="mt-1.5 flex items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4" aria-label={`Shot ${shot.number}`} checked={on} onChange={() => toggle(shot.id)} />
                      Shot {shot.number}
                    </span>
                  </label>
                  {canEdit && shot.againUsd > 0 ? (
                    asking === shot.id ? (
                      <div className="mt-1.5 space-y-1">
                        <Button type="button" size="sm" className="h-auto w-full whitespace-normal py-1.5 text-xs" disabled={working || atWork} onClick={() => void again(shot)}>
                          Yes, film it again for about ${shot.againUsd.toFixed(2)}
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="h-auto w-full py-1 text-xs" onClick={() => setAsking(null)}>
                          No, keep it
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-1.5 h-auto w-full whitespace-normal py-1 text-xs"
                        disabled={working || atWork}
                        aria-label={`Film shot ${shot.number} again for about $${shot.againUsd.toFixed(2)}`}
                        onClick={() => setAsking(shot.id)}
                      >
                        Film again · ${shot.againUsd.toFixed(2)}
                      </Button>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>

          {canEdit ? (
            <div className="mt-4">
              <p role="status" className="text-sm">
                {chosen.length < 2
                  ? "Tick at least two shots."
                  : `${chosen.length} shots, about ${seconds} seconds.`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" disabled={working || atWork || chosen.length < 2} onClick={() => void cut(chosen)}>
                  {working ? "Asking the video maker…" : `Make reel ${reel} from these shots (free)`}
                </Button>
                {saved.length ? (
                  <Button type="button" variant="outline" disabled={working || atWork} onClick={() => void cut([])}>
                    Let the video maker choose again
                  </Button>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Your shots replace reel {reel}; the other reels stay as they are. Filming a shot again costs the price
                on its button, and the film and its reels are then made again with the new shot.
              </p>
            </div>
          ) : null}
        </fieldset>
      </div>
    </div>
  );
}
