"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { useLocalToday } from "@/hooks/use-local-today";
import { useRun } from "@/hooks/use-run";
import { changedWords, leavingSays, useReportUnsaved, useUnsaved, type ReportUnsaved, type Unsaved } from "@/hooks/use-unsaved";
import { dayCount, DealChecklist, MoveDatesDialog, movedWords } from "@/components/dashboard/deal-checklist";
import { DealDocuments } from "@/components/dashboard/deal-documents";
import { DealForm, NotesFull } from "@/components/dashboard/deal-form";
import { DealPeople, mailLink, telLink } from "@/components/dashboard/deal-people";
import { DealDelete, DealStatusCard } from "@/components/dashboard/deal-status";
import { DealTasks } from "@/components/dashboard/deal-tasks";
import { featureOn } from "@/lib/feature-readiness";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CLOSING_CROSSED, closingWords, dayOf, daysUntil, dealDate, dealPrice, notDone, timelineLine } from "@/lib/deal-words";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { DEAL_LIMITS, DEAL_TYPE_WORDS, dealProgress, isOpenDeal } from "../../../../../../convex/lib/deals";

type Deal = NonNullable<FunctionReturnType<typeof api.transactions.get>>;
/** How many checklist dates after the closing date are named; the rest are counted. */
const AFTER_CLOSING_NAMED = 3;
const CARD = "rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]";

