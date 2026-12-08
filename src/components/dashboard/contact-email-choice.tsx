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

type EmailRecord = {
  _id: string;
  action: "stopped" | "restarted";
  source: "agent" | "carried" | "spam_complaint";
  byName: string | null;
  note: string | null;
  createdAt: number;
};

export type EmailChoice = {
  unsubscribed: boolean;
  since: number | null;
  carried: boolean;
  /** The current stop is a spam complaint: marketing emails stay off, so there is no switch back. */
  spam?: boolean;
  /** When the current stop was carried over: the request it came from, on another contact with the same address. */
  original?: { createdAt: number; byName: string | null; note: string | null; spam: boolean } | null;
  records: EmailRecord[];
  /** Other contacts with the same main email: how many, and how many (and who) still get emails and would stop too. */
  sameAddress?: { count: number; toStop: number; names: string[] };
};

const NOTE_MAX = 300;
const REASON_MIN = 5;
/** The server's own refusals, shown as they are; anything else gets the general line. */
const KNOWN_ERRORS = [
  "Contact not found",
  "Emails are already on for this contact",
  "Say why you are switching emails back on",
  "This person marked your email as spam, so marketing emails to them stay off.",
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
  const restartOthers =
    sharing > 0
      ? `This is for ${name} only: the ${sharing === 1 ? "other contact" : `${sharing} other contacts`} with this email address ${sharing === 1 ? "is" : "are"} not changed.`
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

  return (
    <div className="rounded-lg border bg-card px-3.5 py-3 text-sm" data-testid="email-choice">
      {choice.unsubscribed ? (
        <>
          <p className="font-medium">
            {choice.since && choice.spam
              ? `Marked one of your emails as spam on ${day(choice.since)}. Marketing emails are stopped.`
              : choice.since && choice.carried
              ? `Stopped automatically since ${day(choice.since)}: an email address on this contact had already asked to stop.`
              : choice.since
                ? `Asked not to get marketing emails since ${day(choice.since)}`
                : "Asked not to get marketing emails"}
          </p>
          {choice.since ? null : (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">When this was set was not recorded.</p>
          )}
          {choice.spam ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              After a spam complaint, marketing emails stay off. {PLATFORM_NAME} has no way to switch them back on.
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
          {canEdit && choice.unsubscribed && !choice.spam ? (
            <button
              ref={opener}
              type="button"
              className="text-sm font-medium text-primary hover:underline"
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
            const what = record.action === "stopped" ? "Stopped" : "Switched back on";
            return (
              <li key={record._id}>
                <p>
                  <span className="font-medium">{when(record.createdAt)}</span>
                  {" · "}
                  {spam
                    ? (record.note ?? "Marked one of your emails as spam.")
                    : carried
                    ? "Stopped automatically: this address had already asked to stop."
                    : record.byName
                      ? `${what} by ${record.byName}`
                      : what}
                </p>
                {record.note && !carried && !spam ? <p className="mt-1 text-muted-foreground">Note: {record.note}</p> : null}
                {original ? (
                  <div className="mt-1.5 border-l-2 pl-2.5">
                    <p>
                      Original request: <span className="font-medium">{when(original.createdAt)}</span>
                      {" · "}
                      {original.spam
                        ? "Marked one of your emails as spam."
                        : original.byName
                          ? `Stopped by ${original.byName}`
                          : "Stopped"}
                    </p>
                    {original.note && !original.spam ? (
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
