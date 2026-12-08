"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PLATFORM_NAME } from "@/lib/constants";
import { serverMessage } from "@/lib/server-message";

/** "Ask them to confirm" can be sent once in this many days (the server checks it too). */
const ASK_EVERY_DAYS = 30;

type EmailRecord = {
  _id: string;
  action: "stopped" | "restarted";
  source: "agent" | "carried" | "spam_complaint" | "link";
  byName: string | null;
  note: string | null;
  createdAt: number;
};

export type EmailChoice = {
  unsubscribed: boolean;
  since: number | null;
  carried: boolean;
  /** A spam complaint holds the stop (it wins over every other): marketing emails stay off, so there is no switch back. */
  spam?: boolean;
  /** When that complaint was made. */
  spamAt?: number | null;
  /** The person's own unsubscribe link holds the stop: only they can switch emails back on. */
  link?: boolean;
  /** When the link was used (the press, not a later carry). */
  linkAt?: number | null;
  /** Another contact with this email address pressed it, not this one. */
  linkByOther?: boolean;
  /** The agent's (or another) stop stands as well: their confirmation lifts both. */
  alsoStopped?: boolean;
  /** Whether "Ask them to confirm" can be sent for this stop, and when it last was. */
  askToConfirm?: { available: boolean; lastAskedAt: number | null };
  /** When the current stop was carried over: the request it came from, on another contact with the same address. */
  original?: { createdAt: number; byName: string | null; note: string | null; spam: boolean; link?: boolean } | null;
  /** The current stop was copied from another contact's request at the same address. */
  copied?: boolean;
  /** Who that request (copied or carried over) came from, when they are a contact in this workspace. */
  stoppedBy?: string | null;
  /** The note kept with the current stop when it is this contact's own, and who wrote it. */
  note?: string | null;
  noteBy?: string | null;
  records: EmailRecord[];
  /**
   * Other contacts with the same main email: how many, how many (and who, first names) still get emails and would
   * stop too, and the full names of the first few of them all (they share the inbox).
   */
  sameAddress?: { count: number; toStop: number; names: string[]; sharing?: string[] };
};

const NOTE_MAX = 300;
const REASON_MIN = 5;
/** The server's own refusals, shown as they are; anything else gets the general line. */
const KNOWN_ERRORS = [
  "Contact not found",
  "Emails are already on for this contact",
  "Say why you are switching emails back on",
  "This person marked your email as spam, so marketing emails to them stay off.",
  "This person unsubscribed with the link in an email, so only they can switch emails back on. Use Ask them to confirm.",
];

const day = (value: number) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const when = (value: number) =>
  new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** "Alex", "Alex and Sam", "Alex, Sam and Lee", or "Alex, Sam, Lee and 2 more". */
function listNames(names: string[], total: number): string {
  const more = total - names.length;
  const shown = more > 0 ? [...names, `${more} more`] : names;
  return shown.length <= 1 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return KNOWN_ERRORS.find((known) => message.includes(known)) ?? "The change could not be saved. Please try again.";
}

/**
 * Marketing emails, on a contact's page: whether they asked not to get them,
 * since when, and the record of every change. An agent records a stop here
 * (nothing is sent to the contact); switching back on needs a written reason,
 * kept with their name and the date. Read-only members see it all, with no buttons.
 */
