"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useConvexAuth, useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronDown } from "lucide-react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import type { ReportUnsaved } from "@/hooks/use-unsaved";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { serverMessage } from "@/lib/server-message";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DOCUMENT_STATUS_WORDS, DOCUMENT_STATUSES, NO_DOCUMENT_STATUS, REMOVED_DOCUMENTS_SHOWN, type DocumentStatus } from "../../../convex/lib/deals";

/**
 * A deal document's record on screen: where it stands (its status, set by someone who can edit), and what was done to
 * it, by whom and when (its history, which the app cannot edit). Nothing here sends anything, for signature or else.
 */

type Line = FunctionReturnType<typeof api.documents.history>["page"][number];

/** What a document is, in the words its form uses. */
export const DOCUMENT_KINDS: Record<string, string> = {
  contract: "Contract",
  disclosure: "Disclosure",
  hoa: "HOA",
  financing: "Financing",
  title: "Title",
  insurance: "Insurance",
  inspection: "Inspection",
  other: "Other",
};
const kindWords = (kind?: string) => (kind === undefined ? "" : (DOCUMENT_KINDS[kind] ?? kind));
const statusWords = (status?: string) => (status === undefined ? NO_DOCUMENT_STATUS : (DOCUMENT_STATUS_WORDS[status as DocumentStatus] ?? status));

/** Nothing done before the history began to be kept was recorded. */
const EARLIER = "Earlier changes were not recorded.";
const HISTORY_PAGE = 20;
const HINT = "mt-1.5 text-xs text-muted-foreground";

/** "Jan 3, 2:14 pm"; with its year, when that is not this one. */
export function whenWords(at: number, now = new Date()): string {
  const when = new Date(at);
  const day = when.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(when.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  const time = when
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\s+/g, " ")
    .replace(/ (AM|PM)$/, (_, half: string) => ` ${half.toLowerCase()}`);
  return `${day}, ${time}`;
}

/** What one line of a history says was done. Names, kinds and statuses only: a line never holds a link's address. */
export function historyWords(line: Pick<Line, "action" | "from" | "to">): string {
  switch (line.action) {
    case "added_file":
      return "Uploaded";
    case "added_link":
      return "Link added";
    case "renamed":
      return `Renamed: “${line.from ?? ""}” → “${line.to ?? ""}”`;
    case "category_changed":
      return `Kind: ${kindWords(line.from)} → ${kindWords(line.to)}`;
    case "sign_link_added":
      return "Signing page added";
    case "sign_link_changed":
      return "Signing page changed";
    case "sign_link_removed":
      return "Signing page removed";
    case "status_changed":
      return `Status: ${statusWords(line.from)} → ${statusWords(line.to)}`;
    case "removed":
      return "Removed";
  }
}

