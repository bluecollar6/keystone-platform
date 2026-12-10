"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import { Copy, FileText, Flag, Plus } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import {
  clearShowingDraft,
  readSellerUpdateChoices,
  readShowingDraft,
  writeSellerUpdateChoices,
  showingDraftTimes,
  writeShowingDraft,
  type SavedShowing,
  type ShowingForm,
} from "@/lib/showing-drafts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { downloadSellerUpdatePdf, hasUndrawable, sellerUpdatePrintText } from "@/components/dashboard/property-showings-pdf";
import { formatOfferDate, isRealDate } from "../../../convex/lib/offers";
import {
  FUTURE_DATE,
  INTEREST_LABELS,
  SHOWINGS_MAX,
  SHOWING_LIMITS,
  cleanShowing,
  formatShowingWhen,
  isRealTime,
  sameShowing,
  sellerUpdate,
  sellerUpdateText,
  showingWords,
  type Interest,
  type ShowingTerms,
} from "../../../convex/lib/showings";

export type ShowingsProperty = { _id: Id<"properties">; address: string; city?: string; state?: string; zip?: string };

/** The list's "saved" message: remembered when shown, taken away when a later save is refused. */
type SavedToast = { remember: (id: string | number) => void; dismiss: () => void };

/** Every box in the order of the page: the first one wrong gets the focus on a refused save. */
const BOX_ORDER = ["date", "time", "feedback", "showingAgent", "brokerage"] as const;
type Box = (typeof BOX_ORDER)[number];
const boxId = (box: Box) => `showing-${box}`;

const two = (value: number) => String(value).padStart(2, "0");
/** The agent's own today, "YYYY-MM-DD", on their clock. */
export const localToday = (now: Date) => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
/** Now, rounded down to 5 minutes: "10:25". */
export const localTimeNow = (now: Date) => `${two(now.getHours())}:${two(now.getMinutes() - (now.getMinutes() % 5))}`;
/**
 * The agent's today, kept current while the page stays open (every minute, and when the tab or window comes back), so
 * a form left open past midnight takes the new day. `refresh` works it out at once, for a check or a save.
 */