export default function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const today = useLocalToday();
  const access = useEditAccess();
  const dealId = id as Id<"transactions">;
  // Asked for without today's date, which would load the page again at midnight and lose anything half typed: what is
  // late is worked out below.
  const deal = useAuthedQuery(api.transactions.get, { id: dealId }) as Deal | null | undefined;
  const documents = useAuthedQuery(api.documents.listByTransaction, { transactionId: dealId }) as
    | FunctionReturnType<typeof api.documents.listByTransaction>
    | undefined;
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Open when set; `by` is how far the closing date has just moved, when that is why.
  const [moving, setMoving] = useState<{ by?: number } | null>(null);
  // Said once the open dates have moved, with a way to move them back; `back` once they have been.
  // `lines`: the checklist as the move left it, before or after it arrived here (see linesOf); any other, and it goes.
  const [moved, setMoved] = useState<{ by: number; count: number; lines: string[]; back?: true } | null>(null);
  const shift = useMutation(api.transactions.shiftDeadlines);
  const { busy: movingBack, run } = useRun();
  const [unsaved, report] = useUnsaved();
  const update = useMutation(api.transactions.update);
  // Deleted from this page, its words go with it, as was asked.
  const lost = deal === null && deleting ? [] : Object.entries(unsaved);
  const leaveWarning = useLeaveWarning(
    lost.length > 0,
    leavingSays(
      // With no deal, or no right to change it, nothing on its way will be saved: it is lost, as the boxes say.
      lost.map(([, one]) => (deal === null || access === false ? { ...one, sending: false } : one)),
      "What you typed on this deal and did not save is lost if you leave now.",
      "What you changed on this deal is still being saved. If you leave now, you may not see whether it worked.",
    ),
  );
  // Opened from a date elsewhere (#deal-item-…, #deal-closing): once the deal is here, that line is scrolled to and has the keys.
  const reached = useRef(false);
  const loaded = deal !== undefined && deal !== null && access !== undefined;
  useEffect(() => {
    if (!loaded || reached.current) return;
    reached.current = true;
    const to = window.location.hash.slice(1);
    const line = to.startsWith("deal-") ? document.getElementById(to) : null;
    if (!line) return;
    line.scrollIntoView({ block: "center" });
    line.focus({ preventScroll: true });
  }, [loaded]);
  const closeDetails = () => {
    setEditing(false);
    report("details", "Details", "");
  };

  if (deal === undefined || access === undefined) {
    return (
      <p role="status" className="max-w-6xl text-sm text-muted-foreground">
        Loading the deal…
      </p>
    );
  }
  if (deal === null) {
    return (
      <div className="max-w-3xl py-20 text-center">
        <p role="status" className="text-muted-foreground">
          {deleting ? "Deal deleted." : "This deal is not here. It may have been deleted."}
        </p>
        {lost.length > 0 ? (
          <div className="mt-6 text-left">
            <TypedWords why="there is no deal to save it on any more" lost={lost} />
          </div>
        ) : null}
        {leaveWarning}
        <Link href="/dashboard/transactions" className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Back to deals
        </Link>
      </div>
    );
  }

  const open = isOpenDeal(deal.status);
  const closing = closingWords(deal, today);
  // The closing line shows the deal's closing date: one date, which either place changes. A date of its own, which only
  // a deal made before could have, is said on that line (`ownDate`) and used nowhere else. With no closing date, that
  // date is the only one there is: the line shows and changes it as its own, and offers it as the closing date.
  const items = deal.checklist.map(({ dueDate, ...item }) => {
    if (!item.closing) return { ...item, dueDate };
    if (deal.closingDate === undefined && dueDate !== undefined) return { ...item, closing: false, dueDate, ownDate: dueDate };
    return { ...item, dueDate: deal.closingDate, ownDate: dueDate !== undefined && dueDate !== deal.closingDate ? dueDate : undefined };
  });
  const others = items.filter((item) => !item.closing);
  const progress = dealProgress(deal.status, items, today);
  // The note about moved dates is about the dates as moved: a date changed, a line ticked, added or removed since, or a
  // deal no longer open, and it goes, with its Undo, which would move something else than was moved.
  if (moved && (!open || !moved.lines.includes(linesOf(items, 0)))) setMoved(null);
  // The question to move them goes, for good, with the right to change this deal, or once it is no longer open.
  if (moving && (!open || !access)) setMoving(null);
  const before = deal.closingDate;
  /** Offers to move the other open dates when the closing date moved. */
  const offerMove = (from: number | undefined, to: number | undefined) => {
    const by = from === undefined || to === undefined ? 0 : daysUntil(dayOf(from), to);
    if (by !== 0 && others.some((item) => !item.completed && item.dueDate !== undefined)) setMoving({ by });
  };
  /** The closing date changed on its checklist line: as from the details, over `from`, what the line showed when typing began. */
  async function saveClosing(to: number | undefined, from: number | undefined) {
    const answer = await update({
      id: dealId,
      ...(to === undefined ? { clearFields: ["closingDate" as const] } : { closingDate: to }),
      expected: { closingDate: from ?? null },
    });
    if (!answer.ok) throw new ConvexError(CLOSING_CROSSED);
    offerMove(from, to);
  }
  // Said, never refused: a checklist date after the closing may be right.
  const afterClosing =
    open && before !== undefined
      ? others.flatMap(({ title, completed, dueDate }) => (!completed && dueDate !== undefined && dueDate > before ? [{ title, dueDate }] : []))
      : [];

  return (
    <div className="w-full max-w-6xl space-y-8">
      <Link
        href="/dashboard/transactions"
        className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to deals
      </Link>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="min-w-0 space-y-8 lg:col-span-8">
          {/* Out of sight, not closed, for someone who may no longer edit: what is typed is there again if they may. */}
          {editing ? (
            <section aria-labelledby="deal-edit" hidden={!access} className={`${CARD} space-y-5`}>
              <h1 id="deal-edit" className="text-2xl">
                Change the details
              </h1>
              <DealForm
                deal={deal}
                onUnsaved={report}
                onCancel={closeDetails}
                onSaved={(_id, after, changed = true) => {
                  closeDetails();
                  toast.success(changed ? "Saved." : "Nothing was changed.");
                  offerMove(before, after);
                }}
              />
            </section>
          ) : null}
          {editing && access ? null : (
            <header className="space-y-3">
              <h1 className="break-words text-display-lg">{deal.propertyAddress}</h1>
              <span aria-hidden="true" className="gold-rule rule-draw" />
              <p className="text-sm text-muted-foreground">{DEAL_TYPE_WORDS[deal.type]}</p>
              <p className="font-display text-3xl tabular-nums text-primary">
                {deal.price === undefined ? <span className="text-xl text-muted-foreground">No price yet</span> : dealPrice(deal.price)}
              </p>
              <p id="deal-closing" tabIndex={-1} className={`rounded-sm text-sm outline-none focus:ring-3 focus:ring-ring/50 ${closing.passed ? "font-medium text-error" : ""}`}>
                {closing.text}
                {closing.passed && access ? ". Change it, or close or cancel the deal." : ""}
              </p>
              {afterClosing.length > 0 ? (
                <p className="text-sm text-warning">
                  {afterClosing.length === 1 ? "1 checklist date is" : `${afterClosing.length} checklist dates are`} after the closing date:{" "}
                  {afterClosing
                    .slice(0, AFTER_CLOSING_NAMED)
                    .map((item) => `“${item.title}” (${dealDate(item.dueDate)})`)
                    .join(", ")}
                  {afterClosing.length > AFTER_CLOSING_NAMED ? `, and ${afterClosing.length - AFTER_CLOSING_NAMED} more` : ""}.
                </p>
              ) : null}
              {access ? (
                <Button type="button" variant="outline" onClick={() => setEditing(true)}>
                  Change the details
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">You can look at this deal. Only people who can edit can change it.</p>
              )}
            </header>
          )}

          {!access && lost.length > 0 ? <TypedWords why="you cannot change this deal any more" lost={lost} /> : null}

          <Progress done={progress.done} total={progress.total} late={progress.late} />

          {moved ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm">
              <p className="min-w-0">
                {moved.back
                  ? `Moved ${moved.count} open date${moved.count === 1 ? "" : "s"} back ${dayCount(moved.by)}.`
                  : `Moved ${moved.count} open date${moved.count === 1 ? "" : "s"} ${movedWords(moved.by)}. Check each one.`}
              </p>
              <div className="flex flex-wrap gap-2">
                {!moved.back && access ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={movingBack}
                    onClick={() =>
                      void run(() => shift({ transactionId: deal._id, shiftDays: -moved.by }), notDone("The dates were not moved back.")).then((done) =>
                        done ? setMoved({ ...moved, back: true }) : undefined,
                      )
                    }
                  >
                    Undo: move {moved.count === 1 ? "it" : "them"} {movedWords(-moved.by)}
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" size="sm" disabled={movingBack} onClick={() => setMoved(null)}>
                  Close
                </Button>
              </div>
            </div>
          ) : null}

          <Tabs defaultValue="checklist">
            <div>
              {/* On a phone the four tabs sit two by two rather than off the edge of the screen. */}
              <TabsList className="grid w-full grid-cols-2 flex-wrap group-data-horizontal/tabs:h-auto sm:flex sm:w-fit sm:justify-start">
                <TabsTrigger value="checklist">Checklist ({progress.total})</TabsTrigger>
                <TabsTrigger value="documents">Documents{documents ? ` (${documents.length})` : ""}</TabsTrigger>
                <TabsTrigger value="notes">Notes</TabsTrigger>
                <TabsTrigger value="timeline">Timeline</TabsTrigger>
              </TabsList>
            </div>
            {/* Kept in the page while another is open, so something half typed is still there on the way back. */}
            <TabsContent value="checklist" keepMounted className="pt-5">
              <DealChecklist
                dealId={deal._id}
                items={items}
                onClosingDate={saveClosing}
                open={open}
                today={today}
                closingDate={open ? before : undefined}
                canEdit={access}
                onMoveDates={() => setMoving({})}
                onUnsaved={report}
              />
            </TabsContent>
            <TabsContent value="documents" keepMounted className="pt-5">
              <DealDocuments dealId={deal._id} address={deal.propertyAddress} documents={documents} canEdit={access} onUnsaved={report} />
            </TabsContent>
            <TabsContent value="notes" keepMounted className="pt-5">
              <DealNotes dealId={deal._id} notes={deal.notes ?? ""} canEdit={access} onUnsaved={report} />
            </TabsContent>
            <TabsContent value="timeline" className="pt-5">
              <Timeline events={deal.timeline} more={deal.timelineMore} />
            </TabsContent>
          </Tabs>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-4">
          <DealStatusCard deal={deal} notTicked={progress.total - progress.done} canEdit={access} />
          <section aria-labelledby="deal-person" className={`${CARD} space-y-1`}>
            <h2 id="deal-person" className="text-xs font-medium text-muted-foreground">
              Client
            </h2>
            {deal.contactGone ? (
              <>
                <p className="break-words font-medium">{deal.contactName}</p>
                <p className="text-sm text-muted-foreground">No longer in your contacts.</p>
              </>
            ) : (
              <>
                <Link href={`/dashboard/contacts/${deal.contactId}`} className="break-words font-medium text-primary hover:underline">
                  {deal.contactName}
                </Link>
                {deal.contactEmail ? (
                  <p>
                    <a href={mailLink(deal.contactEmail)} className="break-words text-sm text-primary underline-offset-4 hover:underline">
                      {deal.contactEmail}
                    </a>
                  </p>
                ) : null}
                {deal.contactPhone ? (
                  <p>
                    <a href={telLink(deal.contactPhone)} className="text-sm text-primary underline-offset-4 hover:underline">
                      {deal.contactPhone}
                    </a>
                  </p>
                ) : null}
              </>
            )}
          </section>
          <DealPeople dealId={deal._id} canEdit={access} onUnsaved={report} />
          {featureOn("taskLinkTransaction") ? <DealTasks dealId={deal._id} today={today} canAdd={access && open} /> : null}
          {access ? (
            <DealDelete
              deal={deal}
              documentCount={documents?.length}
              fileCount={documents?.filter((doc) => doc.uploaded).length ?? 0}
              onDeleting={setDeleting}
              onDeleted={() => {
                toast.success("Deal deleted.");
                router.push("/dashboard/transactions");
              }}
            />
          ) : null}
        </div>
      </div>

      {moving ? <MoveDatesDialog
          dealId={deal._id}
          items={others}
          movedBy={moving.by}
          onClose={() => setMoving(null)}
          // As shown when it moved, which may be before or after the move arrived here; and moved back by its Undo.
          onMoved={(by, count) => setMoved({ by, count, lines: [linesOf(items, 0), linesOf(items, by), linesOf(items, -by)] })}
        /> : null}
      {leaveWarning}
    </div>
  );
}

