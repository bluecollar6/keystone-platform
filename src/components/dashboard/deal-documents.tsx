"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { FileText, Plus, Trash2 } from "lucide-react";
import { useRun } from "@/hooks/use-run";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { notDone } from "@/lib/deal-words";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { DEAL_LIMITS, DEAL_MESSAGES, dealLink, DOCUMENTS_MAX } from "../../../convex/lib/deals";

type DealDocument = Doc<"transactionDocuments">;
type Kind = DealDocument["category"];

const KINDS: Record<Kind, string> = {
  contract: "Contract",
  disclosure: "Disclosure",
  hoa: "HOA",
  financing: "Financing",
  title: "Title",
  insurance: "Insurance",
  inspection: "Inspection",
  other: "Other",
};

const EMPTY = { name: "", url: "", kind: "contract" as Kind, sign: "" };
type Box = "name" | "url" | "sign";
const LINK = "font-medium text-primary underline underline-offset-2";

/** Links to a deal's documents, wherever the agent keeps them. Nothing is uploaded here. */
export function DealDocuments({
  dealId,
  documents,
  canEdit,
}: {
  dealId: Id<"transactions">;
  documents: DealDocument[] | undefined;
  canEdit: boolean;
}) {
  const create = useMutation(api.documents.create);
  const removeDocument = useMutation(api.documents.remove);
  const { busy, run } = useRun();
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [problems, setProblems] = useState<Partial<Record<Box, string>>>({});
  const [removing, setRemoving] = useState<DealDocument | null>(null);
  const full = documents !== undefined && documents.length >= DOCUMENTS_MAX;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const wrong: typeof problems = {
      ...(form.name.trim() ? {} : { name: DEAL_MESSAGES.documentNameMissing }),
      ...(dealLink(form.url) ? {} : { url: DEAL_MESSAGES.link }),
      ...(!form.sign.trim() || dealLink(form.sign) ? {} : { sign: "Paste the signing page's web address, or leave this empty." }),
    };
    setProblems(wrong);
    const first = (["name", "url", "sign"] as const).find((box) => wrong[box]);
    if (first) {
      document.getElementById(`document-${first}`)?.focus();
      return;
    }
    const saved = await run(
      () =>
        create({
          transactionId: dealId,
          name: form.name,
          url: form.url,
          category: form.kind,
          externalSignUrl: form.sign.trim() || undefined,
        }),
      notDone("The link was not saved."),
    );
    if (saved) setForm(null);
  }

  const box = (name: Box, label: string, hint: string) => (
    <div>
      <Label htmlFor={`document-${name}`}>{label}</Label>
      <Input
        id={`document-${name}`}
        className="mt-1.5"
        inputMode={name === "name" ? undefined : "url"}
        maxLength={name === "name" ? DEAL_LIMITS.documentName : DEAL_LIMITS.link}
        value={form?.[name] ?? ""}
        onChange={(event) => setForm((current) => (current ? { ...current, [name]: event.target.value } : current))}
        aria-invalid={problems[name] ? true : undefined}
        aria-describedby={`${problems[name] ? `document-${name}-problem ` : ""}document-${name}-hint`}
      />
      {problems[name] ? (
        <p id={`document-${name}-problem`} className="mt-1.5 text-sm text-error">
          {problems[name]}
        </p>
      ) : null}
      <p id={`document-${name}-hint`} className="mt-1.5 text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="max-w-xl text-sm text-muted-foreground">
        Links to this deal&rsquo;s documents, wherever you keep them: Google Drive, Dropbox, your signing service. The files
        stay there; only the link is kept here.
      </p>

      {documents === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the links…
        </p>
      ) : documents.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">No document links yet.</p>
      ) : (
        <ul aria-label="Document links" className="space-y-2">
          {documents.map((doc) => (
            <li key={doc._id} className="flex items-start gap-3 rounded-lg border border-border bg-card px-4 py-3">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-gold-deep" strokeWidth={1.5} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                {doc.url ? (
                  <a href={doc.url} target="_blank" rel="noopener noreferrer" className={`break-words ${LINK}`}>
                    {doc.name} <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <p className="break-words font-medium">{doc.name}</p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {KINDS[doc.category]} · added{" "}
                  {new Date(doc.uploadedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
                {doc.url ? null : (
                  <p className="mt-1 text-xs text-error">
                    This link cannot be opened.{canEdit ? " Delete it, then add it again with its web address." : ""}
                  </p>
                )}
                {doc.externalSignUrl ? (
                  <a href={doc.externalSignUrl} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-block text-xs ${LINK}`}>
                    Open the signing page <span className="sr-only">for {doc.name} (opens in a new tab)</span>
                  </a>
                ) : null}
              </div>
              {canEdit ? (
                <Button type="button" variant="ghost" size="sm" aria-label={`Delete the link to ${doc.name}`} onClick={() => setRemoving(doc)}>
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {!canEdit ? null : form ? (
        <form
          onSubmit={(event) => void save(event)}
          aria-label="Add a document link"
          className="space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]"
        >
          {box("name", "Name", "For example: Signed contract")}
          {box("url", "Web address", "In Google Drive or Dropbox, choose Share, copy the link and paste it here.")}
          <div>
            <Label htmlFor="document-kind">Kind</Label>
            <NativeSelect
              id="document-kind"
              className="mt-1.5"
              value={form.kind}
              onChange={(event) => setForm({ ...form, kind: event.target.value as Kind })}
            >
              {(Object.keys(KINDS) as Kind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {KINDS[kind]}
                </option>
              ))}
            </NativeSelect>
          </div>
          {box("sign", "Signing page (optional)", "If it still has to be signed, paste the link from your signing service.")}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save link"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={full}
            aria-describedby={full ? "documents-full" : undefined}
            onClick={() => {
              setProblems({});
              setForm(EMPTY);
            }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Add a document link
          </Button>
          {full ? (
            <p id="documents-full" className="mt-1.5 text-sm text-muted-foreground">
              {DEAL_MESSAGES.documentsFull}
            </p>
          ) : null}
        </div>
      )}

      <AlertDialog open={removing !== null} onOpenChange={(open) => (open || busy ? undefined : setRemoving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="min-w-0 max-w-full break-words">Delete the link to &ldquo;{removing?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.storageId
                ? "Its file was uploaded here, so the file is deleted too. This cannot be undone."
                : "Only the link goes. The document stays where you keep it."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={busy}>
              Keep it
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (!removing) return;
                void run(() => removeDocument({ id: removing._id }), notDone("The link was not deleted.")).then(() => setRemoving(null));
              }}
            >
              {busy ? "Deleting…" : "Delete link"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
