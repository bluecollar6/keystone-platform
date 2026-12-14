"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { LOG_LIMITS } from "../../../convex/lib/lastContacted";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { featureOn } from "@/lib/feature-readiness";
import { safeHtml } from "@/lib/safe-html";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type Filter = "all" | "email" | "sms" | "call" | "note";
type Row = {
  _id: Id<"communications">;
  kind: "email" | "sms" | "call" | "note" | "inquiry" | "newsletter";
  inbound: boolean;
  to: string | null;
  subject: string | null;
  preview: string;
  opens: boolean;
  status: string | null;
  at: number;
};
type Found = { rows: Row[]; more: boolean; searched: { count: number; older: boolean } | null };

/** Each press of "Show older" adds this many; the server never gives more than MOST. */
const STEP = 20;
const MOST = 100;
const SEARCH_WAIT_MS = 300;
/** How long the "Call logged" message, with its Undo, stays. */
const UNDO_SHOWN_MS = 10_000;

const FILTERS: Record<Filter, { name: string; none?: string }> = {
  // Its "nothing yet" names only what can be sent from here now: nothingYet.
  all: { name: "Everything" },
  email: { name: "Emails", none: "No emails yet." },
  sms: { name: "Texts", none: "No texts yet." },
  call: { name: "Calls", none: "No calls yet." },
  note: { name: "Notes", none: "No notes yet." },
};

/** "Nothing here yet", naming only what can show here: emails once Compose email is on, texts once texting is. */
function nothingYet(): string {
  const sent = [featureOn("contactCompose") ? "emails" : null, featureOn("contactTexting") ? "texts" : null].filter(Boolean).join(" and ");
  return sent ? `Nothing here yet. Calls you log, notes, and the ${sent} sent from here show here.` : "Nothing here yet. Calls you log and notes show here.";
}

/** What became of an email or text, in words. */
const STATUSES: Record<string, { words: string; look: string }> = {
  queued: { words: "Waiting to send", look: "bg-muted text-muted-foreground" },
  sent: { words: "Sent", look: "bg-info-container text-info" },
  delivered: { words: "Delivered", look: "bg-success-container text-success" },
  opened: { words: "Opened", look: "bg-success-container text-success" },
  clicked: { words: "Clicked a link", look: "bg-success-container text-success" },
  bounced: { words: "Bounced", look: "bg-error-container text-error" },
  complained: { words: "Marked as spam", look: "bg-warning-container text-warning" },
  failed: { words: "Did not go through", look: "bg-error-container text-error" },
  unconfirmed: { words: "Could not be confirmed", look: "bg-warning-container text-warning" },
};

/** Who it was from and to. A call or a text may have been a teammate's, so nothing says "you". */
function titleOf(row: Row): string {
  switch (row.kind) {
    case "newsletter":
      return row.subject ? `Newsletter: ${row.subject}` : "Newsletter";
    case "email":
      return row.inbound ? "Email from them" : `Email to ${row.to ?? "them"}`;
    case "sms":
      return row.inbound ? "Text from them" : "Text to them";
    case "call":
      return row.inbound ? "Call from them" : "Call to them";
    case "note":
      return "Note";
    case "inquiry":
      return "Website inquiry";
  }
}