export function ContactEmailChoice({
  contactId,
  name,
  spouseName,
  hasMainEmail,
  hasHouseholdEmail = false,
  canEdit,
}: {
  contactId: Id<"contacts">;
  name: string;
  spouseName?: string;
  /** Newsletters and follow-up emails go to the main email only. */
  hasMainEmail: boolean;
  hasHouseholdEmail?: boolean;
  canEdit: boolean;
}) {
  const choice = useAuthedQuery(api.emailOptOut.forContact, { contactId }) as EmailChoice | null | undefined;
  const stop = useMutation(api.emailOptOut.stop);
  const restart = useMutation(api.emailOptOut.restart);
  const askToConfirm = useMutation(api.emailOptOut.askToConfirm);
  const [asking, setAsking] = useState(false);
  // When the card opened: enough to tell whether "Ask them to confirm" was sent in the last 30 days.
  const [openedAt] = useState(() => Date.now());
  const [mode, setMode] = useState<"idle" | "stopping" | "restarting">("idle");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [showRecord, setShowRecord] = useState(false);
  const fieldId = useId();
  const questionId = useId();
  const explainId = useId();
  const exampleId = useId();
  const hintId = useId();
  const othersId = useId();
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // The cursor goes into the box when a confirmation opens. On Cancel, or once the change is saved, it goes to
  // the button now showing ("Stop marketing emails" or "Switch emails back on…"), never the page body.
  const focusField = useRef(false);
  const focusOpener = useRef(false);
  useEffect(() => {
    if (focusField.current && field.current) {
      focusField.current = false;
      field.current.focus();
    } else if (focusOpener.current && opener.current) {
      focusOpener.current = false;
      opener.current.focus();
    }
  });

  if (!choice) return null;

  const toStop = choice.sameAddress?.toStop ?? 0;
  const sharing = choice.sameAddress?.count ?? 0;
  const stopOthers =
    toStop > 0
      ? `${toStop} other ${toStop === 1 ? "contact uses" : "contacts use"} this email address and will stop too: ${listNames(choice.sameAddress?.names ?? [], toStop)}.`
      : null;
  const sharingNames = choice.sameAddress?.sharing ?? [];
  const restartOthers =
    sharing > 0
      ? `This is for ${name} only: the ${sharing === 1 ? "other contact" : `${sharing} other contacts`} with this email address ${sharing === 1 ? "is" : "are"} not changed. ` +
        `They share this email address, so ${sharingNames.length > 0 ? listNames(sharingNames, sharing) : sharing === 1 ? "the other person" : "the other people"} will see these emails too.`
      : null;

  const open = (next: "stopping" | "restarting") => {
    setText("");
    focusField.current = true;
    setMode(next);
  };
  const cancel = () => {
    focusOpener.current = true;
    setMode("idle");
  };

  const confirmStop = async () => {
    setSaving(true);
    try {
      await stop({ contactId, ...(text.trim() ? { note: text } : {}) });
      toast.success(`Marketing emails stopped for ${name}.`);
      focusOpener.current = true;
      setMode("idle");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const confirmRestart = async () => {
    setSaving(true);
    try {
      await restart({ contactId, reason: text });
      toast.success(`Marketing emails switched back on for ${name}.`);
      focusOpener.current = true;
      setMode("idle");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const handleAsk = async () => {
    setAsking(true);
    try {
      await askToConfirm({ contactId });
      toast.success(`We emailed ${name} a link to confirm. Nothing changes unless they press its button.`);
    } catch (error) {
      toast.error(serverMessage(error, "The email could not be sent. Please try again."));
    } finally {
      setAsking(false);
    }
  };
  const lastAsked = choice.askToConfirm?.lastAskedAt ?? null;
  const askAgainOn = lastAsked ? lastAsked + ASK_EVERY_DAYS * 24 * 60 * 60 * 1000 : null;
  const askedRecently = askAgainOn !== null && askAgainOn > openedAt;

  return (
    <div className="rounded-lg border bg-card px-3.5 py-3 text-sm" data-testid="email-choice">
      {choice.unsubscribed ? (
        <>
          <p className="font-medium">
            {choice.spam && (choice.spamAt ?? choice.since)
              ? `Marked one of your emails as spam on ${day((choice.spamAt ?? choice.since) as number)}. Marketing emails are stopped.`
              : choice.link && (choice.linkAt ?? choice.since)
              ? choice.linkByOther
                ? `Another contact with this email address unsubscribed with the link on ${day((choice.linkAt ?? choice.since) as number)}. Marketing emails are stopped.`
                : `Unsubscribed with the link in an email on ${day((choice.linkAt ?? choice.since) as number)}. Marketing emails are stopped.`
              : choice.since && choice.carried
              ? choice.stoppedBy
                ? `Stopped automatically on ${day(choice.since)} because ${choice.stoppedBy}, who uses this email address, had asked to stop.`
                : `Stopped automatically on ${day(choice.since)}: an email address on this contact had already asked to stop.`
              : choice.since && choice.copied
                ? choice.stoppedBy
                  ? `Stopped on ${day(choice.since)} because ${choice.stoppedBy}, who uses this email address, asked to stop.`
                  : `Stopped on ${day(choice.since)} because another contact with this email address asked to stop.`
                : choice.since
                  ? `Marketing emails stopped on ${day(choice.since)}.`
                  : "Marketing emails stopped."}
          </p>
          {choice.since ? null : (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">When this was set was not recorded.</p>
          )}
          {!choice.spam && !choice.link && choice.note ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Note{choice.noteBy ? ` from ${choice.noteBy}` : ""}: {choice.note}
            </p>
          ) : null}
          {choice.spam ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              After a spam complaint, marketing emails stay off. {PLATFORM_NAME} has no way to switch them back on.
            </p>
          ) : null}
          {choice.link ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {choice.alsoStopped
                ? "Your own stop stands as well, but only they can switch emails back on now."
                : "Only they can switch emails back on."}
              {choice.askToConfirm?.available
                ? choice.alsoStopped
                  ? " You can ask them to confirm: they get one email with a page and a button to press. If they press it, both stops are lifted; if not, nothing changes."
                  : " You can ask them to confirm: they get one email with a page and a button to press, and nothing changes unless they press it."
                : ""}
            </p>
          ) : null}
          {choice.link && choice.askToConfirm?.available && askedRecently && lastAsked && askAgainOn ? (
            <p className="mt-1 text-xs leading-5">
              Asked to confirm on {day(lastAsked)}. You can ask again on {day(askAgainOn)}.
            </p>
          ) : null}
        </>
      ) : (
        <p className="leading-6">
          {hasMainEmail
            ? "Can get your newsletters and follow-up emails."
            : hasHouseholdEmail
              ? "No main email address on file, so newsletters and follow-up emails do not reach them."
              : "No email address on file."}
          {/* Only someone who can record it is told they can. */}
          {!hasMainEmail && canEdit ? " You can still record that they asked not to get emails." : ""}
        </p>
      )}

      {mode === "stopping" ? (
        <div className="mt-3 border-t pt-3">
          <p id={questionId} className="font-medium">
            Stop marketing emails to {name}
            {spouseName ? ` and ${spouseName}` : ""}?
          </p>
          <p id={explainId} className="mt-1 text-xs leading-5 text-muted-foreground">
            {PLATFORM_NAME} will not send them newsletters, automatic follow-up emails or emails from this page, and texts from{" "}
            {PLATFORM_NAME} stop too. Nothing is sent to them. You can still write to them from your own email, and their details
            and notes stay here.
          </p>
          {stopOthers ? (
            <p id={othersId} className="mt-1 text-xs leading-5">
              {stopOthers}
            </p>
          ) : null}
          <Label htmlFor={fieldId} className="mt-3 block text-xs">
            How did they ask? (optional)
          </Label>
          <Input
            ref={field}
            id={fieldId}
            className="mt-1.5"
            aria-describedby={[questionId, explainId, stopOthers && othersId, exampleId].filter(Boolean).join(" ")}
            maxLength={NOTE_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <p id={exampleId} className="mt-1 text-xs leading-5 text-muted-foreground">
            For example: On a call today.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={saving} onClick={() => void confirmStop()}>
              Yes, stop emails
            </Button>
            <Button variant="ghost" size="sm" disabled={saving} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </div>
      ) : mode === "restarting" && !choice.spam ? (
        <div className="mt-3 border-t pt-3">
          <p id={questionId} className="font-medium">
            Email {name} again?
          </p>
          <p id={explainId} className="mt-1 text-xs leading-5 text-muted-foreground">
            Only do this if {name} asked you to, or if you marked the wrong person
            {choice.carried ? ", or if the address belongs to someone else" : ""}. A person&apos;s request to stop must be
            respected, so your reason is kept with your name and today&apos;s date.
          </p>
          {restartOthers ? (
            <p id={othersId} className="mt-1 text-xs leading-5">
              {restartOthers}
            </p>
          ) : null}
          <Label htmlFor={fieldId} className="mt-3 block text-xs">
            Why?
          </Label>
          <Input
            ref={field}
            id={fieldId}
            className="mt-1.5"
            aria-describedby={[questionId, explainId, restartOthers && othersId, exampleId].filter(Boolean).join(" ")}
            maxLength={NOTE_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <p id={exampleId} className="mt-1 text-xs leading-5 text-muted-foreground">
            For example: They asked on a call to get the newsletter again.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={saving || text.trim().length < REASON_MIN}
              aria-describedby={hintId}
              onClick={() => void confirmRestart()}
            >
              Switch emails back on
            </Button>
            <Button variant="ghost" size="sm" disabled={saving} onClick={cancel}>
              Cancel
            </Button>
            {/* Said in words, and announced, while the button cannot be pressed yet. */}
            <p id={hintId} role="status" className="text-xs leading-5">
              {text.trim().length < REASON_MIN ? "Type your reason first." : ""}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          {canEdit && !choice.unsubscribed ? (
            <Button ref={opener} variant="outline" size="sm" onClick={() => open("stopping")}>
              Stop marketing emails
            </Button>
          ) : null}
          {canEdit && choice.unsubscribed && choice.link && choice.askToConfirm?.available && !askedRecently ? (
            <Button variant="outline" size="sm" onClick={() => void handleAsk()} disabled={asking}>
              {asking ? "Sending…" : "Ask them to confirm"}
            </Button>
          ) : null}
          {canEdit && choice.unsubscribed && !choice.spam && !choice.link ? (
            <button
              ref={opener}
              type="button"
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline sm:min-h-0"
              onClick={() => open("restarting")}
            >
              Switch emails back on…
            </button>
          ) : null}
          {choice.records.length > 0 ? (
            <Button variant="ghost" size="sm" aria-expanded={showRecord} onClick={() => setShowRecord((shown) => !shown)}>
              {showRecord ? "Hide record" : "Show record"}
            </Button>
          ) : null}
        </div>
      )}

      {showRecord && choice.records.length > 0 ? (
        <ul className="mt-3 space-y-3 border-t pt-3 text-xs leading-5">
          {choice.records.map((record, index) => {
            const carried = record.source === "carried";
            // The current stop, when it came from another contact's request, shows that request under it.
            const original =
              choice.unsubscribed && choice.original && index === choice.records.findIndex((row) => row.action === "stopped")
                ? choice.original
                : null;
            const spam = record.source === "spam_complaint";
            // The person's own link, its copies, and their confirmed "email me again": the note says which.
            const link = record.source === "link";
            const what = record.action === "stopped" ? "Stopped" : "Switched back on";
            return (
              <li key={record._id}>
                <p>
                  <span className="font-medium">{when(record.createdAt)}</span>
                  {" · "}
                  {spam
                    ? (record.note ?? "Marked one of your emails as spam.")
                    : link
                    ? (record.note ?? "Unsubscribed with the link in an email.")
                    : carried
                    ? "Stopped automatically: this address had already asked to stop."
                    : record.byName
                      ? `${what} by ${record.byName}`
                      : what}
                </p>
                {record.note && !carried && !spam && !link ? <p className="mt-1 text-muted-foreground">Note: {record.note}</p> : null}
                {original ? (
                  <div className="mt-1.5 border-l-2 pl-2.5">
                    <p>
                      Original request: <span className="font-medium">{when(original.createdAt)}</span>
                      {" · "}
                      {original.spam
                        ? "Marked one of your emails as spam."
                        : original.link
                        ? "Unsubscribed with the link in an email."
                        : original.byName
                          ? `Stopped by ${original.byName}`
                          : "Stopped"}
                    </p>
                    {original.note && !original.spam && !original.link ? (
                      <p className="mt-1 text-muted-foreground">Note: {original.note}</p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