/** Where a document stands, or that it has no status. */
export function DocumentStatusChip({ status }: { status?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
        status === undefined ? "bg-muted text-muted-foreground" : "bg-gold/15 text-foreground"
      }`}
    >
      {statusWords(status)}
    </span>
  );
}

/**
 * Change a document's status: one of the four, or none. Saved on pressing Save status; until then the choice is told
 * to the page's leave warning. A refusal is said beside the buttons, and the choice stays to try again.
 */
export function DocumentStatusForm({
  document: doc,
  onDone,
  onUnsaved,
}: {
  document: { _id: Id<"transactionDocuments">; name: string; status?: DocumentStatus };
  onDone: () => void;
  onUnsaved: ReportUnsaved;
}) {
  const setStatus = useMutation(api.documents.setStatus);
  // Untouched, it shows the status as it is now, a colleague's included. Chosen, it keeps the choice, and the status it
  // was chosen over, so that one a colleague saves meanwhile is said beside the box.
  const live = doc.status ?? "";
  const [chosen, setChosen] = useState<{ value: string; over: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const box = useRef<HTMLSelectElement>(null);
  useEffect(() => box.current?.focus(), []);
  const value = chosen?.value ?? live;
  const changed = chosen !== null && chosen.value !== live;
  const meanwhile = changed && chosen.over !== live;
  const words = changed ? `${doc.name}: ${statusWords(value || undefined)}` : "";
  useEffect(() => {
    onUnsaved("document-status", "Status not saved yet", words, false);
  }, [onUnsaved, words]);
  // Closed (saved, cancelled, or the document gone), nothing of it is waiting any more.
  useEffect(() => () => onUnsaved("document-status", "Status not saved yet", "", false), [onUnsaved]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!changed) return onDone();
    setSaving(true);
    setRefused(null);
    try {
      await setStatus({ id: doc._id, status: value === "" ? null : (value as DocumentStatus) });
      onDone();
    } catch (error) {
      setRefused(serverMessage(error, "Something went wrong. Try once more, or reload the page."));
    } finally {
      setSaving(false);
    }
  }

  const id = `document-status-${doc._id}`;
  return (
    <form onSubmit={(event) => void save(event)} aria-label={`Change the status of ${doc.name}`} className="mt-2 space-y-3 rounded-lg bg-paper p-3 ring-1 ring-foreground/[0.07]">
      <div>
        <Label htmlFor={id}>Status of {doc.name}</Label>
        <NativeSelect
          ref={box}
          id={id}
          className="mt-1.5"
          disabled={saving}
          value={value}
          onChange={(event) => setChosen({ value: event.target.value, over: live })}
          aria-describedby={meanwhile ? `${id}-meanwhile ${id}-hint` : `${id}-hint`}
        >
          <option value="">{NO_DOCUMENT_STATUS}</option>
          {DOCUMENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {DOCUMENT_STATUS_WORDS[status]}
            </option>
          ))}
        </NativeSelect>
        {meanwhile ? (
          <p id={`${id}-meanwhile`} role="status" className="mt-1.5 text-sm text-warning">
            Someone else set it to {statusWords(live || undefined)} meanwhile. Save status puts {statusWords(value || undefined)} in its
            place.
          </p>
        ) : null}
        <p id={`${id}-hint`} className={HINT}>
          A note for you and your team. Setting it sends nothing: send for signature in your signing service.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Save status"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onDone}>
          Cancel
        </Button>
        {refused ? (
          <p role="alert" className="text-sm text-destructive">
            Not saved: {refused}
          </p>
        ) : null}
      </div>
    </form>
  );
}

/** A document's history, behind a button: asked for only once opened, newest first, older lines on asking. */
export function DocumentHistory({ dealId, documentId, name }: { dealId: Id<"transactions">; documentId: Id<"transactionDocuments">; name: string }) {
  const [open, setOpen] = useState(false);
  const id = `document-history-${documentId}`;
  return (
    <div className="mt-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`History: ${name}`}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-10 items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
      >
        History
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open ? (
        <div id={id}>
          <HistoryLines dealId={dealId} documentId={documentId} name={name} />
        </div>
      ) : null}
    </div>
  );
}

function HistoryLines({ dealId, documentId, name }: { dealId: Id<"transactions">; documentId: Id<"transactionDocuments">; name: string }) {
  const { isAuthenticated } = useConvexAuth();
  const { results, status, loadMore } = usePaginatedQuery(
    api.documents.history,
    isAuthenticated ? { transactionId: dealId, documentId } : "skip",
    { initialNumItems: HISTORY_PAGE },
  );
  if (status === "LoadingFirstPage") {
    return (
      <p role="status" className={HINT}>
        Loading the history…
      </p>
    );
  }
  const exhausted = status === "Exhausted";
  // Begun with the document, it is whole; one from before the history was kept is not.
  const oldest = results.at(-1);
  const whole = oldest !== undefined && (oldest.action === "added_file" || oldest.action === "added_link");
  return (
    <div className="mt-1.5 space-y-1.5">
      {results.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nothing recorded yet. {EARLIER}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">The app cannot edit this history.</p>
          <ul aria-label={`History of ${name}`} className="space-y-1 text-xs">
            {results.map((line) => (
              <li key={line._id}>
                {whenWords(line.at)} · {line.byName} · {historyWords(line)}
              </li>
            ))}
          </ul>
          {exhausted && !whole ? <p className="text-xs text-muted-foreground">{EARLIER}</p> : null}
        </>
      )}
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <Button type="button" variant="ghost" size="sm" disabled={status === "LoadingMore"} onClick={() => loadMore(HISTORY_PAGE)}>
          {status === "LoadingMore" ? "Loading…" : "Show older"}
        </Button>
      ) : null}
    </div>
  );
}

/** The deal's removed documents, at the foot of its documents: asked for only once opened. Nothing to open or change. */
export function RemovedDocuments({ dealId }: { dealId: Id<"transactions"> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-border pt-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? "documents-removed" : undefined}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-foreground"
      >
        Removed documents
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open ? (
        <div id="documents-removed" className="mt-2">
          <RemovedList dealId={dealId} />
        </div>
      ) : null}
    </div>
  );
}

function RemovedList({ dealId }: { dealId: Id<"transactions"> }) {
  const removed = useAuthedQuery(api.documents.removedDocuments, { transactionId: dealId }) as
    | FunctionReturnType<typeof api.documents.removedDocuments>
    | undefined;
  if (removed === undefined) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading the removed documents…
      </p>
    );
  }
  if (removed.rows.length === 0) return <p className="text-sm text-muted-foreground">No removed documents.</p>;
  return (
    <>
      <ul aria-label="Removed documents" className="space-y-2">
        {removed.rows.map((row) => (
          <li key={row._id} className="rounded-lg border border-border px-4 py-3 text-sm">
            <p className="break-words font-medium">{row.documentName}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {[kindWords(row.documentCategory), row.documentStatus === undefined ? null : statusWords(row.documentStatus)].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Removed {whenWords(row.at)} by {row.byName}
            </p>
            <DocumentHistory dealId={dealId} documentId={row.documentId} name={row.documentName} />
          </li>
        ))}
      </ul>
      {removed.more ? <p className={HINT}>Only the {REMOVED_DOCUMENTS_SHOWN} removed most recently are listed.</p> : null}
    </>
  );
}