/** "Dec 9, 2026, 3:12 PM", on the viewer's own clock. */
const when = (time: number) => new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** A time as a date-and-time box holds it, on the viewer's own clock. */
function boxTime(time: number): string {
  const at = new Date(time);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** One message in full, read only when its row is opened. */
function FullMessage({ id }: { id: Id<"communications"> }) {
  const full = useAuthedQuery(api.communicationLog.message, { id }) as { text: string; html: boolean } | null | undefined;
  if (full === undefined) {
    return (
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  if (full === null) return <p className="mt-2 text-sm text-muted-foreground">This is no longer here.</p>;
  return (
    <div className="mt-2 overflow-x-auto break-words rounded-lg bg-muted/60 p-4 text-sm leading-6">
      {full.html ? <div dangerouslySetInnerHTML={{ __html: safeHtml(full.text) }} /> : <p className="whitespace-pre-wrap">{full.text}</p>}
    </div>
  );
}

function LogCall({ contactId, onClose }: { contactId: Id<"contacts">; onClose: () => void }) {
  const logCall = useMutation(api.communicationLog.logCall);
  const undoCall = useMutation(api.communicationLog.undoCall);
  const [direction, setDirection] = useState<"outbound" | "inbound">("outbound");
  const [at, setAt] = useState(() => boxTime(Date.now()));
  const [about, setAbout] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  async function undo(id: Id<"communications">) {
    try {
      if (await undoCall({ id })) toast.success("The call was taken back.");
      else toast.error("This call can no longer be taken back.");
    } catch {
      toast.error("The call could not be taken back.", { action: { label: "Try again", onClick: () => void undo(id) } });
    }
  }

  async function save() {
    if (saving) return;
    const callDate = at ? new Date(at).getTime() : Number.NaN;
    if (!(callDate >= LOG_LIMITS.earliestCall)) return setProblem("Choose the day and time of the call.");
    if (callDate > Date.now()) return setProblem("That time has not come yet. Choose when the call was.");
    setProblem("");
    setSaving(true);
    try {
      const id = await logCall({ contactId, direction, callDate, ...(about.trim() ? { body: about.trim() } : {}) });
      toast.success("Call logged", { duration: UNDO_SHOWN_MS, action: { label: "Undo", onClick: () => void undo(id) } });
      onClose();
    } catch {
      setProblem("The call could not be saved. What you wrote is still here: try again.");
      setSaving(false);
    }
  }

  return (
    <form
      id="log-call"
      aria-label="Log a call"
      noValidate
      className="max-w-xl space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium" htmlFor="call-who">
          Who called
          <div className="mt-1.5">
            <NativeSelect id="call-who" autoFocus value={direction} onChange={(event) => setDirection(event.target.value as typeof direction)}>
              <option value="outbound">I called them</option>
              <option value="inbound">They called me</option>
            </NativeSelect>
          </div>
        </label>
        <label className="block text-sm font-medium">
          When
          <Input type="datetime-local" className="mt-1.5" value={at} max={boxTime(Date.now())} onChange={(event) => setAt(event.target.value)} />
        </label>
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="call-about">
          What you talked about (optional)
        </label>
        <Textarea
          id="call-about"
          aria-describedby="call-about-help"
          className="mt-1.5"
          rows={3}
          maxLength={LOG_LIMITS.words}
          value={about}
          onChange={(event) => setAbout(event.target.value)}
        />
        <p id="call-about-help" aria-live="polite" className="mt-1.5 text-sm text-muted-foreground">
          {about.length >= LOG_LIMITS.words
            ? `That is the most this holds (${LOG_LIMITS.words.toLocaleString("en-US")} characters).`
            : "For example: wants to see homes in January, call back Friday."}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        This sets Last contacted to when the call was, unless something more recent already did. A note never changes it.
      </p>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11 sm:min-h-9" aria-disabled={saving || undefined}>
          {saving ? "Saving…" : "Save call"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11 sm:min-h-9" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * The contact page's Timeline: calls, notes, emails and texts, newest first. A row shows a line of the message and
 * opens to all of it. Notes are written from the page's own "Add note", so there is one place for that. `onNotes`:
 * opened by "See all notes", so it starts on the notes and takes the reader there.
 */
export function CommunicationTimeline({ contactId, onNotes = false }: { contactId: Id<"contacts">; onNotes?: boolean }) {
  const mayEdit = useEditAccess() === true;
  const [filter, setFilter] = useState<Filter>(onNotes ? "note" : "all");
  const [typed, setTyped] = useState("");
  const [term, setTerm] = useState("");
  const [limit, setLimit] = useState(STEP);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [logging, setLogging] = useState(false);

  // Searching waits for a pause in the typing.
  useEffect(() => {
    const next = typed.trim();
    if (next === term) return;
    const timer = setTimeout(() => {
      setTerm(next);
      setLimit(STEP);
    }, SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [typed, term]);

  const found = useAuthedQuery(api.communicationLog.timeline, {
    contactId,
    limit,
    ...(filter !== "all" ? { channel: filter } : {}),
    ...(term ? { search: term } : {}),
  }) as Found | undefined;
  // While older ones load, the ones already here stay on the screen; another filter or search starts afresh.
  const key = `${filter} ${term}`;
  const [last, setLast] = useState<{ key: string; found: Found } | undefined>(undefined);
  if (found && found !== last?.found) setLast({ key, found });
  const shown = found ?? (last?.key === key ? last.found : undefined);
  const loading = found === undefined;
  // Fewer than asked for, yet there are older ones: very large emails fill one read, so another press adds nothing.
  const readFull = !loading && found.more && found.rows.length < limit;

  const list = useRef<HTMLOListElement>(null);
  const older = useRef<HTMLButtonElement>(null);
  const logButton = useRef<HTMLButtonElement>(null);
  // Where the reader goes when the button they pressed is gone: the first of the rows it brought.
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    if (!found || firstNew.current === null) return;
    const at = firstNew.current;
    firstNew.current = null;
    // Still on the button, or already somewhere else: leave them there.
    if (older.current || (document.activeElement && document.activeElement !== document.body)) return;
    (list.current?.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [found]);

  useEffect(() => {
    if (!onNotes) return;
    const show = document.getElementById("timeline-show");
    show?.focus({ preventScroll: true });
    show?.scrollIntoView?.({ block: "center", behavior: "instant" });
  }, [onNotes]);

  function closeLog() {
    const at = document.activeElement;
    // Only from the form itself: someone who has moved on is left where they are.
    if (!at || at === document.body || at.closest("#log-call")) logButton.current?.focus({ preventScroll: true });
    setLogging(false);
  }

  return (
    <div className="space-y-6">
      {mayEdit && (
        <div className="space-y-4">
          <Button
            ref={logButton}
            type="button"
            variant="outline"
            className="min-h-11 sm:min-h-9"
            aria-expanded={logging}
            onClick={() => setLogging((now) => !now)}
          >
            Log a call
          </Button>
          {logging && <LogCall contactId={contactId} onClose={closeLog} />}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <label className="block text-sm font-medium" htmlFor="timeline-show">
          Show
          <div className="mt-1.5">
            <NativeSelect
              id="timeline-show"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value as Filter);
                setLimit(STEP);
              }}
            >
              {/* No Texts while no text can be sent or come in. */}
              {Object.entries(FILTERS)
                .filter(([value]) => value !== "sms" || featureOn("contactTexting"))
                .map(([value, { name }]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
            </NativeSelect>
          </div>
        </label>
        <div>
          <label className="block text-sm font-medium" htmlFor="timeline-search">
            Search
          </label>
          <Input
            id="timeline-search"
            type="search"
            aria-describedby="timeline-search-help"
            className="mt-1.5"
            maxLength={100}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <p id="timeline-search-help" className="mt-1.5 text-sm text-muted-foreground">
            Finds words in messages and notes. For example: closing date.
          </p>
        </div>
      </div>

      {!shown ? (
        <p role="status" className="text-sm text-muted-foreground">
          {term ? "Searching…" : "Loading timeline…"}
        </p>
      ) : (
        <div>
          {shown.rows.length === 0 ? (
            <p role="status" className="max-w-xl text-sm leading-6 text-muted-foreground">
              {term ? `Nothing here matches “${term}”.` : filter === "all" ? nothingYet() : FILTERS[filter].none}
            </p>
          ) : (
            <ol ref={list} aria-label="Timeline, newest first" className="divide-y divide-border">
              {shown.rows.map((row) => {
                const title = titleOf(row);
                const isOpen = open.has(row._id);
                const status = row.status ? STATUSES[row.status] : undefined;
                return (
                  <li key={row._id} tabIndex={-1} className="py-4 text-sm first:pt-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p className="min-w-0 break-words font-medium">{title}</p>
                      {status && <Badge className={`rounded-md ${status.look}`}>{status.words}</Badge>}
                    </div>
                    <p className="mt-0.5 tabular-nums text-muted-foreground">{when(row.at)}</p>
                    {row.subject && row.kind !== "newsletter" && <p className="mt-1.5 break-words">{row.subject}</p>}
                    {row.preview && !isOpen && <p className="mt-1.5 break-words leading-6 text-muted-foreground">{row.preview}</p>}
                    {isOpen && <FullMessage id={row._id} />}
                    {row.opens && (
                      <Button
                        type="button"
                        variant="link"
                        className="mt-1 h-auto min-h-11 px-0 sm:min-h-8"
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Show less" : "Show all"}: ${title}, ${when(row.at)}`}
                        onClick={() =>
                          setOpen((now) => {
                            const next = new Set(now);
                            if (!next.delete(row._id)) next.add(row._id);
                            return next;
                          })
                        }
                      >
                        {isOpen ? "Show less" : "Show all"}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {shown.more && !readFull && (limit < MOST || loading) ? (
            <Button
              ref={older}
              type="button"
              variant="outline"
              className="mt-4 min-h-11 sm:min-h-9"
              aria-disabled={loading || undefined}
              onClick={() => {
                if (loading) return;
                firstNew.current = shown.rows.length;
                setLimit((current) => Math.min(MOST, current + STEP));
              }}
            >
              {loading ? "Loading…" : "Show older"}
            </Button>
          ) : null}
          {shown.more && !loading && (limit >= MOST || readFull) ? (
            <p className="mt-4 text-sm text-muted-foreground">
              {term ? `These are the newest ${shown.rows.length} that match.` : `These are the newest ${shown.rows.length}.`}
            </p>
          ) : null}
          {shown.searched?.older ? (
            <p className="mt-4 text-sm text-muted-foreground">
              {`Only the newest ${shown.searched.count}${filter === "all" ? "" : ` ${FILTERS[filter].name.toLowerCase()}`} were searched. There are older ones.`}
            </p>
          ) : null}
        </div>
      )}
      <p className="text-sm text-muted-foreground">Replies to emails are not shown here.</p>
    </div>
  );
}
