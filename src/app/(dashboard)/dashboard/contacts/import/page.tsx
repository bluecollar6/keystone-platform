"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useConvexAuth } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Cake,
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
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import Papa from "papaparse";
import { Label } from "@/components/ui/label"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Step = "upload" | "map" | "preview" | "importing" | "summary";

const CONTACT_FIELDS = [
  { value: "__skip__", label: "— Skip —" },
  { value: "primaryName", label: "Primary Name" },
  { value: "spouseName", label: "Spouse Name" },
  { value: "primaryPhone", label: "Primary Phone" },
  { value: "spousePhone", label: "Spouse Phone" },
  { value: "primaryEmail", label: "Primary Email" },
  { value: "spouseEmail", label: "Spouse Email" },
  { value: "source", label: "Source" },
  { value: "tags", label: "Tags" },
  { value: "notes", label: "Notes" },
] as const;

// Auto-detect column mapping from common CSV header names
const AUTO_MAP: Record<string, string> = {
  name: "primaryName",
  "first name": "primaryName",
  "full name": "primaryName",
  "primary name": "primaryName",
  "spouse": "spouseName",
  "spouse name": "spouseName",
  phone: "primaryPhone",
  "primary phone": "primaryPhone",
  "phone number": "primaryPhone",
  mobile: "primaryPhone",
  "spouse phone": "spousePhone",
  email: "primaryEmail",
  "primary email": "primaryEmail",
  "email address": "primaryEmail",
  "spouse email": "spouseEmail",
  source: "source",
  tags: "tags",
  notes: "notes",
  comments: "notes",
};

const BATCH_SIZE = 25;

