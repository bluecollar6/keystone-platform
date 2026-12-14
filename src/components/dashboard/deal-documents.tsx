"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { FileText, Plus, Trash2, Upload } from "lucide-react";
import { DealDownload } from "@/components/dashboard/deal-download";
import {
  DOCUMENT_KINDS,
  DocumentHistory,
  DocumentStatusChip,
  DocumentStatusForm,
  RemovedDocuments,
} from "@/components/dashboard/deal-document-record";
import { useRun } from "@/hooks/use-run";
import { unsavedLines, useReportUnsaved, type ReportUnsaved } from "@/hooks/use-unsaved";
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
import { documentAddress, notDone } from "@/lib/deal-words";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  DEAL_LIMITS,
  DEAL_MESSAGES,
  dealLink,
  DOCUMENT_FILE_ACCEPT,
  DOCUMENT_FILE_MB,
  documentFileProblem,
  documentFileType,
  DOCUMENTS_MAX,
} from "../../../convex/lib/deals";

type DealDocument = FunctionReturnType<typeof api.documents.listByTransaction>[number];
type Kind = DealDocument["category"];

const KINDS = DOCUMENT_KINDS as Record<Kind, string>;

/** `way`: a file to upload, or a link to one kept somewhere else. */
/** `kindChosen`: the agent chose the kind, so a file's name no longer guesses it. */
const EMPTY = { way: "link" as "file" | "link", file: null as File | null, name: "", url: "", kind: "contract" as Kind, kindChosen: false, sign: "" };
type Box = "name" | "url" | "sign";
const BOXES = ["file", "name", "url", "sign"] as const;
const LINK = "font-medium text-primary underline underline-offset-2";

/** "signed-contract_14.pdf" as a name to start from: "Signed contract 14". */
const nameOf = (file: File) => {
  const words = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, DEAL_LIMITS.documentName);
};
/** The plain words in a file's name that say its kind. */
const KIND_WORDS: [Kind, RegExp][] = [
  ["inspection", /\binspections?\b/],
  ["contract", /\bcontracts?\b/],
  ["disclosure", /\bdisclosures?\b/],
  ["hoa", /\bhoa\b/],
  ["title", /\btitle\b/],
  ["insurance", /\binsurance\b/],
  ["financing", /\b(loan|mortgage|financing)\b/],
];
/** The kind a file's name plainly says, or null when it says none, or more than one. */
export function kindOf(fileName: string): Kind | null {
  const words = fileName.toLowerCase().replace(/\.[^.]+$/, "").replace(/[^a-z]+/g, " ");
  const found = KIND_WORDS.filter(([, word]) => word.test(words)).map(([kind]) => kind);
  return found.length === 1 ? found[0] : null;
}

/** The box a refusal of the server is about. */
function boxOf(refusal: string): "file" | "name" | "sign" {
  if (refusal === DEAL_MESSAGES.documentNameMissing || refusal === DEAL_MESSAGES.documentNameLong) return "name";
  // The only web address that goes with a file.
  return refusal === DEAL_MESSAGES.link ? "sign" : "file";
}

const BAD_SIGN = "Paste the signing page's web address, or leave this empty.";
const badSign = (address: string) => address.trim() !== "" && !dealLink(address);

/** Send a file to storage. Its id there, or null when it did not arrive. */
async function send(address: string, file: File): Promise<Id<"_storage"> | null> {
  try {
    const response = await fetch(address, { method: "POST", headers: { "Content-Type": documentFileType(file.name, file.type) }, body: file });
    return response.ok ? ((await response.json()) as { storageId: Id<"_storage"> }).storageId : null;
  } catch {
    return null;
  }
}

