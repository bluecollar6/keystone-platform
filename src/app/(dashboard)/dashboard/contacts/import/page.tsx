"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useConvexAuth, useConvex } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Cake,
  Upload,
  AlertCircle,
  TrendingUp,
  PartyPopper,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ContactImportPreview } from "@/components/dashboard/contact-import-preview";
import { verifyContactImportBackend, contactImportFailureMessage } from "@/lib/contact-import-readiness";
import { Input } from "@/components/ui/input";
import { CONTACT_FIELDS, autoMapHeaders, contactForSaving, mapContactRow, prepareImportRows, unmatchedHeaders, unrecognisedSources } from "@/lib/contact-import";
import { contactSourceFromText } from "../../../../../../convex/lib/contactSource";
import { TAG_SEPARATE_HINT, tagLimitProblem, tagsFromText } from "../../../../../../convex/lib/tagText";
import { featureOn } from "@/lib/feature-readiness";
import { Label } from "@/components/ui/label"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Step = "upload" | "map" | "preview" | "importing" | "summary";

const BATCH_SIZE = 25;
const PREVIEW_PAGE_SIZE = 10;
const DUPLICATE_CHOICES = { skip: "Keep the one I already have", merge: "Fill in anything that is missing", overwrite: "Replace it with the one in this file" };
const DUPLICATE_SUMMARY = { skip: "keep what I have", merge: "fill in what is missing", overwrite: "replace with this file" };
const hasNameColumn = (mapping: Record<string, string>) => Object.values(mapping).some((field) => field === "primaryName" || field === "lastName");
/** The tag box on the column-matching step, named the same wherever it is pointed to. */
const BATCH_TAGS_LABEL = "Add tags to everyone in this file";
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export default function ImportContactsPage() {
  const router = useRouter();
  const convex = useConvex();
  const [fileName, setFileName] = useState("");
  const [previewPage, setPreviewPage] = useState(0);
  const [importError, setImportError] = useState("");
  const [checkingBackend, setCheckingBackend] = useState(false);
  const [fileError, setFileError] = useState("");
  const [batchTags, setBatchTags] = useState("");
  const [step, setStep] = useState<Step>("upload");
  const goToStep = useCallback((next: Step) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [duplicateAction, setDuplicateAction] = useState<
    "skip" | "merge" | "overwrite"
  >("skip");
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [summary, setSummary] = useState({
    created: 0,
    skipped: 0,
    merged: 0,
    errors: [] as string[],
    unrecognisedSources: 0,
  });

  const importBatch = useMutation(api.contactImport.importBatch);
  const updateOnboarding = useMutation(api.organizations.updateOnboardingProgress);
  // Load insights after import is complete
  const { isAuthenticated } = useConvexAuth();
  const insights = useQuery(
    api.contacts.getImportInsights,
    isAuthenticated && step === "summary" ? {} : "skip"
  );

  const handleFileUpload = useCallback(async (file: File) => {
    setFileError("");
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose a file smaller than 5 MB.");
      let data: string[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        const rows = await readSheet(file);
        data = rows.map((row) => row.map((cell) => cell === null || cell === undefined ? "" : String(cell)));
      } else if (/\.csv$/i.test(file.name)) {
        const [{ default: Papa }, csv] = await Promise.all([import("papaparse"), file.text()]);
        const result = Papa.parse<string[]>(csv, { skipEmptyLines: "greedy" });
        if (result.errors.some(error => error.code !== "UndetectableDelimiter")) throw new Error("The CSV could not be read. Check its formatting.");
        data = result.data;
      } else {
        throw new Error("Choose a CSV or Excel (.xlsx) file.");
      }
      const { headers, rows } = prepareImportRows(data);
      setFileName(file.name);
      setPreviewPage(0);
      setImportError("");
      setCsvHeaders(headers);
      setCsvRows(rows);
      const matched = autoMapHeaders(headers);
      setMapping(matched);
      // Every column placed: nothing to match by hand, go straight to the review.
      goToStep(hasNameColumn(matched) && unmatchedHeaders(matched).length === 0 ? "preview" : "map");
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "The file could not be read.");
    }
  }, [goToStep]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) void handleFileUpload(file);
  }, [handleFileUpload]);

  const mapRow = (row: string[]) => mapContactRow(csvHeaders, row, mapping, batchTags);

  const [safeRetry, setSafeRetry] = useState(false);
  const previewStart = previewPage * PREVIEW_PAGE_SIZE;
  const previewRows = csvRows.slice(previewStart, previewStart + PREVIEW_PAGE_SIZE).map(mapRow);
  // Sources across the whole file (only on the review step, where they are shown).
  const allRows = step === "preview" ? csvRows.map(mapRow) : [];
  const sourcesNotRecognised = unrecognisedSources(allRows);
  const sourcesKnown = allRows.some((contact) => contactSourceFromText(contact.source));
  // The tag limits (50 a contact, 60 characters a tag), checked before Import: the tags for everyone in this file on
  // their own, and each row with them. Rows whose own cells break a limit are skipped by the import with a message;
  // tags for everyone that would push rows over would fail every one of them, so Import waits for the box to change.
  // The limit itself, said once ("A contact can have at most 50 tags."), without the contact screens' advice after it.
  const limitWords = (problem: string | null | undefined) => (problem ? `${problem.split(". ")[0].replace(/\.$/, "")}.` : "");
  const batchProblem = limitWords(tagLimitProblem([], tagsFromText(batchTags)));
  const rowTagProblems = allRows.map((contact, at) => {
    const withBatch = tagLimitProblem([], contact.tags ?? []);
    if (!withBatch) return null;
    const ownOnly = tagLimitProblem([], mapContactRow(csvHeaders, csvRows[at], mapping).tags ?? []);
    return { problem: withBatch, fromBatch: !ownOnly };
  });
  const rowsPushedOver = rowTagProblems.filter((each) => each?.fromBatch);
  const rowsOverOnTheirOwn = rowTagProblems.filter((each) => each && !each.fromBatch);
  // The way back to the box, by the button's own name and the box's own label.
  const wayBack = `Press Change column matching and change "${BATCH_TAGS_LABEL}".`;
  const importBlocked = batchProblem
    ? `${batchProblem} ${wayBack}`
    : rowsPushedOver.length > 0
      ? `With the tags for everyone in this file, ${plural(rowsPushedOver.length, "contact")} would go over the limit: ${limitWords(rowsPushedOver[0]?.problem)} ${wayBack}`
      : "";

  const handleImport = async () => {
    setImportError("");
    setCheckingBackend(true);
    try {
      await verifyContactImportBackend(() => convex.query(api.release.status, {}));
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not check contact import. Please try again.");
      return;
    } finally {
      setCheckingBackend(false);
    }
    const canRetry = csvRows.every(row => {
      const c = mapRow(row);
      return c.primaryEmail || c.primaryPhone?.replace(/\D/g, "") || (c.mailingAddress?.street && c.mailingAddress.zip);
    });
    setSafeRetry(canRetry);
    goToStep("importing");
    const total = csvRows.length;
    setProgress({ current: 0, total });

    let totalCreated = 0;
    let totalSkipped = 0;
    let totalMerged = 0;
    const allErrors: string[] = [];
    const notRecognised = unrecognisedSources(csvRows.map(mapRow));

    try {
    for (let i = 0; i < csvRows.length; i += BATCH_SIZE) {
      const batch = csvRows.slice(i, i + BATCH_SIZE);
      const mapped = batch.map((row) => contactForSaving(mapRow(row)));

      if (mapped.length > 0) {
        const result = await importBatch({
          contacts: mapped,
          duplicateAction,
        });
        totalCreated += result.created;
        totalSkipped += result.skipped;
        totalMerged += result.merged;
        allErrors.push(...result.errors);
      }

      setProgress({ current: Math.min(i + BATCH_SIZE, total), total });
    }

    } catch {
      allErrors.push(canRetry ? contactImportFailureMessage(totalCreated + totalMerged) : "Some rows have no duplicate matching information. Check saved contacts and remove confirmed rows from your file before importing again.");
    }

    setSummary({
      created: totalCreated,
      skipped: totalSkipped,
      merged: totalMerged,
      errors: allErrors,
      unrecognisedSources: notRecognised,
    });
    goToStep("summary");

    // Mark onboarding step complete
    if (totalCreated > 0) {
      try {
        await updateOnboarding({ step: "contactsImported" });
      } catch { /* non-critical */ }
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl text-foreground">
      <h1 className="text-2xl">Import Contacts</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Bring your contacts, households, and mailing addresses into your CRM.</p>
      <ol aria-label="Import progress" className="mt-8 flex flex-wrap gap-x-8 gap-y-1 border-b text-sm [counter-reset:step]">
        {([['upload', 'Choose file'], ['map', 'Match columns'], ['preview', 'Review & import']] as const).map(([value, label]) => <li key={value} aria-current={step === value || (value === 'preview' && (step === 'importing' || step === 'summary')) ? 'step' : undefined} className="-mb-px flex items-center gap-2 border-b-2 border-transparent pb-3 text-muted-foreground [counter-increment:step] before:font-display before:text-base before:text-gold-deep before:content-[counter(step)] aria-[current=step]:border-gold aria-[current=step]:font-medium aria-[current=step]:text-primary">{label}</li>)}
      </ol>

      {fileError && <p role="alert" className="mt-6 rounded-lg bg-error-container px-4 py-3 text-sm text-error">{fileError}</p>}

      {/* Step 1: Upload */}
      {step === "upload" && (
        <label
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          className="mt-8 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-input bg-card px-6 py-14 text-center shadow-soft transition-colors hover:border-gold hover:bg-secondary-fixed focus-within:border-gold sm:py-20"
        >
          <span aria-hidden="true" className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
            <Upload className="h-6 w-6" strokeWidth={1.25} />
          </span>
          <span className="font-display text-2xl">
            Drop your contact list here
          </span>
          <span className="max-w-xl text-sm leading-6 text-muted-foreground">
            An Excel or CSV file exported from your phone, email, or another CRM. We match the columns for you, and you review everything before it is saved.
          </span>
          <span className="mt-5 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-medium tracking-[0.01em] text-primary-foreground shadow-sm">
            Choose a file
          </span>
          <span className="mt-3 text-xs text-muted-foreground">
            The first row should hold the column names. Up to 10,000 contacts, 5 MB.
          </span>
          <input
            type="file"
            aria-label="Choose contact file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
            }}
            className="sr-only"
          />
        </label>
      )}

      {/* Step 2: Map Fields */}
      {step === "map" && (
        <div className="mt-8 max-w-3xl space-y-6">
          {(() => {
            const open = unmatchedHeaders(mapping);
            return (
              <p className="text-sm leading-6 text-muted-foreground">
                We found {plural(csvRows.length, "contact")} and matched {csvHeaders.length - open.length} of {plural(csvHeaders.length, "column")} for you.{" "}
                {open.length > 0
                  ? `Choose where ${open.length === 1 ? "this one goes" : `these ${open.length} go`}, or leave ${open.length === 1 ? "it" : "them"} on Skip to leave ${open.length === 1 ? "it" : "them"} out: ${open.join(", ")}.`
                  : "Change any that look wrong."}
              </p>
            );
          })()}
          <div className="divide-y divide-border rounded-xl bg-card px-5 shadow-soft ring-1 ring-foreground/[0.07] [&>div]:py-3.5">
            {csvHeaders.map((header) => (
              <div key={header} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-6">
                <span className="break-words text-sm font-medium">
                  {header}
                </span>
                <Select
                  value={mapping[header] ?? "__skip__"}
                  onValueChange={(v) =>
                    v !== null && setMapping((previous) => ({ ...previous, [header]: v }))
                  }
                >
                  <SelectTrigger className="w-full min-w-0" aria-label={`Contact field for ${header}`}>
                    <SelectValue>{CONTACT_FIELDS.find((field) => field.value === mapping[header])?.label ?? "Skip this column"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CONTACT_FIELDS.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          <div>
            <Label htmlFor="import-tags">{BATCH_TAGS_LABEL} (optional)</Label>
            <Input
              id="import-tags"
              className="mt-1.5"
              value={batchTags}
              onChange={(e) => setBatchTags(e.target.value)}
              aria-describedby={batchProblem ? "import-tags-hint import-tags-problem" : "import-tags-hint"}
            />
            <p id="import-tags-hint" className="mt-1.5 text-xs text-muted-foreground">{TAG_SEPARATE_HINT} For example: Past Client, Sphere</p>
            {/* Under the hint, as on the contact form and the contact's page. */}
            {batchProblem && (
              <p id="import-tags-problem" className="mt-1.5 text-sm text-destructive">
                {batchProblem}
              </p>
            )}
          </div>
          <p className="-mt-3 text-sm leading-6 text-muted-foreground">Tags are labels you can filter by later. Extra emails, phones, and family details are kept as notes on the contact.</p>
          <div>
            <Label>If someone in this file is already in your contacts</Label>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">We treat it as the same person when the email, phone, or mailing address matches.</p>
            <Select
              value={duplicateAction}
              onValueChange={(v) => v !== null && setDuplicateAction(v as typeof duplicateAction)}
            >
              <SelectTrigger className="mt-2 w-full">
                <SelectValue>{DUPLICATE_CHOICES[duplicateAction]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="skip">{DUPLICATE_CHOICES.skip}</SelectItem>
                <SelectItem value="merge">{DUPLICATE_CHOICES.merge}</SelectItem>
                <SelectItem value="overwrite">{DUPLICATE_CHOICES.overwrite}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap gap-2 border-t pt-6">
            <Button
              onClick={() => goToStep("preview")}
              disabled={!hasNameColumn(mapping) || Boolean(batchProblem)}
              aria-describedby={batchProblem ? "import-review-blocked" : undefined}
            >
              Review contacts
            </Button>
            <Button variant="ghost" onClick={() => goToStep("upload")}>
              Back
            </Button>
          </div>
          {!hasNameColumn(mapping) && (
            <p className="text-sm text-muted-foreground">Pick the column that holds the person&apos;s name to continue.</p>
          )}
          {batchProblem && (
            <p id="import-review-blocked" className="text-sm text-destructive">
              {batchProblem} Change &quot;{BATCH_TAGS_LABEL}&quot; to continue.
            </p>
          )}
        </div>
      )}

      {/* Step 3: Preview */}
      {step === "preview" && (
        <div className="mt-8 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-2xl">Review your contacts</h2>
              <p className="mt-2 break-words text-sm text-muted-foreground">{fileName} · {plural(csvRows.length, "contact")} · If already in your contacts: {DUPLICATE_SUMMARY[duplicateAction]}</p>
            </div>
            <Button variant="outline" onClick={() => { setImportError(""); goToStep("map"); }} disabled={checkingBackend}>Change column matching</Button>
          </div>
          <p className="text-sm text-muted-foreground">This is how your contacts will look. Nothing is saved until you press Import.</p>
          {sourcesNotRecognised > 0 && <p className="text-sm text-muted-foreground">{sourcesNotRecognised === 1 ? "1 source in this file is" : `${sourcesNotRecognised} sources in this file are`} not one we recognise, so {sourcesNotRecognised === 1 ? "it" : "they"} will be left empty. Recognised: Website, Open house, Referral, Social media, I already knew them, Other.</p>}
          {sourcesKnown && duplicateAction !== "skip" && <p className="text-sm text-muted-foreground">The source is saved for new contacts only. People already in your contacts keep the source they have.</p>}
          {importError && <div role="alert" className="rounded-lg bg-error-container px-4 py-3 text-sm leading-6 text-error">{importError}</div>}
          <ContactImportPreview contacts={previewRows} startIndex={previewStart} />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="tabular-nums text-muted-foreground">Showing {previewStart + 1}–{Math.min(previewStart + PREVIEW_PAGE_SIZE, csvRows.length)} of {csvRows.length} contacts</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={previewPage === 0 || checkingBackend} onClick={() => { setPreviewPage((page) => page - 1); window.scrollTo({ top: 0, behavior: "instant" }); }}>Previous</Button>
              <Button variant="outline" size="sm" disabled={previewStart + PREVIEW_PAGE_SIZE >= csvRows.length || checkingBackend} onClick={() => { setPreviewPage((page) => page + 1); window.scrollTo({ top: 0, behavior: "instant" }); }}>Next</Button>
            </div>
          </div>
          <div className="flex flex-col items-start gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">No emails or texts will be sent to anyone.</p>
            <Button onClick={handleImport} disabled={checkingBackend || Boolean(importBlocked)} aria-describedby={importBlocked ? "import-tags-blocked" : undefined}>{checkingBackend ? "Checking workspace…" : `Import ${plural(csvRows.length, "contact")}`}</Button>
          </div>
          {importBlocked && <p id="import-tags-blocked" className="text-sm text-destructive">{importBlocked}</p>}
          {!importBlocked && rowsOverOnTheirOwn.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {plural(rowsOverOnTheirOwn.length, "contact")} in this file {rowsOverOnTheirOwn.length === 1 ? "has" : "have"} tags over the limit ({limitWords(rowsOverOnTheirOwn[0]?.problem).replace(/\.$/, "")}): {rowsOverOnTheirOwn.length === 1 ? "it is" : "they are"} not imported. The issues are listed when the import ends: the first 20 by name, any more as a count.
            </p>
          )}
        </div>
      )}

      {/* Step 4: Importing */}
      {step === "importing" && (
        <div className="mt-8 max-w-2xl space-y-4 rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
          <p className="font-display text-2xl">Importing...</p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-1.5 rounded-full bg-primary transition-all"
              style={{
                width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%`,
              }}
            />
          </div>
          <p className="text-sm tabular-nums text-muted-foreground">
            {progress.current} of {progress.total} rows processed
          </p>
        </div>
      )}

      {/* Step 5: Summary + Celebration */}
      {step === "summary" && (
        <div className="mt-8 space-y-8">
          {/* Celebration Header */}
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
              {summary.errors.length ? <AlertCircle className="h-6 w-6" strokeWidth={1.25} /> : <PartyPopper className="h-6 w-6" strokeWidth={1.25} />}
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl">
                {summary.errors.length ? "Import finished with issues" : `${plural(summary.created + summary.merged, "contact")} saved`}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {summary.errors.length ? "Review the issue below before retrying." : "Your contacts are in. Nobody was emailed or texted."}
              </p>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 divide-y divide-border rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07] md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="px-6 py-6">
              <p className="font-display text-4xl tabular-nums text-foreground">
                {summary.created}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">New contacts added</p>
            </div>
            <div className="px-6 py-6">
              <p className="font-display text-4xl tabular-nums text-foreground">
                {summary.skipped}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">Already in your contacts, left as they were</p>
            </div>
            <div className="px-6 py-6">
              <p className="font-display text-4xl tabular-nums text-foreground">
                {summary.merged}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">Existing contacts updated</p>
            </div>
          </div>

          {summary.unrecognisedSources > 0 && (
            <p className="text-sm text-muted-foreground">
              {summary.unrecognisedSources === 1 ? "1 source was" : `${summary.unrecognisedSources} sources were`} not recognised and left empty. You can set how you met on each contact.
            </p>
          )}

          {/* Insights Card */}
          {/* Its numbers cover at most 4,000 contacts; past that the card is left out rather than undercount. */}
          {insights && insights.complete && (insights.birthdaysThisWeek > 0 || featureOn("importInsights")) && (
            <div className="space-y-4 rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07]">
              <h3 className="text-lg">
                Quick Insights
              </h3>
              <div className="space-y-3">
                {insights.birthdaysThisWeek > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <Cake className="h-5 w-5 text-gold-deep" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.birthdaysThisWeek}</strong> contact
                      {insights.birthdaysThisWeek !== 1 ? "s have" : " has"} a
                      birthday this week
                    </span>
                  </div>
                )}
                {featureOn("importInsights") && insights.notContactedIn90Days > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <AlertCircle className="h-5 w-5 text-warning" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.notContactedIn90Days}</strong> contact
                      {insights.notContactedIn90Days !== 1 ? "s haven't" : " hasn't"}{" "}
                      been reached in 90+ days
                    </span>
                  </div>
                )}
                {featureOn("behaviouralScore") && insights.topScoredContact && (
                  <div className="flex items-center gap-3 text-sm">
                    <TrendingUp className="h-5 w-5 text-primary" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.topScoredContact.name}</strong> has the
                      highest behavioral score ({insights.topScoredContact.score})
                    </span>
                  </div>
                )}
                {!insights.birthdaysThisWeek &&
                  !insights.notContactedIn90Days &&
                  !insights.topScoredContact && (
                    <p className="text-sm text-muted-foreground">
                      Insights will appear here as your contacts engage with your
                      portal and communications.
                    </p>
                  )}
              </div>
            </div>
          )}

          {/* Errors */}
          {summary.errors.length > 0 && (
            <div className="rounded-lg bg-error-container p-5">
              <p className="font-medium text-error">
                {summary.errors.length} error
                {summary.errors.length !== 1 ? "s" : ""}:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-on-error-container">
                {summary.errors.slice(0, 20).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
                {summary.errors.length > 20 && (
                  <li>...and {summary.errors.length - 20} more</li>
                )}
              </ul>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-3">
            {safeRetry && summary.errors.length > 0 && <Button variant="outline" onClick={() => { setDuplicateAction("skip"); setImportError(""); goToStep("preview"); }}>Review and try again, keeping the contacts I already have</Button>}
            <Button
              onClick={() => router.push("/dashboard/contacts")}
            >
              See my contacts
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                goToStep("upload");
                setBatchTags("");
                setDuplicateAction("skip");
                setSafeRetry(false);
                setFileError("");
                setImportError("");
                setCsvHeaders([]);
                setCsvRows([]);
                setMapping({});
              }}
            >
              Import another file
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
