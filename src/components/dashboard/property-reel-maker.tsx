"use client";

import { useCallback, useEffect, useState } from "react";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { PostCheckList } from "@/components/dashboard/post-check-list";
import { MoreInfo } from "@/components/dashboard/more-info";
import { reelChecks } from "@/lib/post-check";
import { api } from "../../../convex/_generated/api";
import { SOCIAL_PURPOSES, type SocialOccasion, type SocialPurpose } from "../../../convex/lib/propertyStages";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Loaded = Extract<FunctionReturnType<typeof api.propertyReelActions.view>, { ok: true }>;

/** How often the page looks again while the video maker is at work. */
const LOOK_AGAIN_MS = 15_000;

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  const match = message.match(/Uncaught Error: ([^\n]+)/);
  return match ? match[1].trim() : fallback;
}

/** The lengths a reel can be asked to run. */
export const REEL_LENGTHS = [15, 20, 30];
/** A reel opens for about 3 seconds and closes on the facts for about 5; a room holds 1.5 to 3 seconds. */
const OPEN_AND_CLOSE = 8;
/** How many shots a reel of this length wants: enough rooms at about 2.5 seconds each. */
export function shotsFor(seconds: number): number {
  return Math.round((seconds - OPEN_AND_CLOSE) / 2.5) + 2;
}
/** About how long a reel of this many shots runs when asked for `asked` seconds: a room cannot hold longer than its clip. */
export function reelSeconds(shots: number, asked = 20): number {
  const rooms = Math.max(0, shots - 2);
  return Math.round(Math.min(Math.max(asked, OPEN_AND_CLOSE + rooms * 1.5), OPEN_AND_CLOSE + rooms * 3));
}

/**
 * Make a reel from the shots the agent ticks. The shots are the ones in the
 * house's promo film; cutting a reel from them is free. A shot that does not
 * look right can be filmed again from here, at the price on its button.
 */
/** What the banner across the top of a reel says for each kind of post. `note` is the open house time. */
export function reelBanner(occasion: SocialOccasion, note: string): string {
  const time = note.replace(/\s+/g, " ").trim();
  if (occasion === "open_house") return time ? `Open house · ${time}`.slice(0, 34) : "Open house";
  return { just_listed: "Just listed", price_change: "New price", under_contract: "Under contract", sold: "Just sold" }[occasion];
}
const HOOKS: Record<SocialPurpose, string> = { engage: "Which room would you pick?", prompt: "", inform: "" };
const ASKS: Record<SocialPurpose, string> = { engage: "", prompt: "Message me to see it", inform: "Message me for details" };
type Graphics = { banner: string; hook: string; ask: string; price: boolean; rooms: boolean; bar: boolean; agent: boolean };

