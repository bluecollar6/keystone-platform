"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { ChatView, KitView, StudioScene, StudioView } from "../../../convex/propertyVideoStudioActions";

type Result = { ok: true } | { ok: false; message: string };
type Props = { propertyId: Id<"properties">; address: string; working: boolean; planEstimateUsd: number };

const money = (n: number) => `$${n.toFixed(2)}`;
const TABS = [
  ["plan", "The plan"],
  ["editor", "Talk to the AI editor"],
  ["kit", "Listing kit"],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * Changing a film without leaving the property: the plan scene by scene, one
 * scene made again, another take chosen, rules for this house, a conversation
 * with the editor, and what comes with the film. Free changes save at once;
 * anything paid has its price on the button.
 */
export function VideoStudio(props: Props) {
  const [tab, setTab] = useState<Tab>("plan");
  return (
    <div className="mt-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
      <div role="tablist" aria-label="Change the film" className="flex flex-wrap gap-x-7 gap-y-1 border-b">
        {TABS.map(([key, label]) => (
          <Button
            key={key}
            type="button"
            role="tab"
            size="sm"
            aria-selected={tab === key}
            variant="ghost"
            className={`-mb-px h-auto rounded-none border-0 border-b-2 px-0 pb-3 pt-1 text-sm shadow-none hover:bg-transparent ${tab === key ? "border-gold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>
      {tab === "plan" ? <PlanTab {...props} /> : tab === "editor" ? <EditorTab {...props} /> : <KitTab {...props} />}
    </div>
  );
}

/** Run something that answers ok or a reason, and say which. Returns whether it worked. */
function useRun() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (work: () => Promise<Result>, done?: string) => {
    setBusy(true);
    try {
      const result = await work();
      if (result.ok) {
        if (done) toast.success(done);
        return true;
      }
      toast.error(result.message);
    } catch {
      toast.error("That did not go through. Try again.");
    } finally {
      setBusy(false);
    }
    return false;
  }, []);
  return { busy, run };
}

/** Ask for a copy of one of the film's files and open it. */
function useFile(propertyId: Id<"properties">) {
  const link = useAction(api.propertyVideoStudioActions.fileLink);
  const [fetching, setFetching] = useState("");
  async function openFile(kind: "take" | "full" | "flyer", name: string) {
    setFetching(name);
    try {
      const result = await link({ propertyId, kind, name });
      if (result.ok) window.open(result.url, "_blank", "noopener");
      else toast.error(result.message);
    } catch {
      toast.error("The file could not be brought over. Try again.");
    } finally {
      setFetching("");
    }
  }
  return { fetching, openFile };
}

type Draft = { photo: string; cut: boolean; endNext: boolean; prompt: string };
const draftOf = (scene: StudioScene): Draft => ({
  photo: scene.photo,
  cut: scene.kind === "left",
  endNext: scene.endNext,
  prompt: scene.prompt,
});

function PlanTab({ propertyId, working, planEstimateUsd }: Props) {
  const load = useAction(api.propertyVideoStudioActions.view);
  const savePlan = useAction(api.propertyVideoStudioActions.savePlan);
  const saveRules = useAction(api.propertyVideoStudioActions.saveRules);
  const planAgain = useAction(api.propertyVideoStudioActions.planAgain);
  const remakeMany = useAction(api.propertyVideoStudioActions.remakeScenes);
  // Scenes ticked to be made again together.
  const [again, setAgain] = useState<string[]>([]);
  const { busy, run } = useRun();
  const { fetching, openFile } = useFile(propertyId);
  const [view, setView] = useState<StudioView | null>(null);
  const [problem, setProblem] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [dirty, setDirty] = useState(false);
  const [rules, setRules] = useState("");

  const show = useCallback((result: StudioView | { ok: false; message: string }) => {
    if (!result.ok) return setProblem(result.message);
    setProblem("");
    setView(result);
    setDrafts(result.scenes.map(draftOf));
    setRules(result.houseRules);
    setDirty(false);
  }, []);
  const failed = useCallback(() => setProblem("The plan could not be loaded. Try again."), []);
  const refresh = () => load({ propertyId }).then(show, failed);
  // Loaded when opened, and again whenever a job starts or ends.
  useEffect(() => {
    void load({ propertyId }).then(show, failed);
  }, [load, propertyId, show, failed, working]);

  if (problem) return <p role="alert" className="mt-3 text-sm">{problem}</p>;
  if (!view) return <p role="status" className="mt-3 text-sm text-muted-foreground">Loading the plan…</p>;
  if (!view.scenes.length) {
    return <p role="status" className="mt-3 text-sm">There is no plan yet. It appears here once the video is planned.</p>;
  }

  const sceneOf = (photo: string) => view.scenes.find((scene) => scene.photo === photo);
  const change = (index: number, patch: Partial<Draft>) => {
    setDrafts((all) => all.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)));
    setDirty(true);
  };
  // A photo that is left out cannot be glided into: the link from the photo before it goes too.
  const leaveOut = (index: number, out: boolean) => {
    setDrafts((all) =>
      all.map((draft, i) =>
        i === index ? { ...draft, cut: out, endNext: false } : out && i === index - 1 ? { ...draft, endNext: false } : draft,
      ),
    );
    setDirty(true);
  };
  const move = (index: number, by: -1 | 1) => {
    setDrafts((all) => {
      const next = [...all];
      const [taken] = next.splice(index, 1);
      next.splice(index + by, 0, taken);
      return next;
    });
    setDirty(true);
  };
  const locked = working || busy || view.busy;
  // What each photo is in the film as it now stands: a numbered scene, where the camera lands, or left out.
  // A photo right after a linked one is where the camera lands: it has no clip of its own.
  // Every photo keeps its place number, the same number the AI editor uses, so "Scene 4" means one thing everywhere.
  const titles = drafts.map((draft, index) => {
    const landing = !draft.cut && index > 0 && drafts[index - 1].endNext && !drafts[index - 1].cut && !draft.endNext;
    return {
      title: `Scene ${index + 1}`,
      note: draft.cut ? "left out" : landing ? "the camera lands here" : "",
      numbered: !draft.cut && !landing,
    };
  });
  const lined = view.scenes.filter((scene) => again.includes(scene.photo) && scene.kind === "scene");
  const linedUsd = lined.reduce((sum, scene) => sum + scene.againUsd, 0);
  const linedNames = drafts.flatMap((draft, index) => (again.includes(draft.photo) ? [titles[index].title] : []));
  const full = view.fullFilm;

  return (
    <div className="mt-3">
      <p className="text-sm text-muted-foreground">
        The photos in film order. Change the order, leave a photo out, or rewrite what the camera does. Saving the
        plan is free; you see the new price before anything is filmed.
      </p>
      {working ? <p role="status" className="mt-2 text-sm">The plan can be changed again when the video maker has finished.</p> : null}
      <ol className="mt-3 space-y-3">
        {drafts.map((draft, index) => {
          const scene = sceneOf(draft.photo);
          if (!scene) return null;
          const { title, note, numbered } = titles[index];
          const id = `scene-${scene.photo}`;
          return (
            <li key={scene.photo} aria-label={note ? `${title}, ${note}` : title} className="rounded-lg border bg-card p-4">
              <div className="flex gap-3">
                {scene.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a signed storage link, not a static asset
                  <img src={scene.photoUrl} alt="" className={`h-20 w-28 flex-none rounded object-cover ${draft.cut ? "opacity-40" : ""}`} />
                ) : (
                  <div className="h-20 w-28 flex-none rounded bg-muted" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">
                      {title}
                      {note ? <span className="font-normal text-muted-foreground"> · {note}</span> : null}
                      {numbered && scene.move ? <span className="font-normal text-muted-foreground"> · {scene.move}</span> : null}
                    </h4>
                    <div className="flex gap-1">
                      <Button type="button" variant="outline" size="sm" aria-label={`Move ${title} earlier`} disabled={locked || index === 0} onClick={() => move(index, -1)}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button type="button" variant="outline" size="sm" aria-label={`Move ${title} later`} disabled={locked || index === drafts.length - 1} onClick={() => move(index, 1)}>
                        <ArrowDown className="size-4" />
                      </Button>
                    </div>
                  </div>
                  {numbered ? (
                    <Textarea
                      aria-label={`What the camera does in ${title}`}
                      className="mt-2 min-h-14 text-sm"
                      maxLength={600}
                      aria-describedby={`scene-${index}-prompt-hint`}
                      disabled={locked}
                      value={draft.prompt}
                      onChange={(e) => change(index, { prompt: e.target.value })}
                    />
                  ) : null}
                  {/* Examples under the boxes, never grey text in them: grey text was taken for a saved value. */}
                  {numbered ? (
                    <p id={`scene-${index}-prompt-hint`} className="mt-1.5 text-xs text-muted-foreground">
                      For example: slow push in toward the window, smooth and steady
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                    <label className="flex items-center gap-2">
                      <Checkbox checked={draft.cut} disabled={locked} onCheckedChange={(on) => leaveOut(index, on === true)} />
                      Leave this photo out
                    </label>
                    {!draft.cut && index < drafts.length - 1 ? (
                      <label className="flex items-center gap-2">
                        <Checkbox checked={draft.endNext} disabled={locked} onCheckedChange={(on) => change(index, { endNext: on === true })} />
                        Glide from this photo into the next one
                      </label>
                    ) : null}
                    {view.hasFilm && scene.kind === "scene" && !dirty ? (
                      <label className="flex items-center gap-2">
                        <Checkbox
                          checked={again.includes(scene.photo)}
                          disabled={locked}
                          onCheckedChange={(on) =>
                            setAgain((all) => (on === true ? [...all, scene.photo] : all.filter((photo) => photo !== scene.photo)))
                          }
                        />
                        Line up to make again ({money(scene.againUsd)})
                      </label>
                    ) : null}
                  </div>
                  {scene.why && numbered ? (
                    <details className="mt-2 text-sm text-muted-foreground">
                      <summary className="cursor-pointer">Why this move</summary>
                      <p className="mt-1">{scene.why}</p>
                    </details>
                  ) : null}
                  {scene.kind === "scene" && !dirty ? (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer font-medium" id={id}>
                        Takes and how it is filmed{scene.waiting ? " (a new take is waiting to be made)" : ""}
                      </summary>
                      <SceneOptions scene={scene} propertyId={propertyId} hasFilm={view.hasFilm} locked={locked} fetching={fetching} openFile={openFile} onDone={refresh} />
                    </details>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {lined.length ? (
        <div role="status" className="mt-3 rounded-lg border border-gold/50 bg-gold-wash/40 p-4 text-sm">
          <p>
            <strong>Lined up to make again: {linedNames.join(", ")}.</strong> They are made one after another, about 10 to
            20 minutes each, and the film is cut again with the new takes. You can leave this page.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={locked}
              onClick={() =>
                void run(
                  () => remakeMany({ propertyId, photos: lined.map((scene) => scene.photo), shownUsd: linedUsd }),
                  "Started. The scenes are made one after another.",
                ).then((ok) => (ok ? setAgain([]) : undefined))
              }
            >
              {lined.length === 1 ? "Make this scene" : `Make these ${lined.length} scenes`} again for about {money(linedUsd)}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAgain([])}>
              Clear the list
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={!dirty || locked}
          onClick={() =>
            void run(
              () => savePlan({ propertyId, shots: drafts.map((d) => ({ photo: d.photo, cut: d.cut, endNext: d.endNext && !d.cut, prompt: d.prompt })) }),
              "Plan saved. The new price is above the Make button.",
            ).then((ok) => (ok ? refresh() : undefined))
          }
        >
          {busy ? "Saving…" : "Save the plan (free)"}
        </Button>
        {dirty ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void refresh()}>
            Undo my changes
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">
            {view.nothingToMake ? "Nothing in this plan is waiting to be filmed." : `Filming what is waiting costs about ${money(view.estimateUsd)}.`}
          </span>
        )}
      </div>

      {full ? (
        <p className="mt-4 text-sm">
          <Button type="button" variant="outline" size="sm" disabled={fetching === full.name} onClick={() => void openFile("full", full.name)}>
            {fetching === full.name ? "Bringing it over…" : `Get the full-quality film (${full.mb} MB)`}
          </Button>{" "}
          <span className="text-muted-foreground">The film on this page is the smaller copy made for sharing.</span>
        </p>
      ) : null}

      <div className="mt-6 border-t pt-5">
        <Label htmlFor="video-rules">Rules for this house</Label>
        <p className="mt-1 text-sm text-muted-foreground">
          Things the planner must follow for this home, in your own words. They are read the next time the film is planned.
        </p>
        <Textarea
          id="video-rules"
          className="mt-2 min-h-16"
          maxLength={2000}
          aria-describedby="video-rules-hint"
          value={rules}
          onChange={(e) => setRules(e.target.value)}
        />
        <p id="video-rules-hint" className="mt-1.5 text-xs text-muted-foreground">
          For example: Open on the pool, not the front. One clip of the kitchen is enough. Never link into the garage.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy || rules === view.houseRules} onClick={() => void run(() => saveRules({ propertyId, house: rules }), "Rules saved.").then((ok) => (ok ? refresh() : undefined))}>
            Save the rules (free)
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={locked || rules !== view.houseRules}
            onClick={() => void run(() => planAgain({ propertyId }), "Planning again. The old plan and film are kept aside in the video maker.")}
          >
            Plan again for about {money(planEstimateUsd)}
          </Button>
        </div>
      </div>
    </div>
  );
}

function SceneOptions({
  scene,
  propertyId,
  hasFilm,
  locked,
  fetching,
  openFile,
  onDone,
}: {
  scene: StudioScene;
  propertyId: Id<"properties">;
  hasFilm: boolean;
  locked: boolean;
  fetching: string;
  openFile: (kind: "take" | "full" | "flyer", name: string) => Promise<void>;
  onDone: () => Promise<void>;
}) {
  const editScene = useAction(api.propertyVideoStudioActions.editScene);
  const remake = useAction(api.propertyVideoStudioActions.remakeScenes);
  const chooseTake = useAction(api.propertyVideoStudioActions.chooseTake);
  const { busy, run } = useRun();
  const [engine, setEngine] = useState(scene.filmedBy);
  const [settings, setSettings] = useState(scene.settings);
  const off = locked || busy;
  const toggleHold = (what: string, on: boolean) =>
    setSettings((s) => ({ ...s, hold: on ? [...new Set([...s.hold, what])] : s.hold.filter((h) => h !== what) }));

  return (
    <div className="mt-2 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`engine-${scene.photo}`}>Filmed by</Label>
          <NativeSelect id={`engine-${scene.photo}`} className="mt-1.5" disabled={off} value={engine} onChange={(e) => setEngine(e.target.value as typeof engine)}>
            <option value="kling">Kling (a gliding camera)</option>
            <option value="worldlabs" disabled={!scene.canWorldLabs}>
              World Labs (a 3D room){scene.canWorldLabs ? "" : ": not for a scene that glides into the next photo"}
            </option>
          </NativeSelect>
        </div>
        {engine === "worldlabs" ? (
          <>
            <div>
              <Label htmlFor={`move-${scene.photo}`}>The camera</Label>
              <NativeSelect id={`move-${scene.photo}`} className="mt-1.5" disabled={off} value={settings.move} onChange={(e) => setSettings((s) => ({ ...s, move: e.target.value as "in" | "back" }))}>
                <option value="in">Moves into the room</option>
                <option value="back">Pulls back</option>
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor={`reach-${scene.photo}`}>How far it goes</Label>
              <NativeSelect id={`reach-${scene.photo}`} className="mt-1.5" disabled={off} value={settings.reach} onChange={(e) => setSettings((s) => ({ ...s, reach: e.target.value }))}>
                <option value="short">A little</option>
                <option value="normal">Normal</option>
                <option value="far">Far</option>
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor={`side-${scene.photo}`}>Drifts to</Label>
              <NativeSelect id={`side-${scene.photo}`} className="mt-1.5" disabled={off} value={settings.side} onChange={(e) => setSettings((s) => ({ ...s, side: e.target.value }))}>
                <option value="auto">Whichever suits the room</option>
                <option value="left">The left</option>
                <option value="right">The right</option>
              </NativeSelect>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2">
              {(["mirror", "screen"] as const).map((what) => (
                <label key={what} className="flex items-center gap-2">
                  <Checkbox checked={settings.hold.includes(what)} disabled={off} onCheckedChange={(on) => toggleHold(what, on === true)} />
                  Keep the {what === "mirror" ? "mirror" : "TV screen"} exactly as in the photo
                </label>
              ))}
            </div>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={off}
          onClick={() =>
            void run(
              () =>
                editScene({
                  propertyId,
                  photo: scene.photo,
                  engine,
                  ...(engine === "worldlabs"
                    ? {
                        move: settings.move,
                        reach: settings.reach as "short" | "normal" | "far",
                        side: settings.side as "auto" | "left" | "right",
                        hold: settings.hold.filter((h): h is "mirror" | "screen" => h === "mirror" || h === "screen"),
                      }
                    : {}),
                }),
              "Saved. It is used the next time this scene is made.",
            ).then((ok) => (ok ? onDone() : undefined))
          }
        >
          Save how it is filmed (free)
        </Button>
        {hasFilm ? (
          <Button
            type="button"
            size="sm"
            disabled={off}
            onClick={() => void run(() => remake({ propertyId, photos: [scene.photo], shownUsd: scene.againUsd }), "Making the scene again. The film is cut again when it is done.")}
          >
            Make this scene again for about {money(scene.againUsd)}
          </Button>
        ) : null}
      </div>
      {scene.takes.length ? (
        <ul className="space-y-2">
          {scene.takes.map((take, index) => (
            <li key={take.file} className="rounded-md border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  Take {index + 1}
                  {take.chosen ? " · in the film" : ""}
                  {take.score !== null ? ` · checked ${take.score} out of 5` : ""}
                </span>
                <span className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={fetching === take.file} onClick={() => void openFile("take", take.file)}>
                    {fetching === take.file ? "Bringing it over…" : "Watch"}
                  </Button>
                  {!take.chosen && hasFilm ? (
                    <Button type="button" variant="outline" size="sm" disabled={off} onClick={() => void run(() => chooseTake({ propertyId, photo: scene.photo, file: take.file }), "The film is being cut again with this take. Free.")}>
                      Use this take (free)
                    </Button>
                  ) : null}
                </span>
              </div>
              {take.problem || take.summary ? <p className="mt-1 text-muted-foreground">{take.problem || take.summary}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function EditorTab({ propertyId, working }: Props) {
  const load = useAction(api.propertyVideoStudioActions.chat);
  const send = useAction(api.propertyVideoStudioActions.chatSend);
  const answer = useAction(api.propertyVideoStudioActions.chatAnswer);
  const [view, setView] = useState<ChatView | null>(null);
  const [problem, setProblem] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  const take = useCallback((result: ChatView | { ok: false; message: string }, quiet = false) => {
    if (result.ok) {
      loaded.current = true;
      setProblem("");
      setView(result);
      return true;
    }
    if (quiet) return false;
    // Before anything has loaded the reason takes the place of the chat; afterwards it is a passing message.
    if (loaded.current) toast.error(result.message);
    else setProblem(result.message);
    return false;
  }, []);

  useEffect(() => {
    void load({ propertyId }).then(take, () => setProblem("The editor could not be reached. Try again."));
  }, [load, propertyId, take, working]);
  // While the editor is answering, look again every few seconds.
  const busy = view?.busy ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void load({ propertyId }).then((result) => take(result, true), () => undefined), 3000);
    return () => window.clearInterval(timer);
  }, [busy, load, propertyId, take]);
  const count = view?.items.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [count]);

  async function act(work: () => Promise<ChatView | { ok: false; message: string }>) {
    setSending(true);
    try {
      return take(await work());
    } catch {
      toast.error("That did not go through. Try again.");
      return false;
    } finally {
      setSending(false);
    }
  }

  if (problem) return <p role="alert" className="mt-3 text-sm">{problem}</p>;
  if (!view) return <p role="status" className="mt-3 text-sm text-muted-foreground">Opening the editor…</p>;

  return (
    <div className="mt-3">
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">This is an AI assistant, not a person.</strong> Tell it what to change in
        plain words, or ask it about the film. Each message costs a few cents. It changes the plan for free, and asks
        with the price before it films or replaces anything.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        Say which scene you mean by its number from The plan tab, and put several changes in one message. For
        example: &ldquo;Scene 3: move slower. Scene 7: start on the island. Leave out scene 12.&rdquo;
      </p>
      <div aria-label="Conversation with the AI editor" role="log" className="mt-3 max-h-96 space-y-2 overflow-y-auto">
        {view.items.map((item, index) =>
          item.kind === "card" ? (
            <div key={`${item.id}-${index}`} className="rounded-lg border border-gold/50 bg-gold-wash/40 p-4 text-sm">
              <p className="font-medium">{item.text}</p>
              {item.cost ? <p className="mt-1">{item.cost}</p> : null}
              {item.state === "waiting" ? (
                <div className="mt-2 flex gap-2">
                  <Button type="button" size="sm" disabled={sending || working} onClick={() => void act(() => answer({ propertyId, id: item.id, yes: true }))}>
                    Yes, do it
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => void act(() => answer({ propertyId, id: item.id, yes: false }))}>
                    No
                  </Button>
                </div>
              ) : (
                <p className="mt-1 text-muted-foreground">{item.result || (item.state === "no" ? "You said no." : item.state === "yes" ? "You said yes." : item.state)}</p>
              )}
            </div>
          ) : (
            <p
              key={index}
              className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${item.kind === "you" ? "ml-8 bg-muted" : item.kind === "note" ? "text-muted-foreground" : "mr-8 border bg-card"}`}
            >
              {item.kind === "you" ? <span className="sr-only">You: </span> : item.kind === "editor" ? <span className="sr-only">Editor: </span> : null}
              {item.text}
            </p>
          ),
        )}
        {view.busy ? <p role="status" className="text-sm text-muted-foreground">{view.doing || "The editor is thinking"}…</p> : null}
        <div ref={end} />
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const message = text.trim();
          if (!message) return;
          void act(() => send({ propertyId, text: message })).then((ok) => (ok ? setText("") : undefined));
        }}
      >
        <Input
          aria-label="Message to the AI editor"
          maxLength={1500}
          aria-describedby="video-editor-hint"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={sending || view.busy || !text.trim()}>
          Send
        </Button>
      </form>
      {/* Under the box and its Send button: the editor's own suggestion when it has one, else an example. */}
      <p id="video-editor-hint" className="mt-1.5 text-xs text-muted-foreground">
        {view.suggest ? `Suggested: ${view.suggest}` : "For example: Scene 3: move slower. Scene 7: start on the island."}
      </p>
    </div>
  );
}