/**
 * The checklist in one string, each line by id, tick and date, with the open dates (not the closing line's) moved by
 * `by` days: what moving the open dates does to it.
 */
function linesOf(items: { id: string; completed: boolean; closing?: boolean; dueDate?: number }[], by: number): string {
  return items
    .map(({ id, completed, closing, dueDate }) => {
      const due = dueDate !== undefined && !completed && !closing ? dueDate + by * 24 * 60 * 60 * 1000 : dueDate;
      return `${id}:${completed ? 1 : 0}:${due ?? ""}`;
    })
    .sort()
    .join("|");
}

/** What was typed and can no longer be saved, to be copied. */
function TypedWords({ why, lost }: { why: string; lost: [part: string, typed: Unsaved[string]][] }) {
  return (
    <div className={`${CARD} space-y-4`}>
      <p role="alert" className="text-sm">
        What you typed is not saved, and {why}. Copy what you need before you leave this page.
      </p>
      {lost.map(([part, { label, words }]) => (
        <div key={part}>
          <Label htmlFor={`deal-lost-${part}`}>{label}</Label>
          <Textarea id={`deal-lost-${part}`} className="mt-1.5" rows={Math.min(12, words.split("\n").length + 1)} readOnly value={words} />
        </div>
      ))}
    </div>
  );
}