function useLiveToday(): [string, () => string] {
  const [today, setToday] = useState(() => localToday(new Date()));
  useEffect(() => {
    const refresh = () => setToday(localToday(new Date()));
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const refresh = () => {
    const now = localToday(new Date());
    setToday(now);
    return now;
  };
  return [today, refresh];
}

/** "YYYY-MM-DD" a number of days before another (calendar arithmetic, no time zone). */
function daysBefore(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

function formOf(saved: ShowingTerms | null, start: { date: string; time: string }): ShowingForm {
  return {
    date: saved?.date ?? start.date,
    time: saved?.time ?? start.time,
    showingAgent: saved?.showingAgent ?? "",
    brokerage: saved?.brokerage ?? "",
    interest: saved?.interest ?? "",
    priceCameUp: saved?.priceCameUp === true,
    conditionCameUp: saved?.conditionCameUp === true,
    feedback: saved?.feedback ?? "",
    followUp: saved?.followUp === true,
  };
}

/** Two forms hold the same typing, box by box. */
function sameForm(a: ShowingForm, b: ShowingForm): boolean {
  const flat = (form: ShowingForm) => [
    ...BOX_ORDER.map((box) => form[box]),
    form.interest,
    form.priceCameUp,
    form.conditionCameUp,
    form.followUp,
  ];
  const [left, right] = [flat(a), flat(b)];
  return left.every((value, index) => value === right[index]);
}

/** The boxes read as details, with what is wrong with each box. `today` is the agent's own. */
function readForm(form: ShowingForm, today: string): { terms: ShowingTerms | null; errors: Partial<Record<Box, string>> } {
  const errors: Partial<Record<Box, string>> = {};
  if (!isRealDate(form.date)) errors.date = "Pick a real date.";
  else if (form.date > today) errors.date = FUTURE_DATE;
  if (!isRealTime(form.time)) errors.time = "Pick a real time.";
  const terms = cleanShowing({
    date: form.date,
    time: form.time,
    showingAgent: form.showingAgent,
    brokerage: form.brokerage,
    interest: form.interest || undefined,
    priceCameUp: form.priceCameUp,
    conditionCameUp: form.conditionCameUp,
    feedback: form.feedback,
    followUp: form.followUp,
  });
  return { terms: Object.keys(errors).length ? null : terms, errors };
}

const errorText = (error: unknown, fallback: string) =>
  (error instanceof Error ? error.message.match(/Uncaught Error: ([^\n]+)/)?.[1]?.trim() : undefined) || fallback;

/** The first 80 characters of the feedback, in quotes, for telling one showing from another. */
function feedbackStart(feedback?: string): string {
  if (!feedback) return "No feedback written.";
  const characters = Array.from(feedback.replace(/\s+/g, " ").trim());
  return `“${characters.slice(0, 80).join("").trimEnd()}${characters.length > 80 ? "…" : ""}”`;
}

const addressOf = (property: ShowingsProperty) =>
  [property.address, property.city, [property.state, property.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");

/**
 * The showings logged on a property and what the showing agents said, newest first, and the seller update made from
 * them. Nothing is sent and nothing is interpreted. Viewers can read, copy and download.
 */
export function ShowingsSection({
  property,
  agent,
  canEdit,
}: {
  property: ShowingsProperty;
  agent?: FlyerAgent | null;
  canEdit: boolean;
}) {
  const showings = useAuthedQuery(api.propertyShowings.list, { propertyId: property._id }) as SavedShowing[] | undefined;
  // Unsaved details are kept for this person only, so the list waits until it knows who is signed in.
  const { user } = useUser();
  return (
    <section id="showings" aria-labelledby="showings-heading" className="mt-10 scroll-mt-6">
      {/* Focusable so the link at the top of the stage can move the reader here. */}
      <h2 id="showings-heading" tabIndex={-1} className="scroll-mt-24 text-2xl focus:outline-none">
        Showings
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {canEdit
          ? "Log each showing and what the showing agent said. The seller update lays it out as you wrote it."
          : "The showings logged on this property and what the showing agents said."}
      </p>
      {showings === undefined || user === undefined ? (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          Loading the showings…
        </p>
      ) : (
        <ShowingsBoard
          property={property}
          agent={agent}
          canEdit={canEdit}
          showings={showings}
          userId={user?.id ?? null}
        />
      )}
    </section>
  );
}

function ShowingsBoard({
  property,
  agent,
  canEdit,
  showings,
  userId,
}: {
  property: ShowingsProperty;
  agent?: FlyerAgent | null;
  canEdit: boolean;
  showings: SavedShowing[];
  userId: string | null;
}) {
  const removeShowing = useMutation(api.propertyShowings.remove);
  const updateShowing = useMutation(api.propertyShowings.update);
  const draftKey = canEdit && userId ? userId : null;
  /** "new", a showing's id, or null: one showing is changed at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  const [editorChanged, setEditorChanged] = useState(false);
  const [removing, setRemoving] = useState<SavedShowing | null>(null);
  const [busy, setBusy] = useState(false);
  /** A seller update PDF is being made: nothing it is made from changes until it is ready. */
  const [printing, setPrinting] = useState(false);
  /** Details moved from a showing removed elsewhere into a new one. */
  const [carried, setCarried] = useState<ShowingForm | null>(null);
  const savedToastId = useRef<string | number | null>(null);
  const savedToast: SavedToast = {
    remember: (id) => {
      savedToastId.current = id;
    },
    dismiss: () => {
      if (savedToastId.current !== null) toast.dismiss(savedToastId.current);
    },
  };

  // Unsaved details left in this tab come back: the first time this person may edit here, open the newest one.
  const [draftsRead, setDraftsRead] = useState<string | null>(null);
  if (draftKey && draftsRead !== draftKey) {
    setDraftsRead(draftKey);
    const kept = Object.entries(showingDraftTimes(draftKey, property._id))
      .filter(([id]) => id === "new" || showings.some((showing) => showing._id === id))
      .sort((a, b) => b[1] - a[1]);
    if (kept.length && editing === null) setEditing(kept[0][0]);
  }
  // Drafts for showings deleted since are dropped once, after rendering: dropping one tells the page around this one.
  const swept = useRef<string | null>(null);
  useEffect(() => {
    if (!draftKey || swept.current === draftKey) return;
    swept.current = draftKey;
    for (const id of Object.keys(showingDraftTimes(draftKey, property._id))) {
      if (id !== "new" && !showings.some((showing) => showing._id === id)) clearShowingDraft(draftKey, property._id, id);
    }
  }, [draftKey, showings, property._id]);

  const editedShowing = editing && editing !== "new" ? (showings.find((showing) => showing._id === editing) ?? null) : null;
  const goneElsewhere = editing !== null && editing !== "new" && editedShowing === null;
  const followUps = showings.filter((showing) => showing.followUp).length;
  const close = () => {
    setEditing(null);
    setEditorChanged(false);
    setCarried(null);
  };

  // One press clears "get back to them", under the same rule as any save: never over a copy saved elsewhere since.
  async function markDone(showing: SavedShowing) {
    setBusy(true);
    try {
      await updateShowing({
        id: showing._id as Id<"propertyShowings">,
        terms: { ...cleanShowing(showing), followUp: false },
        basedOn: showing.updatedAt,
      });
      toast.success("Marked as done.");
      // The button goes once the list updates: the reader is put on the card's heading, not lost to the page.
      document.getElementById(`showing-${showing._id}-heading`)?.focus();
    } catch (error) {
      const message = errorText(error, "");
      toast.error(
        /saved somewhere else|Showing not found/.test(message)
          ? "This showing changed or was removed somewhere else. Look at it again."
          : message || "The showing could not be saved. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await removeShowing({ id: removing._id as Id<"propertyShowings"> });
      if (draftKey) clearShowingDraft(draftKey, property._id, removing._id);
      toast.success("Showing removed.");
      setRemoving(null);
    } catch (error) {
      toast.error(errorText(error, "The showing could not be removed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  // Phone-width touch size; the usual small size from sm up.
  const small = "min-h-11 sm:min-h-9";

  return (
    <div className="mt-6">
      <p className="text-sm">
        {showings.length === 0
          ? "No showings logged yet."
          : `${showings.length} ${showings.length === 1 ? "showing" : "showings"} logged`}
        {followUps > 0 ? (
          <span className="ml-3 inline-flex items-center gap-1.5 text-muted-foreground">
            <Flag className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            {followUps} to get back to
          </span>
        ) : null}
      </p>
      {canEdit ? (
        <div className="mt-4">
          <Button type="button" disabled={editing !== null || printing || showings.length >= SHOWINGS_MAX} onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Log a showing
          </Button>
          {showings.length >= SHOWINGS_MAX ? (
            <p className="mt-2 text-sm text-muted-foreground">
              A property holds up to {SHOWINGS_MAX} showings. Remove an old one to log another.
            </p>
          ) : null}
        </div>
      ) : null}

      {editing !== null ? (
        <div className="mt-6">
          <ShowingEditor
            key={editing}
            property={property}
            showingId={editing}
            saved={editedShowing}
            gone={goneElsewhere}
            full={showings.length >= SHOWINGS_MAX}
            others={showings.filter((showing) => showing._id !== editing)}
            start={editing === "new" ? carried : null}
            draftKey={draftKey}
            savedToast={savedToast}
            onChanged={setEditorChanged}
            onClose={close}
            onAddAsNew={(form) => {
              // The removed showing's details become a new one: its kept draft moves with them.
              if (draftKey) clearShowingDraft(draftKey, property._id, editing);
              setCarried(form);
              setEditing("new");
            }}
          />
        </div>
      ) : null}

      {showings.length > 0 ? (
        <ol className="mt-6 space-y-3" aria-label="Showings, newest first">
          {showings.map((showing) => {
            const when = formatShowingWhen(showing);
            const who = [showing.showingAgent, showing.brokerage].filter(Boolean).join(", ");
            return (
              <li key={showing._id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/[0.07]">
                <h3 id={`showing-${showing._id}-heading`} tabIndex={-1} className="font-medium focus:outline-none">
                  {when}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">{showingWords(showing)}</p>
                <p className="mt-2 whitespace-pre-line text-sm">{showing.feedback ?? "No feedback written."}</p>
                {showing.followUp ? (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3">
                    <p className="inline-flex items-center gap-1.5 text-sm font-medium">
                      <Flag className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      Get back to them
                    </p>
                    {canEdit ? (
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50 sm:min-h-0"
                        disabled={busy || printing || editing === showing._id}
                        aria-label={`Mark as done: the showing on ${when}`}
                        onClick={() => void markDone(showing)}
                      >
                        Mark as done
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {who ? <p className="mt-2 text-sm text-muted-foreground">Shown by {who}</p> : null}
                {showing.offSellerUpdate ? <p className="mt-2 text-sm text-muted-foreground">Left off the seller update</p> : null}
                {canEdit ? (
                  <div className="mt-3 flex flex-wrap gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={small}
                      disabled={editing !== null || printing}
                      aria-label={`Edit the showing on ${when}`}
                      onClick={() => setEditing(showing._id)}
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={small}
                      disabled={busy || printing || editing === showing._id}
                      aria-label={`Remove the showing on ${when}`}
                      onClick={() => setRemoving(showing)}
                    >
                      Remove
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}

      <SellerUpdatePanel
        property={property}
        agent={agent}
        showings={showings}
        editorChanged={editorChanged}
        canEdit={canEdit}
        userId={userId}
        printing={printing}
        onPrinting={setPrinting}
      />

      <AlertDialog open={removing !== null} onOpenChange={(open) => (busy || open ? undefined : setRemoving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the showing on {removing ? formatShowingWhen(removing) : ""}?</AlertDialogTitle>
            {/* Two showings on the same day are told apart by what was said. */}
            <p className="text-sm text-muted-foreground">{removing ? feedbackStart(removing.feedback) : ""}</p>
            <AlertDialogDescription>It is deleted from this property. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void confirmRemove()}>
              {busy ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ShowingEditor({
  property,
  showingId,
  saved,
  gone,
  full,
  others,
  start,
  draftKey,
  savedToast,
  onChanged,
  onClose,
  onAddAsNew,
}: {
  property: ShowingsProperty;
  /** "new" for a showing not logged yet. */
  showingId: string;
  saved: SavedShowing | null;
  /** The showing being changed was removed somewhere else: its details stay on screen but cannot be saved to it. */
  gone: boolean;
  /** The property holds the most showings it can: nothing can be logged as a new one. */
  full: boolean;
  /** The property's other saved showings, newest first: for "already logged" and "Same as before". */
  others: SavedShowing[];
  /** Details to start a new showing from, carried over from one removed elsewhere. */
  start: ShowingForm | null;
  draftKey: string | null;
  savedToast: SavedToast;
  onChanged: (changed: boolean) => void;
  onClose: () => void;
  onAddAsNew: (form: ShowingForm) => void;
}) {
  const addShowing = useMutation(api.propertyShowings.add);
  const updateShowing = useMutation(api.propertyShowings.update);
  const isNew = showingId === "new";
  // A new showing starts at the agent's today and now (rounded down to 5 minutes), set when the editor opens; the latest
  // date allowed follows the clock.
  const [opened] = useState(() => {
    const now = new Date();
    return { date: localToday(now), time: localTimeNow(now) };
  });
  const [today, refreshToday] = useLiveToday();
  // Details carried over come first, then unsaved details kept in this tab.
  const [draft] = useState(() => (start ? null : draftKey ? readShowingDraft(draftKey, property._id, showingId) : null));
  const [form, setForm] = useState<ShowingForm>(() => start ?? draft?.form ?? formOf(saved, opened));
  // The saved copy the boxes were filled from, and the newest saved copy this screen has been told about.
  const [loaded, setLoaded] = useState<SavedShowing | null>(draft ? draft.loaded : saved);
  const [seen, setSeen] = useState<number | null>(saved?.updatedAt ?? null);
  const [checked, setChecked] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<Box>>(() => new Set());
  const [saving, setSaving] = useState(false);
  // A date or time box left half filled holds no value the page can see; the browser says it cannot read it.
  const [unreadable, setUnreadable] = useState<{ date: boolean; time: boolean }>({ date: false, time: false });
  /** A saved showing these details look like: asked about before logging, never refused. */
  const [lookalike, setLookalike] = useState<SavedShowing | null>(null);

  const checkOn = (day: string) => {
    const read = readForm(form, day);
    return {
      errors: {
        ...read.errors,
        ...(unreadable.date ? { date: "Pick a real date." } : {}),
        ...(unreadable.time ? { time: "Pick a real time." } : {}),
      } as Partial<Record<Box, string>>,
      terms: unreadable.date || unreadable.time ? null : read.terms,
    };
  };
  const { errors, terms } = checkOn(today);
  // Said to a screen reader in the feedback box only while the date and time stand: never beside a refusal of them.
  const whenKnown = isRealDate(form.date) && isRealTime(form.time) && !errors.date && !errors.time;
  const fill = (copy: SavedShowing | null) => {
    setForm(formOf(copy, opened));
    setLoaded(copy);
    setChecked(false);
    setTouched(new Set());
    setUnreadable({ date: false, time: false });
  };
  // Saved again elsewhere: with no edits since the boxes were filled, show the new copy; with edits, keep them and
  // say so. Adjusted while rendering, not in an effect.
  const savedAt = saved?.updatedAt ?? null;
  if (!isNew && !gone && savedAt !== seen) {
    setSeen(savedAt);
    if (terms && saved && sameShowing(terms, saved)) setLoaded(saved);
    // Saved again with the same details (only its Include tick changed): taken quietly, so a save is based on it.
    else if (saved && loaded && sameShowing(loaded, saved)) setLoaded(saved);
    else if (sameForm(form, formOf(loaded, opened))) fill(saved);
  }
  // The heading names the saved copy, never the boxes, so it does not change while the date is being typed.
  const headingCopy = saved ?? loaded;
  const savedElsewhere = !isNew && !gone && (loaded?.updatedAt ?? null) !== savedAt;
  const changed = isNew ? !sameForm(form, formOf(null, opened)) : !(terms && saved && sameShowing(terms, saved));
  const shown = (box: Box) => (checked || touched.has(box) ? errors[box] : undefined);
  const touch = (box: Box) => setTouched((current) => (current.has(box) ? current : new Set([...current, box])));
  const set = <K extends keyof ShowingForm>(field: K, value: ShowingForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setLookalike(null);
  };
  // "Same as before": who showed it on this property's earlier showings, most recent first, at most three.
  const before: { showingAgent: string; brokerage: string }[] = [];
  for (const other of others) {
    const pair = { showingAgent: other.showingAgent ?? "", brokerage: other.brokerage ?? "" };
    if (!pair.showingAgent && !pair.brokerage) continue;
    if (before.some((seen) => seen.showingAgent === pair.showingAgent && seen.brokerage === pair.brokerage)) continue;
    if (before.push(pair) === 3) break;
  }

  useEffect(() => onChanged(changed), [changed, onChanged]);
  // Keep the unsaved details in this tab; forget them once nothing differs from what is saved.
  useEffect(() => {
    if (!draftKey) return;
    if (changed) writeShowingDraft(draftKey, property._id, showingId, { form, loaded });
    else clearShowingDraft(draftKey, property._id, showingId);
  }, [draftKey, property._id, showingId, changed, form, loaded]);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  // Opened: the date and time are already there, so the first tap lands in the feedback box.
  const feedbackBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => feedbackBox.current?.focus({ preventScroll: false }), []);

  async function submit(anyway: boolean) {
    setChecked(true);
    // Checked against today as it is now, not as it was when the page last drew.
    const { errors, terms } = checkOn(refreshToday());
    const bad = BOX_ORDER.find((box) => errors[box]);
    if (bad || !terms) {
      savedToast.dismiss();
      toast.error("Some boxes need fixing. Each one says what is wrong under it.");
      const box = bad ? document.getElementById(boxId(bad)) : null;
      box?.focus({ preventScroll: true });
      box?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    // A showing retyped by mistake: asked about first (same date, and the same time or the same words), never refused.
    const words = (text?: string) => (text ?? "").trim().toLowerCase();
    const twin = isNew && !anyway
      ? others.find((other) => other.date === terms.date && (other.time === terms.time || (words(terms.feedback) !== "" && words(other.feedback) === words(terms.feedback))))
      : undefined;
    if (twin) {
      setLookalike(twin);
      return;
    }
    setLookalike(null);
    setSaving(true);
    try {
      if (isNew) await addShowing({ propertyId: property._id, terms });
      else await updateShowing({ id: showingId as Id<"propertyShowings">, terms, basedOn: savedAt ?? 0 });
      if (draftKey) clearShowingDraft(draftKey, property._id, showingId);
      savedToast.remember(toast.success("Showing saved."));
      onChanged(false);
      onClose();
    } catch (error) {
      savedToast.dismiss();
      toast.error(errorText(error, "The showing could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  function closeEditor() {
    if (draftKey) clearShowingDraft(draftKey, property._id, showingId);
    onChanged(false);
    onClose();
  }

  const error = (box: Box) =>
    shown(box) ? (
      <p id={`${boxId(box)}-error`} className="mt-1.5 text-sm text-error">
        {shown(box)}
      </p>
    ) : null;
  const describedBy = (box: Box) => [`${boxId(box)}-help`, shown(box) ? `${boxId(box)}-error` : ""].filter(Boolean).join(" ");
  const help = (box: Box, words: string) => (
    <p id={`${boxId(box)}-help`} className="mt-1.5 text-sm text-muted-foreground">
      {words}
    </p>
  );
  const whenBox = (box: "date" | "time", label: string, words: string) => (
    <div className="min-w-0">
      <Label htmlFor={boxId(box)}>{label}</Label>
      <Input
        id={boxId(box)}
        type={box}
        className="mt-1.5"
        max={box === "date" ? today : undefined}
        value={form[box]}
        aria-invalid={Boolean(shown(box)) || undefined}
        aria-describedby={describedBy(box)}
        onChange={(e) => {
          const bad = e.target.validity?.badInput === true;
          setUnreadable((current) => ({ ...current, [box]: bad }));
          set(box, e.target.value);
        }}
        onBlur={(e) => {
          const bad = e.target.validity?.badInput === true;
          setUnreadable((current) => ({ ...current, [box]: bad }));
          if (box === "date") refreshToday();
          touch(box);
        }}
      />
      {help(box, words)}
      {error(box)}
    </div>
  );
  const textBox = (box: "showingAgent" | "brokerage", label: string) => (
    <div className="min-w-0">
      <Label htmlFor={boxId(box)}>{label}</Label>
      <Input
        id={boxId(box)}
        className="mt-1.5"
        maxLength={SHOWING_LIMITS[box]}
        value={form[box]}
        aria-describedby="showing-who-help"
        onChange={(e) => set(box, e.target.value)}
        onBlur={() => touch(box)}
      />
      {error(box)}
    </div>
  );
  const tick = (field: "priceCameUp" | "conditionCameUp" | "followUp", label: string, helpId?: string) => (
    <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
      <input
        type="checkbox"
        className="h-4 w-4 shrink-0"
        checked={form[field]}
        aria-describedby={helpId}
        onChange={(e) => set(field, e.target.checked)}
      />
      {label}
    </label>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
      noValidate
      aria-labelledby="showing-editor-heading"
      className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7"
    >
      <h3 id="showing-editor-heading" className="font-display text-lg">
        {isNew ? "A new showing" : headingCopy ? `Changing the showing on ${formatShowingWhen(headingCopy)}` : "Changing a showing"}
      </h3>
      {gone ? (
        <div role="status" className="mt-4 rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
          <p>This showing was removed somewhere else, so it cannot be saved here. Your details are still below.</p>
          {full ? (
            <p className="mt-1">This property already holds {SHOWINGS_MAX} showings, so these details cannot be logged as a new one.</p>
          ) : (
            <Button type="button" variant="link" className="mt-1 h-auto p-0 text-warning" onClick={() => onAddAsNew(form)}>
              Log these details as a new showing
            </Button>
          )}
        </div>
      ) : null}
      {savedElsewhere ? (
        <div role="status" className="mt-4 rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
          <p>This showing was saved again somewhere else while you were changing it. Saving here replaces those details with yours.</p>
          <Button type="button" variant="link" className="mt-1 h-auto p-0 text-warning" onClick={() => fill(saved)}>
            Show the saved details instead
          </Button>
        </div>
      ) : null}

      {/* Nothing can be typed while the save is on its way, so nothing typed is lost when the editor closes. */}
      <fieldset disabled={saving} className="min-w-0">
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {whenBox("date", "Date", "The day of the showing.")}
          {whenBox("time", "Time", "Change it if the showing was earlier.")}
        </div>

        {/* One choice of three, so it can never say both; joined pressable buttons, 44 px tall to the finger on a phone. */}
        <div className="mt-5">
          <p id="showing-interest-label" className="text-sm font-medium">
            Interest
          </p>
          <div
            role="group"
            aria-labelledby="showing-interest-label"
            className="mt-1.5 inline-flex overflow-hidden rounded-md border border-input bg-paper"
          >
            {(["", "interested", "notInterested"] as const).map((choice) => (
              <button
                key={choice || "notSaid"}
                type="button"
                aria-pressed={form.interest === choice}
                onClick={() => set("interest", choice as "" | Interest)}
                className={`min-h-11 border-r border-input px-3 text-sm transition-colors last:border-r-0 sm:min-h-8 ${
                  form.interest === choice ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                {INTEREST_LABELS[choice || "notSaid"]}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid gap-1 sm:grid-cols-2">
          {tick("priceCameUp", "Price came up")}
          {tick("conditionCameUp", "Condition came up")}
        </div>

        <div className="mt-5">
          <Label htmlFor={boxId("feedback")}>What the showing agent said</Label>
          <Textarea
            ref={feedbackBox}
            id={boxId("feedback")}
            className="mt-1.5 min-h-24"
            maxLength={SHOWING_LIMITS.feedback}
            value={form.feedback}
            aria-describedby={[whenKnown ? "showing-feedback-when" : "", describedBy("feedback")].filter(Boolean).join(" ")}
            onChange={(e) => set("feedback", e.target.value)}
            onBlur={() => touch("feedback")}
          />
          {/* The first tap lands here: a screen reader says when the showing is logged for, filled in above. */}
          {whenKnown ? (
            <p id="showing-feedback-when" className="sr-only">
              For {formatShowingWhen(form)}: change the date and time above if the showing was earlier.
            </p>
          ) : null}
          {help(
            "feedback",
            "Write what was said about the house, not about the buyers or the neighbours. As they said it, like: Liked the kitchen, thought the yard was small. The seller update prints this as written.",
          )}
          {error("feedback")}
        </div>

        <p className="mt-6 text-sm font-medium">Who showed it (optional)</p>
        <div className="mt-2 grid gap-5 sm:grid-cols-2">
          {textBox("showingAgent", "Showing agent")}
          {textBox("brokerage", "Their brokerage")}
        </div>
        {before.length ? (
          <div className="mt-2">
            <p className="text-sm text-muted-foreground">Same as before:</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {before.map((pair) => {
                const label = [pair.showingAgent, pair.brokerage].filter(Boolean).join(", ");
                return (
                  <Button
                    key={label}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                    aria-label={`Same as before: ${label}`}
                    onClick={() => {
                      setForm((current) => ({ ...current, showingAgent: pair.showingAgent, brokerage: pair.brokerage }));
                      setLookalike(null);
                    }}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          </div>
        ) : null}
        <p id="showing-who-help" className="mt-1.5 text-sm text-muted-foreground">
          For you only: never on the seller update.
        </p>

        <div className="mt-4">
          {tick("followUp", "I still need to get back to this agent", "showing-followUp-help")}
          <p id="showing-followUp-help" className="text-sm text-muted-foreground">
            Shows on Today under To get back to. Marking it done there or here clears this tick.
          </p>
        </div>

        {lookalike ? null : (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving || gone || (!changed && !isNew)}>
              {saving ? "Saving…" : isNew ? "Log this showing" : "Save"}
            </Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={closeEditor}>
              {changed ? "Close without saving" : "Close"}
            </Button>
          </div>
        )}
        {lookalike ? (
          <div role="status" className="mt-6 text-sm">
            <p>This looks like the showing already logged for {formatShowingWhen(lookalike)}.</p>
            <div className="mt-2 flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={() => void submit(true)}>
                Log it anyway
              </Button>
              <Button type="button" variant="ghost" onClick={closeEditor}>
                Close without saving
              </Button>
            </div>
          </div>
        ) : null}
      </fieldset>
      {changed ? <p className="mt-2 text-sm">These details are not saved yet.</p> : null}
    </form>
  );
}

/**
 * The seller update for a chosen range: the number of showings and each one's date, the agent's own words and the
 * feedback as written. The agent checks what goes in, then copies the text or downloads a PDF and sends it
 * themselves. Nothing is sent from here, and no tally or verdict is made.
 */
function SellerUpdatePanel({
  property,
  agent,
  showings,
  editorChanged,
  canEdit,
  userId,
  printing,
  onPrinting,
}: {
  property: ShowingsProperty;
  agent?: FlyerAgent | null;
  showings: SavedShowing[];
  editorChanged: boolean;
  canEdit: boolean;
  /** The choices are kept in this tab for this person. */
  userId: string | null;
  printing: boolean;
  onPrinting: (printing: boolean) => void;
}) {
  const setOffSellerUpdate = useMutation(api.propertyShowings.setOffSellerUpdate);
  // The agent's today, kept current: a page left open past midnight moves on to the new day.
  const [today, freshToday] = useLiveToday();
  // The dates come back after a reload (this tab only).
  const [kept] = useState(() => (userId ? readSellerUpdateChoices(userId, property._id) : null));
  // It starts with every saved showing; "Last 7 days" narrows it. A date the agent picks stands on its own; one
  // untouched follows the day.
  const [preset, setPreset] = useState<"all" | "last7">(kept?.preset ?? "all");
  const [pickedFrom, setPickedFrom] = useState<string | null>(kept?.from ?? null);
  const [pickedTo, setPickedTo] = useState<string | null>(kept?.to ?? null);
  const dates = showings.map((showing) => showing.date).sort();
  const earliest = dates[0] && dates[0] < today ? dates[0] : today;
  // The latest date allowed: today, or a later saved showing's date (one logged by a teammate a time zone ahead), so
  // every saved showing can be included.
  const latest = dates[dates.length - 1];
  const lastDay = latest && latest > today ? latest : today;
  const from = pickedFrom ?? (preset === "last7" ? daysBefore(today, 6) : earliest);
  const to = pickedTo ?? (preset === "last7" ? today : lastDay);
  const choose = (next: "all" | "last7") => {
    freshToday();
    setPreset(next);
    setPickedFrom(null);
    setPickedTo(null);
  };
  const chosen = pickedFrom === null && pickedTo === null ? preset : null;
  useEffect(() => {
    if (userId) writeSellerUpdateChoices(userId, property._id, { preset, from: pickedFrom, to: pickedTo });
  }, [userId, property._id, preset, pickedFrom, pickedTo]);
  // Leaving a showing off is saved on it, so a new window or a teammate sees the same ticks.
  const [ticking, setTicking] = useState<ReadonlySet<string>>(() => new Set());
  async function include(showing: SavedShowing, on: boolean) {
    setTicking((current) => new Set([...current, showing._id]));
    try {
      await setOffSellerUpdate({ id: showing._id as Id<"propertyShowings">, off: !on, basedOn: showing.updatedAt });
    } catch (error) {
      const message = errorText(error, "");
      toast.error(
        /saved somewhere else|Showing not found/.test(message)
          ? "This showing changed or was removed somewhere else. Look at it again."
          : message || "That could not be saved. Try again.",
      );
    } finally {
      setTicking((current) => new Set([...current].filter((id) => id !== showing._id)));
    }
  }
  // When copying was refused: the box then shows the update as it is now, prepared at that moment.
  const [refusedAt, setRefusedAt] = useState<Date | null>(null);
  const fallbackBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (refusedAt === null) return;
    fallbackBox.current?.focus();
    fallbackBox.current?.select();
  }, [refusedAt]);

  const address = addressOf(property);
  const rangeProblem = !isRealDate(from) || !isRealDate(to)
    ? "Pick real dates."
    : to > lastDay
      ? FUTURE_DATE
      : from > to
        ? "The From date is after the To date."
        : null;
  const inRange = rangeProblem ? [] : showings.filter((showing) => showing.date >= from && showing.date <= to);
  const included = inRange.filter((showing) => !showing.offSellerUpdate);
  const agentLines = agentLinesOf(agent);
  // The preview is the text as it will be sent, without the "Prepared" time, which is set when it is copied or made.
  const preview = rangeProblem ? "" : sellerUpdateText(sellerUpdate(address, from, to, included, inRange.length), "", agentLines);
  const blocked = Boolean(rangeProblem) || editorChanged;
  const textAt = (when: Date) =>
    sellerUpdatePrintText({ address, from, to, showings: included, logged: inRange.length, agent, preparedOn: when }).plain;
  // Always what the agent sees now: a showing left off or out of the dates never stays in the box.
  const fallback = refusedAt && !rangeProblem ? textAt(refusedAt) : null;
  // Saved showings the chosen dates leave out, said on the agent's screen only.
  const outside = rangeProblem ? [] : showings.filter((showing) => showing.date < from || showing.date > to);
  const earliestOutside = outside.map((showing) => showing.date).sort()[0];

  function copy() {
    const when = new Date();
    const text = textAt(when);
    // Written in the press itself, with nothing awaited first: Safari refuses a clipboard write after a wait.
    let writing: Promise<void>;
    try {
      writing = navigator.clipboard.writeText(text);
    } catch (error) {
      writing = Promise.reject(error);
    }
    writing.then(
      () => {
        setRefusedAt(null);
        toast.success("Copied. Paste it into your own email or message to the seller.");
      },
      // Some browsers refuse: the text is put in a box, selected, to copy by hand.
      () => setRefusedAt(when),
    );
  }

  // What a PDF is made from: the dates, the count, and each listed showing as saved. Compared when the file is ready.
  const madeFrom = JSON.stringify([address, from, to, inRange.length, included.map((showing) => [showing._id, showing.updatedAt]), agentLines]);
  const shownNow = useRef(madeFrom);
  useEffect(() => {
    shownNow.current = madeFrom;
  });

  async function download() {
    const pressed = madeFrom;
    onPrinting(true);
    try {
      const saved = await downloadSellerUpdatePdf(
        { address, from, to, showings: included, logged: inRange.length, agent, preparedOn: new Date() },
        () => shownNow.current === pressed,
      );
      // A teammate's save can still land while it is made: a file that no longer matches the screen is never given.
      if (saved === false) toast.error("The showings changed while the PDF was being made. Press Download PDF again.");
    } catch {
      toast.error("The PDF could not be made. Try again.");
    } finally {
      onPrinting(false);
    }
  }

  return (
    <section aria-labelledby="seller-update-heading" className="mt-10 border-t pt-8">
      <h3 id="seller-update-heading" className="font-display text-xl">
        Seller update
      </h3>
      <p className="mt-2 text-sm text-muted-foreground">
        Pick the dates and check what goes in, then copy the text or download a PDF and send it yourself. Nothing is sent
        from here.
      </p>
      {/* Two starting points, joined pressable buttons like the interest choice: the chosen one is pressed. */}
      <div
        role="group"
        aria-label="Which showings"
        className="mt-4 inline-flex overflow-hidden rounded-md border border-input bg-paper"
      >
        {(
          [
            ["all", "All showings"],
            ["last7", "Last 7 days"],
          ] as const
        ).map(([choice, label]) => (
          <button
            key={choice}
            type="button"
            aria-pressed={chosen === choice}
            disabled={printing}
            onClick={() => choose(choice)}
            className={`min-h-11 border-r border-input px-3 text-sm transition-colors last:border-r-0 disabled:opacity-50 sm:min-h-8 ${
              chosen === choice ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 grid max-w-md gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <Label htmlFor="seller-update-from">From</Label>
          <Input
            id="seller-update-from"
            type="date"
            className="mt-1.5"
            max={lastDay}
            disabled={printing}
            value={from}
            onChange={(e) => setPickedFrom(e.target.value)}
          />
        </div>
        <div className="min-w-0">
          <Label htmlFor="seller-update-to">To</Label>
          <Input
            id="seller-update-to"
            type="date"
            className="mt-1.5"
            max={lastDay}
            disabled={printing}
            value={to}
            onChange={(e) => setPickedTo(e.target.value)}
          />
        </div>
      </div>
      {rangeProblem ? <p className="mt-2 text-sm text-error">{rangeProblem}</p> : null}
      {earliestOutside ? (
        <p className="mt-2 text-sm">
          {outside.length === 1
            ? `1 logged showing is outside these dates (it was on ${formatOfferDate(earliestOutside)}).`
            : `${outside.length} logged showings are outside these dates (the earliest was ${formatOfferDate(earliestOutside)}).`}{" "}
          <button
            type="button"
            className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50 sm:min-h-0"
            disabled={printing}
            onClick={() => choose("all")}
          >
            Include all showings
          </button>
        </p>
      ) : null}

      {inRange.length > 0 ? (
        <fieldset className="mt-5" disabled={printing}>
          <legend className="text-sm font-medium">What goes in</legend>
          {canEdit ? null : (
            <p id="seller-update-ticks-help" className="mt-1 text-sm text-muted-foreground">
              Only people who can edit this property choose what goes in.
            </p>
          )}
          <div className="mt-1">
            {inRange.map((showing) => (
              <label key={showing._id} className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0"
                  checked={!showing.offSellerUpdate}
                  disabled={!canEdit || ticking.has(showing._id)}
                  aria-describedby={canEdit ? undefined : "seller-update-ticks-help"}
                  onChange={(e) => void include(showing, e.target.checked)}
                />
                Include {formatShowingWhen(showing)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {rangeProblem ? null : (
        <>
          <p className="mt-5 text-sm">Check the feedback for names or anything private before you send it.</p>
          <div
            role="region"
            aria-label="The seller update text"
            className="mt-2 whitespace-pre-line rounded-lg bg-linen px-4 py-3 text-sm"
          >
            {preview}
          </div>
          {hasUndrawable(preview) ? (
            <p className="mt-2 text-sm">
              Emoji and some characters cannot be printed on the PDF and are left out of it. The copied text keeps them.
            </p>
          ) : null}
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {/* The view's one primary button: for those who may edit it is "Log a showing" above. */}
        <Button type="button" variant={canEdit ? "outline" : "default"} disabled={blocked} onClick={() => void copy()}>
          <Copy className="h-4 w-4" strokeWidth={1.5} />
          Copy the text
        </Button>
        <Button type="button" variant="outline" disabled={blocked || printing} onClick={() => void download()}>
          <FileText className="h-4 w-4" strokeWidth={1.5} />
          {printing ? "Making the PDF…" : "Download PDF"}
        </Button>
      </div>
      {editorChanged ? (
        <p className="mt-2 text-sm text-muted-foreground">Save first: the update shows the saved showings.</p>
      ) : null}
      {fallback !== null ? (
        <div className="mt-4">
          <Label htmlFor="seller-update-copy">The text to copy</Label>
          <Textarea id="seller-update-copy" ref={fallbackBox} readOnly className="mt-1.5 min-h-40" value={fallback} aria-describedby="seller-update-copy-help" />
          <p id="seller-update-copy-help" className="mt-1.5 text-sm text-muted-foreground">
            Press Ctrl+C, or long-press and Copy.
          </p>
        </div>
      ) : null}
    </section>
  );
}