/** A deal's documents: files uploaded here, and links to ones the agent keeps somewhere else. */
export function DealDocuments({
  dealId,
  address,
  documents,
  canEdit,
  onUnsaved,
}: {
  dealId: Id<"transactions">;
  address: string;
  documents: DealDocument[] | undefined;
  canEdit: boolean;
  onUnsaved: ReportUnsaved;
}) {
  const create = useMutation(api.documents.create);
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const addFile = useMutation(api.documents.addFile);
  const noteUpload = useMutation(api.documents.noteUpload);
  const removeDocument = useMutation(api.documents.remove);
  const { busy, run } = useRun();
  const [removing, setRemoving] = useState<DealDocument | null>(null);
  // The one document whose status is being changed: open only while it is still here and this person can still edit.
  // Gone, or the right to edit gone, it closes for good, and nothing stays locked by it.
  const [changing, setChanging] = useState<Id<"transactionDocuments"> | null>(null);
  const statusOpen = changing !== null && canEdit && documents?.some((doc) => doc._id === changing) ? changing : null;
  if (changing !== null && statusOpen === null && (!canEdit || documents !== undefined)) setChanging(null);
  // Closed by Cancel or Save: the keys go back to its Change status.
  const backTo = useRef<Id<"transactionDocuments"> | null>(null);
  useEffect(() => {
    if (backTo.current === null) return;
    document.getElementById(`document-status-open-${backTo.current}`)?.focus();
    backTo.current = null;
  });
  const closeStatus = (id: Id<"transactionDocuments">) => {
    backTo.current = id;
    setChanging(null);
  };
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [problems, setProblems] = useState<Partial<Record<(typeof BOXES)[number], string>>>({});
  // A file can take minutes to arrive. What goes with it can still be changed until then, and the last of it is kept.
  const [sending, setSending] = useState(false);
  // A file sent on an earlier press, cleared away since, being sent again.
  const [again, setAgain] = useState(false);
  const locked = busy && !sending;
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  }, [form]);
  useReportUnsaved(
    onUnsaved,
    "documents",
    form?.way === "file" ? "File not uploaded yet" : "Link not saved yet",
    unsavedLines([
      ["File", form?.file?.name],
      ["Name", form?.name],
      ["Web address", form?.url],
      ["Signing page", form?.sign],
    ]),
    // Not while it is another document that is being deleted.
    busy && removing === null,
  );
  // A file that arrived and is not kept yet, so trying again does not send it twice.
  const arrived = useRef<{ file: File; id: Id<"_storage"> } | null>(null);
  const full = documents !== undefined && documents.length >= DOCUMENTS_MAX;

  const fileProblem = (file: File | null) =>
    file ? documentFileProblem(documentFileType(file.name, file.type), file.size) : DEAL_MESSAGES.fileMissing;

  function open(way: "file" | "link") {
    setProblems({});
    setForm({ ...EMPTY, way });
  }

  function choose(file: File | null) {
    const problem = file && fileProblem(file);
    setProblems((current) => ({ ...current, file: problem || undefined, ...(file ? { name: undefined } : {}) }));
    // The file's own name, unless they have typed another; its kind when its name says it, unless they chose one.
    setForm((current) =>
      current
        ? {
            ...current,
            file,
            name: file && (!current.name.trim() || (current.file && current.name === nameOf(current.file))) ? nameOf(file) : current.name,
            kind: current.kindChosen ? current.kind : ((file && kindOf(file.name)) ?? EMPTY.kind),
          }
        : current,
    );
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    // Enter in a box while the file is on its way: nothing to send, and nothing to say is wrong yet.
    if (!form || busy) return;
    const { file } = form;
    const badFile = form.way === "file" ? fileProblem(file) : null;
    const wrong: typeof problems = {
      ...(form.name.trim() ? {} : { name: DEAL_MESSAGES.documentNameMissing }),
      ...(badFile ? { file: badFile } : {}),
      ...(form.way === "file" || dealLink(form.url) ? {} : { url: DEAL_MESSAGES.link }),
      ...(badSign(form.sign) ? { sign: BAD_SIGN } : {}),
    };
    setProblems(wrong);
    const first = BOXES.find((box) => wrong[box]);
    if (first) {
      document.getElementById(`document-${first}`)?.focus();
      return;
    }
    const typed = ({ name, kind, sign }: typeof form) => ({ transactionId: dealId, name, category: kind, externalSignUrl: sign.trim() || undefined });
    if (!file) {
      if (await run(() => create({ ...typed(form), url: form.url }), notDone("The link was not saved."))) setForm(null);
      return;
    }
    await run(async () => {
      try {
        for (;;) {
          // Sent on an earlier press and kept waiting for it.
          const earlier = arrived.current?.file === file;
          if (!earlier) {
            setSending(true);
            const id = await generateUploadUrl({})
              .then((to) => send(to, file))
              .finally(() => setSending(false));
            // Noted, so that it is cleared away if it is never kept. Not waited for: a note that comes after the file
            // is kept finds it in use and writes nothing. Not noted, it is still kept as ever.
            if (id) void noteUpload({ storageId: id }).catch(() => undefined);
            arrived.current = id ? { file, id } : null;
          }
          const storageId = arrived.current?.id;
          // A name emptied meanwhile would be refused, and the file sent for nothing: it keeps the one it had.
          const now = latest.current ?? form;
          // Changed meanwhile to something that would be refused, and the file deleted with it: said first, and the file waits.
          if (storageId && badSign(now.sign)) {
            setProblems({ sign: `${BAD_SIGN} Then press Upload file again: the file has arrived and is not sent twice.` });
            document.getElementById("document-sign")?.focus();
            return;
          }
          const kept = storageId ? await addFile({ ...typed(now.name.trim() ? now : { ...now, name: form.name }), storageId }) : { ok: false as const, message: DEAL_MESSAGES.fileNotThere };
          // Kept, or refused and deleted there: either way it is not there to be used again.
          arrived.current = null;
          if (kept.ok) return setForm(null);
          // It waited so long that it was cleared away: sent again, and said so. Once: what is sent now is not `earlier`.
          if (earlier && kept.message === DEAL_MESSAGES.fileNotThere) {
            setAgain(true);
            continue;
          }
          // Beside the box it is about, and what was typed stays, to try again.
          setProblems({ [boxOf(kept.message)]: kept.message });
          document.getElementById(`document-${boxOf(kept.message)}`)?.focus();
          return;
        }
      } finally {
        setAgain(false);
      }
    }, notDone("The file was not kept."));
  }

  const typedName = form?.name.trim().toLowerCase() ?? "";
  const same = typedName !== "" && (documents ?? []).some((doc) => doc.name.trim().toLowerCase() === typedName);
  const box = (name: Box, label: string, hint: string) => (
    <div>
      <Label htmlFor={`document-${name}`}>{label}</Label>
      <Input
        id={`document-${name}`}
        className="mt-1.5"
        inputMode={name === "name" ? undefined : "url"}
        maxLength={name === "name" ? DEAL_LIMITS.documentName : DEAL_LIMITS.link}
        readOnly={locked}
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
      {/* Only said: the same name twice may be meant, like two inspections. Kept in the page (sr-only while empty), so it is read out. */}
      {name === "name" ? (
        <p role="status" className={same ? "mt-1.5 text-sm text-muted-foreground" : "sr-only"}>
          {same ? `You already have a ${form?.way === "file" ? "file" : "document"} with this name here.` : null}
        </p>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="max-w-xl text-sm text-muted-foreground">
        Upload a file here, or add a link to one you keep somewhere else, like Google Drive, Dropbox or your signing
        service.
      </p>
      {canEdit ? null : (
        <p className="max-w-xl text-sm text-muted-foreground">
          You can see each document&apos;s status and history. Only someone who can edit this deal can change them.
        </p>
      )}

      {documents === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the documents…
        </p>
      ) : documents.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">No documents yet.</p>
      ) : (
        <ul aria-label="Documents" className="space-y-2">
          {documents.map((doc) => (
            <li key={doc._id} className="flex items-start gap-3 rounded-lg border border-border bg-card px-4 py-3">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-gold-deep" strokeWidth={1.5} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                {documentAddress(doc) ? (
                  <a href={documentAddress(doc)} target="_blank" rel="noopener noreferrer" className={`break-words ${LINK}`}>
                    {doc.name} <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <p className="break-words font-medium">{doc.name}</p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {KINDS[doc.category]} · {doc.uploaded ? "uploaded" : "link added"}{" "}
                  {new Date(doc.uploadedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <DocumentStatusChip status={doc.status} />
                  {canEdit && statusOpen !== doc._id ? (
                    <Button
                      id={`document-status-open-${doc._id}`}
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-10"
                      aria-label={`Change status: ${doc.name}`}
                      disabled={statusOpen !== null}
                      aria-describedby={statusOpen !== null ? "document-status-one" : undefined}
                      onClick={() => setChanging(doc._id)}
                    >
                      Change status
                    </Button>
                  ) : null}
                </div>
                {statusOpen === doc._id ? (
                  <DocumentStatusForm document={doc} onDone={() => closeStatus(doc._id)} onUnsaved={onUnsaved} />
                ) : null}
                {documentAddress(doc) ? null : (
                  <p className="mt-1 text-xs text-error">
                    This link cannot be opened.{canEdit ? " Delete it, then add it again with its web address." : ""}
                  </p>
                )}
                {doc.externalSignUrl ? (
                  <a href={doc.externalSignUrl} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-block text-xs ${LINK}`}>
                    Open the signing page <span className="sr-only">for {doc.name} (opens in a new tab)</span>
                  </a>
                ) : null}
                <DocumentHistory dealId={dealId} documentId={doc._id} name={doc.name} />
              </div>
              {canEdit ? (
                <Button type="button" variant="ghost" size="sm" aria-label={`Delete the ${doc.uploaded ? "file" : "link to"} ${doc.name}`} onClick={() => setRemoving(doc)}>
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {/* A disabled Change status says why: one document's status is changed at a time. */}
      {statusOpen !== null ? (
        <p id="document-status-one" className="sr-only">
          Save or cancel the status being changed first.
        </p>
      ) : null}
      <DealDownload address={address} documents={documents ?? []} />

      {!canEdit ? null : form ? (
        <form
          onSubmit={(event) => void save(event)}
          aria-label={form.way === "file" ? "Upload a document" : "Add a document link"}
          className="space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]"
        >
          {form.way === "file" ? (
            <div>
              <Label htmlFor="document-file">File</Label>
              <input
                id="document-file"
                type="file"
                accept={DOCUMENT_FILE_ACCEPT}
                disabled={busy}
                className="mt-1.5 block w-full text-sm text-muted-foreground file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-input file:bg-paper file:px-4 file:text-sm file:font-medium file:text-foreground file:transition-colors hover:file:border-gold/60"
                onChange={(event) => choose(event.target.files?.[0] ?? null)}
                aria-invalid={problems.file ? true : undefined}
                aria-describedby={`${problems.file ? "document-file-problem " : ""}document-file-hint`}
              />
              {problems.file ? (
                <p id="document-file-problem" role="alert" className="mt-1.5 text-sm text-error">
                  {problems.file}
                </p>
              ) : null}
              <p id="document-file-hint" className="mt-1.5 text-xs text-muted-foreground">
                One PDF, JPG or PNG, up to {DOCUMENT_FILE_MB} MB. For a Word file, save it as a PDF first.
              </p>
            </div>
          ) : null}
          {box("name", "Name", "For example: Signed contract")}
          {form.way === "link" ? box("url", "Web address", "In Google Drive or Dropbox, choose Share, copy the link and paste it here.") : null}
          <div>
            <Label htmlFor="document-kind">Kind</Label>
            <NativeSelect
              id="document-kind"
              className="mt-1.5"
              disabled={locked}
              value={form.kind}
              onChange={(event) => setForm({ ...form, kind: event.target.value as Kind, kindChosen: true })}
            >
              {(Object.keys(KINDS) as Kind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {KINDS[kind]}
                </option>
              ))}
            </NativeSelect>
          </div>
          {box("sign", "Signing page (optional)", "If it still has to be signed, paste the link from your signing service.")}
          {/* In the page from the start, so that what comes into it is read out: while empty it is drawn out of sight
              (sr-only) and not removed (display:none), which would take it out of what a screen reader follows. */}
          <p id="document-again" role="status" className={again ? "text-sm text-muted-foreground" : "sr-only"}>
            {again ? "The file you sent earlier is no longer here, so it is being sent again." : null}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy}>
              {form.way === "file" ? (busy ? "Uploading…" : "Upload file") : busy ? "Saving…" : "Save link"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" disabled={full} aria-describedby={full ? "documents-full" : undefined} onClick={() => open("file")}>
              <Upload className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Upload a file
            </Button>
            <Button type="button" variant="outline" disabled={full} aria-describedby={full ? "documents-full" : undefined} onClick={() => open("link")}>
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Add a link
            </Button>
          </div>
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
            <AlertDialogTitle className="min-w-0 max-w-full break-words">Delete the {removing?.uploaded ? "file" : "link to"} &ldquo;{removing?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.uploaded
                ? "It was uploaded here, so it is deleted for good. This cannot be undone."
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
                void run(() => removeDocument({ id: removing._id }), notDone(`The ${removing.uploaded ? "file" : "link"} was not deleted.`)).then(() => setRemoving(null));
              }}
            >
              {busy ? "Deleting…" : removing?.uploaded ? "Delete file" : "Delete link"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <RemovedDocuments dealId={dealId} />
    </div>
  );
}