function Progress({ done, total, late }: { done: number; total: number; late: number }) {
  if (total === 0) return null;
  return (
    <div>
      <p className="text-sm">
        {done} of {total} checklist items done
        {late > 0 ? <span className="font-medium text-error"> · {late} late</span> : null}
      </p>
      <div aria-hidden="true" className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </div>
    </div>
  );
}

function DealNotes({
  dealId,
  notes,
  canEdit,
  onUnsaved,
}: {
  dealId: Id<"transactions">;
  notes: string;
  canEdit: boolean;
  onUnsaved: ReportUnsaved;
}) {
  const update = useMutation(api.transactions.update);
  const { busy, run } = useRun();
  // Whether the box is open, and what is typed in it: none yet, it shows the notes as they are now.
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<string | undefined>(undefined);
  const typed = edit ?? notes;
  // The notes as they were when the typing started: different now, someone changed them somewhere else meanwhile.
  const [from, setFrom] = useState("");
  const clash = open && edit !== undefined && from !== notes && changedWords(edit, notes) !== "";
  const close = () => {
    setOpen(false);
    setEdit(undefined);
  };

  /** `was`: what they are saved over, as the person last saw it. */
  function save(words: string, was: string) {
    if (!changedWords(words, notes)) return close();
    let answer: FunctionReturnType<typeof api.transactions.update> | undefined;
    void run(async () => void (answer = await update({ id: dealId, notes: words, expected: { notes: was } })), notDone("The notes were not saved.")).then(
      (sent) => {
        if (!sent) return;
        if (answer?.ok) return close();
        // Shown beside theirs, from what they are now: a change after this one is found again.
        setFrom(was);
        toast.error("The notes were not saved: they were changed somewhere else while you were typing.");
      },
    );
  }
  useReportUnsaved(onUnsaved, "notes", "Notes", open && edit !== undefined ? changedWords(edit, notes) : "", busy);

  if (!open || !canEdit) {
    return (
      <div className="space-y-4">
        <p className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${notes ? "" : "text-muted-foreground"}`}>
          {notes || "No notes yet."}
        </p>
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(true)}
          >
            {notes ? "Change the notes" : "Write a note"}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        save(typed, from);
      }}
    >
      <Label htmlFor="deal-page-notes">Notes</Label>
      {/* Not to be typed in while it saves: the box closes then, and would take the words with it. */}
      <Textarea
        id="deal-page-notes"
        rows={8}
        maxLength={DEAL_LIMITS.notes}
        readOnly={busy}
        value={typed}
        onChange={(event) => {
          // Typing starts here, or again from what is there now: that is what it is changed from.
          if (edit === undefined || !changedWords(edit, notes)) setFrom(notes);
          setEdit(event.target.value);
        }}
      />
      <NotesFull length={typed.length} />
      <p className="text-xs text-muted-foreground">Only people in your workspace can read these.</p>
      {clash ? (
        <div role="status" className="space-y-2">
          <p className="text-sm text-warning">
            These notes were changed somewhere else while you were typing. This is what they are now:
            {/* Read out as well, so a further change is heard and not only shown. */}
            <span className="sr-only"> {notes || "nothing"}</span>
          </p>
          <Label htmlFor="deal-page-notes-now" className="sr-only">
            The notes as they are now
          </Label>
          <Textarea id="deal-page-notes-now" rows={6} readOnly value={notes} />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {clash ? (
          <>
            {/* What they were shown is what they save over: a change made after that is found again. */}
            <Button type="button" disabled={busy} onClick={() => save(typed, notes)}>
              {busy ? "Saving…" : "Save mine anyway"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Use theirs
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save notes"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Cancel
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

function Timeline({ events, more }: { events: Deal["timeline"]; more: boolean }) {
  return (
    <div className="space-y-3">
      <ol aria-label="Timeline, newest first" className="space-y-3">
        {[...events].reverse().map((event, index) => (
          <li key={`${event.timestamp}-${index}`} className="flex flex-col gap-x-4 border-b border-border pb-3 sm:flex-row sm:justify-between">
            <span className="min-w-0 break-words text-sm">{timelineLine(event)}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {new Date(event.timestamp).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          </li>
        ))}
      </ol>
      {more ? <p className="text-sm text-muted-foreground">Only the newest {events.length} lines are shown.</p> : null}
    </div>
  );
}