function KitTab({ propertyId, working }: Props) {
  const load = useAction(api.propertyVideoStudioActions.kit);
  const { fetching, openFile } = useFile(propertyId);
  const [view, setView] = useState<KitView | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    void load({ propertyId }).then(
      (result) => (result.ok ? setView(result) : setProblem(result.message)),
      () => setProblem("The listing kit could not be loaded. Try again."),
    );
  }, [load, propertyId, working]);

  async function copy(what: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${what} copied.`);
    } catch {
      toast.error("Could not copy. Select the text and copy it by hand.");
    }
  }

  if (problem) return <p role="alert" className="mt-3 text-sm">{problem}</p>;
  if (!view) return <p role="status" className="mt-3 text-sm text-muted-foreground">Loading the listing kit…</p>;
  if (!view.posts.length && !view.email) {
    return (
      <p role="status" className="mt-3 text-sm">
        {view.making ? "The listing kit is being written. Look again in a few minutes." : "The video maker writes a listing kit after the film is made. There is none for this film yet."}
      </p>
    );
  }
  const { email, flyer } = view;
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-muted-foreground">
        Written by the video maker to go with the film. Check every fact before you post or send.
      </p>
      {view.posts.map((post, index) => (
        <div key={index} className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold capitalize">{post.kind || `Post ${index + 1}`}</h4>
            <Button type="button" variant="outline" size="sm" onClick={() => void copy("Post", post.text)}>
              Copy
            </Button>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm">{post.text}</p>
        </div>
      ))}
      {email ? (
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Announcement email: {email.subject}</h4>
            <Button type="button" variant="outline" size="sm" onClick={() => void copy("Email", `${email.subject}\n\n${email.text}`)}>
              Copy
            </Button>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm">{email.text}</p>
        </div>
      ) : null}
      {flyer ? (
        <Button type="button" variant="outline" disabled={fetching === flyer} onClick={() => void openFile("flyer", flyer)}>
          {fetching === flyer ? "Bringing it over…" : "Open the kit's flyer (PDF)"}
        </Button>
      ) : null}
    </div>
  );
}