export default function ImportContactsPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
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
  });

  const importBatch = useMutation(api.contactImport.importBatch);
  const updateOnboarding = useMutation(api.organizations.updateOnboardingProgress);
  // Load insights after import is complete
  const { isAuthenticated } = useConvexAuth();
  const insights = useQuery(
    api.contacts.getImportInsights,
    isAuthenticated && step === "summary" ? {} : "skip"
  );

  const handleFileUpload = useCallback(
    (file: File) => {
      Papa.parse(file, {
        complete: (results) => {
          const data = results.data as string[][];
          if (data.length < 2) return;

          const headers = data[0];
          const rows = data.slice(1).filter((r) => r.some((c) => c.trim()));

          setCsvHeaders(headers);
          setCsvRows(rows);

          // Auto-map headers
          const autoMapping: Record<string, string> = {};
          headers.forEach((h) => {
            const normalized = h.toLowerCase().trim();
            if (AUTO_MAP[normalized]) {
              autoMapping[h] = AUTO_MAP[normalized];
            }
          });
          setMapping(autoMapping);
          setStep("map");
        },
      });
    },
    []
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (file && file.name.endsWith(".csv")) {
        handleFileUpload(file);
      }
    },
    [handleFileUpload]
  );

  const mapRow = (row: string[]): Record<string, unknown> => {
    const contact: Record<string, unknown> = {};
    csvHeaders.forEach((header, i) => {
      const field = mapping[header];
      if (field && field !== "__skip__" && row[i]?.trim()) {
        if (field === "tags") {
          contact[field] = row[i]
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
        } else {
          contact[field] = row[i].trim();
        }
      }
    });
    return contact;
  };

  const previewRows = csvRows.slice(0, 10).map(mapRow);

  const handleImport = async () => {
    setStep("importing");
    const total = csvRows.length;
    setProgress({ current: 0, total });

    let totalCreated = 0;
    let totalSkipped = 0;
    let totalMerged = 0;
    const allErrors: string[] = [];

    for (let i = 0; i < csvRows.length; i += BATCH_SIZE) {
      const batch = csvRows.slice(i, i + BATCH_SIZE);
      const mapped = batch
        .map(mapRow)
        .filter((c) => c.primaryName);

      if (mapped.length > 0) {
        const result = await importBatch({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          contacts: mapped as any,
          duplicateAction,
        });
        totalCreated += result.created;
        totalSkipped += result.skipped;
        totalMerged += result.merged;
        allErrors.push(...result.errors);
      }

      setProgress({ current: Math.min(i + BATCH_SIZE, total), total });
    }

    setSummary({
      created: totalCreated,
      skipped: totalSkipped,
      merged: totalMerged,
      errors: allErrors,
    });
    setStep("summary");

    // Mark onboarding step complete
    if (totalCreated > 0) {
      try {
        await updateOnboarding({ step: "contactsImported" });
      } catch { /* non-critical */ }
    }
  };

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold">Import Contacts</h1>

      {/* Step 1: Upload */}
      {step === "upload" && (
        <div
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          className="mt-6 flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-12"
        >
          <p className="text-lg font-medium">
            Drop a CSV file here or click to upload
          </p>
          <p className="mt-1 text-sm text-on-surface-variant">
            File must have a header row
          </p>
          <input
            type="file"
            accept=".csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
            }}
            className="mt-4"
          />
        </div>
      )}

      {/* Step 2: Map Fields */}
      {step === "map" && (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-on-surface-variant">
            {csvRows.length} rows found. Map CSV columns to contact fields:
          </p>
          <div className="space-y-2">
            {csvHeaders.map((header) => (
              <div key={header} className="flex items-center gap-4">
                <span className="w-48 text-sm font-medium truncate">
                  {header}
                </span>
                <span className="text-on-surface-variant">→</span>
                <Select
                  value={mapping[header] ?? "__skip__"}
                  onValueChange={(v) =>
                    v !== null && setMapping({ ...mapping, [header]: v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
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
            <Label>Duplicate Handling</Label>
            <Select
              value={duplicateAction}
              onValueChange={(v) => v !== null && setDuplicateAction(v as typeof duplicateAction)}
            >
              <SelectTrigger className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="skip">Skip duplicates</SelectItem>
                <SelectItem value="merge">Merge (fill empty fields only)</SelectItem>
                <SelectItem value="overwrite">Overwrite existing</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2">
            <Button
              onClick={() => setStep("preview")}
              disabled={!mapping[csvHeaders.find((h) => mapping[h] === "primaryName") ?? ""]}
            >
              Preview
            </Button>
            <Button variant="ghost" onClick={() => setStep("upload")}>
              Back
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Preview */}
      {step === "preview" && (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-on-surface-variant">
            Preview of first {Math.min(10, csvRows.length)} rows:
          </p>
          <div className="overflow-x-auto">
            <Table className="w-full text-sm border">
              <TableHeader>
                <TableRow className="border-b bg-surface-container-high/40">
                  {CONTACT_FIELDS.filter(
                    (f) =>
                      f.value &&
                      Object.values(mapping).includes(f.value)
                  ).map((f) => (
                    <TableHead key={f.value} className="px-3 py-2 text-left">
                      {f.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewRows.map((row, i) => (
                  <TableRow key={i} className="border-b">
                    {CONTACT_FIELDS.filter(
                      (f) =>
                        f.value &&
                        Object.values(mapping).includes(f.value)
                    ).map((f) => (
                      <TableCell key={f.value} className="px-3 py-2">
                        {Array.isArray(row[f.value])
                          ? (row[f.value] as string[]).join(", ")
                          : (row[f.value] as string) ?? ""}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex gap-2">
            <Button onClick={handleImport}>
              Import {csvRows.length} Contacts
            </Button>
            <Button variant="ghost" onClick={() => setStep("map")}>
              Back
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Importing */}
      {step === "importing" && (
        <div className="mt-6 space-y-4">
          <p className="text-lg font-medium">Importing...</p>
          <div className="h-3 w-full rounded-full bg-surface-container-high">
            <div
              className="h-3 rounded-full bg-primary transition-all"
              style={{
                width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%`,
              }}
            />
          </div>
          <p className="text-sm text-on-surface-variant">
            {progress.current} of {progress.total} rows processed
          </p>
        </div>
      )}

      {/* Step 5: Summary + Celebration */}
      {step === "summary" && (
        <div className="mt-6 space-y-6">
          {/* Celebration Header */}
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl gold-leaf-gradient">
              <PartyPopper className="h-6 w-6 text-on-primary" strokeWidth={1.5} />
            </div>
            <div>
              <h2 className="font-heading text-2xl font-bold text-on-surface">
                Import Complete!
              </h2>
              <p className="text-sm text-on-surface-variant">
                Your CRM just got a lot more powerful.
              </p>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-4">
            <div className="rounded-xl bg-success/10 p-4 text-center">
              <p className="font-metric text-3xl font-bold text-success">
                {summary.created}
              </p>
              <p className="text-sm text-on-surface-variant">Created</p>
            </div>
            <div className="rounded-xl bg-warning/10 p-4 text-center">
              <p className="font-metric text-3xl font-bold text-warning">
                {summary.skipped}
              </p>
              <p className="text-sm text-on-surface-variant">Skipped</p>
            </div>
            <div className="rounded-xl bg-info/10 p-4 text-center">
              <p className="font-metric text-3xl font-bold text-info">
                {summary.merged}
              </p>
              <p className="text-sm text-on-surface-variant">Merged</p>
            </div>
          </div>

          {/* Insights Card */}
          {insights && (
            <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-soft space-y-4">
              <h3 className="font-heading text-lg font-semibold text-on-surface">
                Quick Insights
              </h3>
              <div className="space-y-3">
                {insights.birthdaysThisWeek > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <Cake className="h-5 w-5 text-tertiary" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.birthdaysThisWeek}</strong> contact
                      {insights.birthdaysThisWeek !== 1 ? "s have" : " has"} a
                      birthday this week
                    </span>
                  </div>
                )}
                {insights.notContactedIn90Days > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <AlertCircle className="h-5 w-5 text-warning" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.notContactedIn90Days}</strong> contact
                      {insights.notContactedIn90Days !== 1 ? "s haven't" : " hasn't"}{" "}
                      been reached in 90+ days
                    </span>
                  </div>
                )}
                {insights.topScoredContact && (
                  <div className="flex items-center gap-3 text-sm">
                    <TrendingUp className="h-5 w-5 text-primary-gold" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.topScoredContact.name}</strong> has the
                      highest behavioral score ({insights.topScoredContact.score})
                    </span>
                  </div>
                )}
                {!insights.birthdaysThisWeek &&
                  !insights.notContactedIn90Days &&
                  !insights.topScoredContact && (
                    <p className="text-sm text-on-surface-variant">
                      Insights will appear here as your contacts engage with your
                      portal and communications.
                    </p>
                  )}
              </div>
            </div>
          )}

          {/* Errors */}
          {summary.errors.length > 0 && (
            <div className="rounded-xl border border-error/20 bg-error-container/30 p-4">
              <p className="font-medium text-error">
                {summary.errors.length} error
                {summary.errors.length !== 1 ? "s" : ""}:
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-error/80">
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
          <div className="flex gap-3">
            <Button
              onClick={() => router.push("/dashboard/contacts")}
              className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg"
            >
              View Contacts
            </Button>
            <Button
              variant="outline"
              className="rounded-full px-6 py-3"
              onClick={() => {
                setStep("upload");
                setCsvHeaders([]);
                setCsvRows([]);
                setMapping({});
              }}
            >
              Import Another
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