export function ReelMaker({
  data,
  canEdit,
  purpose,
  occasion,
  note,
  showPrice,
}: {
  data: Workspace;
  canEdit: boolean;
  purpose: SocialPurpose;
  occasion: SocialOccasion;
  note: string;
  showPrice: boolean;
}) {
  const { property, video, agent } = data;
  // What is drawn over the reel: filled in from the kind of post and the reason for it, until the agent changes it.
  const [dressed, setDressed] = useState<Partial<Graphics>>({});
  const graphics: Graphics = {
    banner: reelBanner(occasion, note),
    hook: HOOKS[purpose],
    ask: ASKS[purpose],
    price: showPrice && Boolean(property.listPrice),
    rooms: true,
    bar: true,
    agent: Boolean(agent.headshotUrl || agent.logoUrl),
    ...dressed,
  };
  const dress = (change: Partial<Graphics>) => setDressed((old) => ({ ...old, ...change }));
  const load = useAction(api.propertyReelActions.view);
  const make = useAction(api.propertyReelActions.make);
  const filmAgain = useAction(api.propertyVideoStudioActions.remakeScenes);
  const hasFilm = Boolean(video.filmUrl);
  // How many shots a reel wants depends on why the agent is posting; the suggestions follow it.
  // The length the agent picked for each reel, once they have changed it.
  const [lengths, setLengths] = useState<Record<number, number>>({});
  const [reel, setReel] = useState(1);
  const length = lengths[reel] ?? SOCIAL_PURPOSES[purpose].reelSeconds;
  const wanted = shotsFor(length);

  const [view, setView] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState("");
  // The shots ticked for each reel, once the agent has touched them. Until then, the reel's saved choice.
  const [ticked, setTicked] = useState<Record<number, string[]>>({});
  // The music picked for each reel, once the agent has changed it.
  const [tracks, setTracks] = useState<Record<number, string>>({});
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
  const refresh = useCallback(() => load({ propertyId: property._id, count: wanted }).then(show, failed), [load, property._id, wanted, show, failed]);

  // Loaded when the reel maker is opened, and again when the reason for posting changes what is suggested.
  useEffect(() => {
    if (hasFilm) void load({ propertyId: property._id, count: wanted }).then(show, failed);
  }, [hasFilm, load, property._id, wanted, show, failed]);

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
  if (!view) {
    return (
      <p role="status" className="mt-3 text-sm text-muted-foreground">
        Getting the film’s shots and working out which ones to suggest. The first time takes up to half a minute.
      </p>
    );
  }
  if (view.shots.length === 0) {
    return <p role="status" className="mt-3 text-sm">{view.why || "This film has no shots to choose from yet."}</p>;
  }

  const current = view.reels.find((candidate) => candidate.number === reel) ?? view.reels[0];
  const saved = current?.chosen ?? [];
  const suggestedIds = view.shots.filter((shot) => shot.suggested).map((shot) => shot.id);
  // Until the agent ticks anything: their saved choice for this reel, else the suggested shots.
  const start = saved.length ? saved : suggestedIds;
  const chosen = ticked[reel] ?? start;
  const music = tracks[reel] ?? current?.music ?? "";
  const sameAsSuggested = suggestedIds.length === chosen.length && suggestedIds.every((id) => chosen.includes(id));
  const made = video.reels[reel - 1];
  const seconds = reelSeconds(chosen.length, length);

  function toggle(id: string) {
    setTicked((old) => {
      const now = old[reel] ?? start;
      return { ...old, [reel]: now.includes(id) ? now.filter((other) => other !== id) : [...now, id] };
    });
  }

  async function cut(shots: string[]) {
    setWorking(true);
    try {
      const result = await make({
        propertyId: property._id,
        reel,
        // Sent in the film's order, which is the order the reel plays them.
        shots: view ? view.shots.filter((shot) => shots.includes(shot.id)).map((shot) => shot.id) : shots,
        ...(music && music !== current?.music ? { music } : {}),
        seconds: length,
        graphics: {
          rooms: graphics.rooms,
          bar: graphics.bar,
          ...(graphics.banner.trim() ? { banner: graphics.banner.trim() } : {}),
          ...(graphics.hook.trim() ? { hook: graphics.hook.trim() } : {}),
          ...(graphics.ask.trim() ? { ask: graphics.ask.trim() } : {}),
          ...(graphics.price && property.listPrice ? { price: `$${property.listPrice.toLocaleString("en-US")}` } : {}),
          ...(graphics.agent && agent.headshotUrl ? { photoUrl: agent.headshotUrl } : {}),
          ...(graphics.agent && agent.logoUrl ? { logoUrl: agent.logoUrl } : {}),
        },
      });
      if (result.ok) {
        toast.success(
          shots.length
            ? `Making reel ${reel} from your ${shots.length} shots. It takes a few minutes and costs nothing.`
            : `Making reel ${reel} again with the video maker’s own choice of shots.`,
        );
        if (!shots.length) setTicked((old) => { const { [reel]: _dropped, ...rest } = old; return rest; });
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
        <p role="status" className="mb-4 rounded-lg border-l-2 border-gold bg-gold-wash/50 px-4 py-3 text-sm">
          {view.busy
            ? "The film is being changed. Its shots can be chosen again when that is done."
            : `${view.doing || "Making the reel"}. This takes a few minutes. You can leave this page; the new reel appears here when it is done.`}
        </p>
      ) : null}

      <div className="mt-3 max-w-sm">
        <Label htmlFor="reel-number">Which reel?</Label>
        <NativeSelect id="reel-number" className="mt-1.5" value={reel} onChange={(e) => setReel(Number(e.target.value))}>
          {view.reels.map((option) => (
            <option key={option.number} value={option.number}>
              Reel {option.number}: {option.chosen.length ? `your ${option.chosen.length} shots` : option.label}
            </option>
          ))}
        </NativeSelect>
      </div>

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
                className="mt-2 aspect-[9/16] w-full rounded-lg border bg-black"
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
          <MoreInfo label="What these shots are" className="mt-1">
            <p>
              These are the moving shots in the film, in the film’s order, shown by the photo each starts from. The
              reel plays the ticked ones in this order.
            </p>
          </MoreInfo>
          {view.ranked && suggestedIds.length ? (
            <div className="mt-3 rounded-lg border bg-card px-4 py-3 text-sm">
              <p>
                <span className="font-medium">Suggested for a post to {SOCIAL_PURPOSES[purpose].name.toLowerCase()}:</span>{" "}
                {suggestedIds.length} shots.
              </p>
              <MoreInfo label="How they are picked" className="mt-1">
                <p>
                  The rooms that sell a home come first (the front, kitchen, living room, primary suite, pool and
                  water), one shot of each, picked by how bright and clear it is.
                </p>
              </MoreInfo>
              {canEdit && !sameAsSuggested ? (
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setTicked((old) => ({ ...old, [reel]: suggestedIds }))}>
                  Use the suggested shots
                </Button>
              ) : null}
            </div>
          ) : !view.ranked ? (
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              The video maker could not rank the shots this time, so nothing is suggested. You can still tick your own.
            </p>
          ) : null}
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {view.shots.map((shot) => {
              const on = chosen.includes(shot.id);
              return (
                <li key={shot.id} className={`rounded-lg border bg-card p-2 transition-colors ${on ? "border-primary ring-1 ring-primary" : ""}`}>
                  <label className="block cursor-pointer">
                    {shot.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a signed storage address, not a static asset
                      <img src={shot.photoUrl} alt="" className="aspect-[4/3] w-full rounded object-cover" loading="lazy" />
                    ) : (
                      <span className="flex aspect-[4/3] w-full items-center justify-center rounded bg-muted text-xs">No picture</span>
                    )}
                    <span className="mt-1.5 flex items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4" aria-label={`Shot ${shot.number}`} checked={on} onChange={() => toggle(shot.id)} />
                      <span>
                        Shot {shot.number}
                        {shot.room ? <span className="block text-xs text-muted-foreground">{shot.room}</span> : null}
                      </span>
                    </span>
                  </label>
                  {shot.suggested ? (
                    <p className="mt-1 text-xs font-medium text-primary">Suggested{shot.why ? `: ${shot.why}` : ""}</p>
                  ) : shot.why ? (
                    <p className="mt-1 text-xs text-muted-foreground">Not suggested: {shot.why.replace(/^left out: /, "")}</p>
                  ) : null}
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

          <div className="mt-4 max-w-sm">
            <Label htmlFor="reel-length">How long?</Label>
            <NativeSelect id="reel-length" className="mt-1.5" value={length} onChange={(e) => setLengths((old) => ({ ...old, [reel]: Number(e.target.value) }))}>
              {REEL_LENGTHS.map((value) => (
                <option key={value} value={value}>
                  About {value} seconds ({shotsFor(value)} shots)
                </option>
              ))}
            </NativeSelect>
          </div>

          <details className="mt-4 rounded-lg border bg-card px-4 py-2.5">
            <summary className="cursor-pointer text-sm font-medium">
              On-screen graphics{" "}
              <span className="font-normal text-muted-foreground">
                {[
                  graphics.banner.trim() ? "banner" : "",
                  graphics.hook.trim() ? "opening line" : "",
                  graphics.price ? "price" : "",
                  graphics.rooms ? "room names" : "",
                  graphics.bar ? "progress bar" : "",
                  graphics.ask.trim() || graphics.agent ? "closing card" : "",
                ].filter(Boolean).join(", ") || "none"}
                . Change
              </span>
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="reel-banner">Banner across the top</Label>
                <Input id="reel-banner" className="mt-1.5" maxLength={34} aria-describedby="reel-banner-hint" value={graphics.banner} onChange={(e) => dress({ banner: e.target.value })} />
                {/* Said under the box, never grey text in it: grey text was taken for a saved value. */}
                <p id="reel-banner-hint" className="mt-1.5 text-xs text-muted-foreground">Leave empty for none</p>
              </div>
              <div>
                <Label htmlFor="reel-hook">Opening line (first two seconds)</Label>
                <Input id="reel-hook" className="mt-1.5" maxLength={80} aria-describedby="reel-hook-hint" value={graphics.hook} onChange={(e) => dress({ hook: e.target.value })} />
                <p id="reel-hook-hint" className="mt-1.5 text-xs text-muted-foreground">Leave empty for none</p>
              </div>
              <div>
                <Label htmlFor="reel-ask">Ask on the closing card</Label>
                <Input id="reel-ask" className="mt-1.5" maxLength={40} aria-describedby="reel-ask-hint" value={graphics.ask} onChange={(e) => dress({ ask: e.target.value })} />
                <p id="reel-ask-hint" className="mt-1.5 text-xs text-muted-foreground">Leave empty for none</p>
              </div>
              {([
                ["price", "Price tag", property.listPrice ? "" : "Add the price in Property info first."],
                ["rooms", "Room names", ""],
                ["bar", "Progress bar", ""],
                ["agent", "Your photo and logo at the end", agent.headshotUrl || agent.logoUrl ? "" : "Add them in Personalize first."],
              ] as const).map(([key, label, missing]) => (
                <div key={key}>
                  <Label htmlFor={`reel-${key}`}>{label}</Label>
                  <NativeSelect
                    id={`reel-${key}`}
                    className="mt-1.5"
                    disabled={Boolean(missing)}
                    value={graphics[key] && !missing ? "show" : "hide"}
                    onChange={(e) => dress({ [key]: e.target.value === "show" })}
                  >
                    <option value="show">Show</option>
                    <option value="hide">{missing || "Hide"}</option>
                  </NativeSelect>
                </div>
              ))}
            </div>
          </details>

          {view.tracks.length ? (
            <div className="mt-4 max-w-sm">
              <Label htmlFor="reel-music">Music for reel {reel}</Label>
              <NativeSelect id="reel-music" className="mt-1.5" value={music} onChange={(e) => setTracks((old) => ({ ...old, [reel]: e.target.value }))}>
                {view.tracks.map((track) => (
                  <option key={track.name} value={track.name}>
                    {track.name.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase())}
                  </option>
                ))}
              </NativeSelect>
              <MoreInfo label="About the music" className="mt-1.5">
                <p>
                  The reel is cut to the beat of its music, with a few sound effects on the big moves. The tracks
                  were made for the video maker, not taken from a song.
                </p>
              </MoreInfo>
            </div>
          ) : null}

          <div className="mt-4">
            <PostCheckList
              title={`Check before you make it: a reel to ${SOCIAL_PURPOSES[purpose].name.toLowerCase()}`}
              checks={reelChecks(view.shots, chosen, wanted, music)}
            />
          </div>

          {canEdit ? (
            <div className="mt-4">
              <p role="status" className="text-sm">
                {chosen.length < 2
                  ? "Tick at least two shots."
                  : `${chosen.length} shots, about ${seconds} seconds.${seconds < length - 2 ? ` Tick ${shotsFor(length) - chosen.length} more to reach ${length}.` : ""}`}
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
              <MoreInfo label="What making it changes" className="mt-3">
                <p>
                  Your shots replace reel {reel}; the other reels stay as they are. Filming a shot again costs the
                  price on its button, and the film and its reels are then made again with the new shot.
                </p>
              </MoreInfo>
            </div>
          ) : null}
        </fieldset>
      </div>
    </div>
  );
}
