"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Newspaper, Plus } from "lucide-react";
import { api } from "../../../../../convex/_generated/api";
import type { Doc } from "../../../../../convex/_generated/dataModel";
import { sendingLine, sentWord } from "../../../../../convex/lib/newsletterText";
import { NewsletterNotice, type Sender } from "@/components/dashboard/newsletter-preview";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { NEWSLETTER_DELETED, peopleLabel, whenLabel } from "@/lib/newsletter-recipients";
import { subjectInWords } from "@/lib/template-variables";

type Row = Omit<Doc<"newsletters">, "body" | "blocks" | "recipientContactIds">;
type Status = Row["status"];

const STATUS: Record<Status, { word: string; look: string }> = {
  draft: { word: "Draft", look: "bg-surface-container-highest text-on-surface-variant" },
  scheduled: { word: "Scheduled", look: "bg-info-container text-info" },
  sending: { word: "Sending", look: "bg-warning-container text-warning" },
  sent: { word: "Sent", look: "bg-success-container text-success" },
  failed: { word: "Not sent", look: "bg-error-container text-error" },
};
/** Its badge. Green only for one nothing says otherwise about (sentWord). */
function badge(row: Row): { word: string; look: string } {
  if (row.status !== "sent") return STATUS[row.status];
  const word = sentWord(row);
  return word === "Sent" ? STATUS.sent : { word, look: "bg-warning-container text-warning" };
}
const FILTERS: Array<{ status: Status | null; word: string; none: string }> = [
  { status: null, word: "All", none: "" },
  { status: "draft", word: "Drafts", none: "No drafts." },
  { status: "scheduled", word: "Scheduled", none: "None are waiting to be sent." },
  { status: "sending", word: "Sending", none: "None are being sent now." },
  { status: "sent", word: "Sent", none: "None have been sent." },
  { status: "failed", word: "Not sent", none: "None failed to send." },
];
/** As many as the server lists (newsletters.NEWSLETTERS_SHOWN). */
const SHOWN = 100;

/** What became of it, or what it waits for, in one line. */
function rowLine(row: Row): string {
  if (row.status === "draft") return `Started ${whenLabel(row.createdAt)}`;
  if (row.status === "scheduled") return row.scheduledAt ? `Goes on ${whenLabel(row.scheduledAt)}` : "Waiting for its time";
  const line = sendingLine(row);
  if (row.status !== "sent") return line ?? "";
  const when = row.sentAt ? ` ${whenLabel(row.sentAt)}.` : "";
  return line ? `${line}${when}` : `Sent to ${peopleLabel({ count: row.stats?.sent ?? 0, more: false })}.${when}`;
}

export default function NewslettersPage() {
  const [status, setStatus] = useState<Status | null>(null);
  // The draft just deleted on its own page, said here until another view is asked for.
  const [deleted, setDeleted] = useState("");
  useEffect(() => {
    let name: string | null = null;
    try {
      name = window.sessionStorage.getItem(NEWSLETTER_DELETED);
      window.sessionStorage.removeItem(NEWSLETTER_DELETED);
    } catch {
      // Storage turned off: nothing to say.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kept in this tab's storage, which is read only after drawing
    if (name) setDeleted(name);
  }, []);
  const rows = useAuthedQuery(api.newsletters.list, status ? { status } : {}) as Row[] | undefined;
  const sender = useAuthedQuery(api.newsletters.sender, {}) as Sender | undefined;
  const access = useEditAccess();
  const filter = FILTERS.find((one) => one.status === status) ?? FILTERS[0];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Newsletters</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">One email to many of your contacts, sent when you say.</p>
        </div>
        {access ? (
          <Link
            href="/dashboard/newsletters/new"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            New newsletter
          </Link>
        ) : null}
      </div>
      {access === false ? <p className="text-sm text-muted-foreground">Only people who can edit can write or send newsletters.</p> : null}
      <NewsletterNotice sender={sender} canEdit={access === true} />
      {/* Always there, so what is put in it is read out. */}
      <p role="status" className="text-sm font-medium empty:hidden">
        {deleted ? `Deleted “${deleted}”.` : ""}
      </p>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-x-5 gap-y-1 border-b border-border sm:gap-x-7">
        {FILTERS.map((one) => (
          <button
            key={one.word}
            type="button"
            aria-pressed={one.status === status}
            onClick={() => {
              setStatus(one.status);
              setDeleted("");
            }}
            className={`-mb-px min-h-10 border-b-2 px-0.5 text-sm font-medium transition-colors ${
              one.status === status ? "border-gold text-primary" : "border-transparent text-muted-foreground hover:text-primary"
            }`}
          >
            {one.word}
          </button>
        ))}
      </div>

      {rows === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your newsletters…
        </p>
      ) : rows.length === 0 && status ? (
        <p role="status" className="text-sm text-muted-foreground">
          {filter.none}
        </p>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
          <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
            <Newspaper className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
          </div>
          <h2 className="font-display text-xl font-normal">No newsletters yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            {access ? "Write your first one with New newsletter." : "None have been written yet."}
          </p>
        </div>
      ) : (
        <ul aria-label="Newsletters" className="space-y-4">
          {rows.map((row) => (
            <li key={row._id} className="relative rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] transition-shadow focus-within:shadow-md hover:shadow-md">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="min-w-0 break-words font-display text-lg font-normal text-primary">
                  {/* The whole card opens it. */}
                  <Link href={`/dashboard/newsletters/${row._id}`} className="after:absolute after:inset-0 after:rounded-xl">
                    {row.name}
                  </Link>
                </h2>
                <span className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium ${badge(row).look}`}>{badge(row).word}</span>
              </div>
              <p className="mt-1 break-words text-sm text-muted-foreground">{row.subject ? subjectInWords(row.subject) : "(no subject yet)"}</p>
              <p className="mt-2 text-xs text-muted-foreground">{rowLine(row)}</p>
            </li>
          ))}
        </ul>
      )}
      {rows && rows.length >= SHOWN ? <p className="text-xs text-muted-foreground">Only the newest {SHOWN} are shown here.</p> : null}
    </div>
  );
}
