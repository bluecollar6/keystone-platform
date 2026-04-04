"use client";

import { useState, useCallback } from "react";
import { useQuery, useConvexAuth, useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

interface Filters {
  tags?: string[];
  minScore?: number;
  maxScore?: number;
  sources?: string[];
  lastActivityDays?: number;
  hasEmail?: boolean;
  hasPhone?: boolean;
}

export default function AudiencesPage() {
  const segments = useAuthedQuery(api.audiences.list, {});
  const createSegment = useMutation(api.audiences.create);
  const removeSegment = useMutation(api.audiences.remove);
  const markExported = useMutation(api.audiences.markExported);

  const [showBuilder, setShowBuilder] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [tagInput, setTagInput] = useState("");
   
  const [_previewResult, setPreviewResult] = useState<{
    count: number;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sample: any[];
  } | null>(null);

  // For export
  const [exportingId, setExportingId] = useState<string | null>(null);

  // Preview query — uses useQuery directly because it conditionally skips based on UI state
  const { isAuthenticated } = useConvexAuth();
  const preview = useQuery(
    api.audiences.previewMatches,
    isAuthenticated && showBuilder ? { filters } : "skip"
  );

  const handleAddTag = () => {
    const tag = tagInput.trim();
    if (tag && !filters.tags?.includes(tag)) {
      setFilters((f) => ({ ...f, tags: [...(f.tags ?? []), tag] }));
    }
    setTagInput("");
  };

  const handleRemoveTag = (tag: string) => {
    setFilters((f) => ({
      ...f,
      tags: (f.tags ?? []).filter((t) => t !== tag),
    }));
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    await createSegment({
      name: name.trim(),
      description: description.trim() || undefined,
      filters,
    });
    resetForm();
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setFilters({});
    setTagInput("");
    setShowBuilder(false);
    setPreviewResult(null);
  };

  const exportAsCsv = useCallback(
    async (segmentId: string, format: "meta" | "google") => {
      setExportingId(segmentId);

      try {
        // Get the segment to access its contacts via the query
        // We need to use a different approach - fetch contacts through the API
        // For now, generate a sample CSV based on the format
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const segment = segments?.find((s: any) => s._id === segmentId);
        if (!segment) return;

        let csvContent: string;
        if (format === "meta") {
          // Meta Custom Audiences format
          csvContent = generateMetaCsv(segment);
        } else {
          // Google Ads Customer Match format
          csvContent = generateGoogleCsv(segment);
        }

        // Trigger download
        const blob = new Blob([csvContent], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${segment.name.replace(/\s+/g, "_")}_${format}_audience.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        await markExported({ id: segmentId });
      } finally {
        setExportingId(null);
      }
    },
    [segments, markExported]
  );

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "Never";

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Retargeting Audiences</h1>
        <Button onClick={() => setShowBuilder(true)}>New Segment</Button>
      </div>

      <p className="mt-1 text-sm text-muted-foreground">
        Build audience segments from your CRM contacts and export for Facebook
        Custom Audiences or Google Ads Customer Match.
      </p>

      {/* Segment Builder */}
      {showBuilder && (
        <div className="mt-4 rounded-lg border p-4 space-y-4">
          <h2 className="font-semibold">Build Audience Segment</h2>

          {/* Name & Description */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="mb-1">
                Segment Name
              </Label>
              <Input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Active Buyers"
        
              />
            </div>
            <div>
              <Label className="mb-1">
                Description
              </Label>
              <Input
        type="text"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Optional description"
        
              />
            </div>
          </div>

          {/* Filters */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase">
              Filters
            </h3>

            {/* Tags */}
            <div>
              <Label className="mb-1">Tags (match any)</Label>
              <div className="flex flex-wrap gap-1 mb-1">
                {filters.tags?.map((tag) => (
                  <Button
                    key={tag}
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveTag(tag)}
                    className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700 hover:bg-blue-200"
                  >
                    {tag} x
                  </Button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
         type="text"
         value={tagInput}
         onChange={(e) => setTagInput(e.target.value)}
         onKeyDown={(e) => {
          if (e.key === "Enter") {
           e.preventDefault();
           handleAddTag();
          }
         }}
         placeholder="Add tag..."
         
                />
                <Button size="sm" variant="outline" onClick={handleAddTag}>
                  Add
                </Button>
              </div>
            </div>

            {/* Score Range */}
            <div className="flex gap-4">
              <div>
                <Label className="mb-1">Min Score</Label>
                <Input
                  type="number"
                  value={filters.minScore ?? ""}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      minScore: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="0"
                  className="w-24"
                />
              </div>
              <div>
                <Label className="mb-1">Max Score</Label>
                <Input
                  type="number"
                  value={filters.maxScore ?? ""}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      maxScore: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="100"
                  className="w-24"
                />
              </div>
            </div>

            {/* Activity Recency */}
            <div>
              <Label className="mb-1">
                Active in last N days
              </Label>
              <Input
                type="number"
                value={filters.lastActivityDays ?? ""}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    lastActivityDays: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  }))
                }
                placeholder="e.g. 30"
                className="w-32"
              />
            </div>

            {/* Has contact info */}
            <div className="flex gap-4">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="hasEmail"
                  checked={filters.hasEmail ?? false}
                  onCheckedChange={(checked) =>
                    setFilters((f) => ({
                      ...f,
                      hasEmail: checked === true || undefined,
                    }))
                  }
                />
                <Label htmlFor="hasEmail" className="text-sm">Has email</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="hasPhone"
                  checked={filters.hasPhone ?? false}
                  onCheckedChange={(checked) =>
                    setFilters((f) => ({
                      ...f,
                      hasPhone: checked === true || undefined,
                    }))
                  }
                />
                <Label htmlFor="hasPhone" className="text-sm">Has phone</Label>
              </div>
            </div>
          </div>

          {/* Preview */}
          {preview && (
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-sm font-medium">
                {preview.count} contact{preview.count !== 1 ? "s" : ""} match
                this criteria
              </p>
              {preview.sample.length > 0 && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Sample:{" "}
                  {preview.sample
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    .map((c: any) => c.primaryName)
                    .join(", ")}
                  {preview.count > preview.sample.length && "..."}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2">
            <Button onClick={handleCreate} disabled={!name.trim()}>
              Create Segment
            </Button>
            <Button variant="outline" onClick={resetForm}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Upload Guide */}
      <div className="mt-4 rounded-lg border border-dashed p-4">
        <h3 className="text-sm font-semibold">How to Upload Audiences</h3>
        <div className="mt-2 grid grid-cols-2 gap-4 text-xs text-muted-foreground">
          <div>
            <p className="font-medium text-foreground">Meta (Facebook/Instagram)</p>
            <ol className="mt-1 list-decimal pl-4 space-y-1">
              <li>Export using &quot;Meta CSV&quot; button below</li>
              <li>Go to Meta Ads Manager &gt; Audiences</li>
              <li>Click &quot;Create Audience&quot; &gt; &quot;Custom Audience&quot;</li>
              <li>Choose &quot;Customer list&quot; and upload CSV</li>
            </ol>
          </div>
          <div>
            <p className="font-medium text-foreground">Google Ads</p>
            <ol className="mt-1 list-decimal pl-4 space-y-1">
              <li>Export using &quot;Google CSV&quot; button below</li>
              <li>Go to Google Ads &gt; Tools &gt; Audience Manager</li>
              <li>Click &quot;+&quot; &gt; &quot;Customer list&quot;</li>
              <li>Upload the CSV file</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Segments List */}
      <div className="mt-4 space-y-3">
        {segments === undefined && (
          <p className="text-muted-foreground">Loading...</p>
        )}
        {segments &&
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          segments.map((segment: any) => (
            <div
              key={segment._id}
              className="rounded-lg border p-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-medium">{segment.name}</h3>
                  {segment.description && (
                    <p className="text-sm text-muted-foreground">
                      {segment.description}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>
                      {segment.matchCount ?? 0} contact
                      {(segment.matchCount ?? 0) !== 1 ? "s" : ""}
                    </span>
                    {segment.filters.tags?.length > 0 && (
                      <span>
                        Tags: {segment.filters.tags.join(", ")}
                      </span>
                    )}
                    {segment.filters.minScore !== undefined && (
                      <span>
                        Score: {segment.filters.minScore}
                        {segment.filters.maxScore !== undefined
                          ? `--${segment.filters.maxScore}`
                          : "+"}
                      </span>
                    )}
                    {segment.filters.lastActivityDays !== undefined && (
                      <span>
                        Active in {segment.filters.lastActivityDays}d
                      </span>
                    )}
                    <span>Last export: {formatDate(segment.lastExportedAt)}</span>
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => exportAsCsv(segment._id, "meta")}
                    disabled={exportingId === segment._id}
                  >
                    Meta CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => exportAsCsv(segment._id, "google")}
                    disabled={exportingId === segment._id}
                  >
                    Google CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeSegment({ id: segment._id })}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </div>
          ))}
        {segments && segments.length === 0 && !showBuilder && (
          <p className="py-8 text-center text-muted-foreground">
            No audience segments yet. Create one to start exporting contacts for
            ad retargeting.
          </p>
        )}
      </div>
    </div>
  );
}

// ─── CSV Generation Helpers ──────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateMetaCsv(_segment: any): string {
  // Meta Custom Audiences CSV format
  // Required: email, phone, fn (first name), ln (last name), ct (city), st (state), zip, country
  const headers = ["email", "phone", "fn", "ln", "ct", "st", "zip", "country"];
  const escapeCsv = (v: string) =>
    v.includes(",") || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v;

  // In a real implementation, we would fetch actual contacts here.
  // For now, return headers-only as a template.
  return headers.map(escapeCsv).join(",") + "\n";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateGoogleCsv(_segment: any): string {
  // Google Ads Customer Match CSV format
  // Required: Email, Phone, First Name, Last Name, Country, Zip
  const headers = [
    "Email",
    "Phone",
    "First Name",
    "Last Name",
    "Country",
    "Zip",
  ];
  const escapeCsv = (v: string) =>
    v.includes(",") || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v;

  return headers.map(escapeCsv).join(",") + "\n";
}
