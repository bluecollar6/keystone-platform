"use client";

import { useState, useCallback } from "react";
import { useQuery, useConvexAuth, useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Plus,
  ArrowLeft,
  UsersRound,
  Download,
  Trash2,
  Tag,
  Eye,
  Filter,
} from "lucide-react";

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
  const [exportingId, setExportingId] = useState<string | null>(null);

  const { isAuthenticated } = useConvexAuth();
  const preview = useQuery(api.audiences.previewMatches, isAuthenticated && showBuilder ? { filters } : "skip");

  const handleAddTag = () => {
    const tag = tagInput.trim();
    if (tag && !filters.tags?.includes(tag)) setFilters((f) => ({ ...f, tags: [...(f.tags ?? []), tag] }));
    setTagInput("");
  };

  const handleRemoveTag = (tag: string) => setFilters((f) => ({ ...f, tags: (f.tags ?? []).filter((t) => t !== tag) }));

  const handleCreate = async () => {
    if (!name.trim()) return;
    await createSegment({ name: name.trim(), description: description.trim() || undefined, filters });
    resetForm();
  };

  const resetForm = () => { setName(""); setDescription(""); setFilters({}); setTagInput(""); setShowBuilder(false); };

  const exportAsCsv = useCallback(async (segmentId: string, format: "meta" | "google") => {
    setExportingId(segmentId);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const segment = segments?.find((s: any) => s._id === segmentId);
      if (!segment) return;
      const csvContent = format === "meta" ? generateMetaCsv(segment) : generateGoogleCsv(segment);
      const blob = new Blob([csvContent], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${segment.name.replace(/\s+/g, "_")}_${format}_audience.csv`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
      await markExported({ id: segmentId });
    } finally { setExportingId(null); }
  }, [segments, markExported]);

  function formatDate(ts?: number) { return ts ? new Date(ts).toLocaleDateString() : "Never"; }

  if (showBuilder) {
    return (
      <div className="mx-auto max-w-3xl">
        <button type="button" onClick={resetForm} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Audiences
        </button>
        <h1 className="font-sans text-3xl font-semibold  text-primary">Build Audience Segment</h1>

        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><Label className="text-xs font-medium text-on-surface-variant mb-2 block">Segment Name</Label><Input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Active Buyers" className="rounded-xl border-outline-variant/30" /></div>
            <div><Label className="text-xs font-medium text-on-surface-variant mb-2 block">Description</Label><Input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" className="rounded-xl border-outline-variant/30" /></div>
          </div>

          <div className="rounded-xl border border-border bg-surface-container-lowest p-6 space-y-5">
            <p className="text-xs font-medium text-on-surface-variant flex items-center gap-2"><Filter className="h-4 w-4" strokeWidth={1.5} /> Filters</p>

            {/* Tags */}
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Tags (match any)</Label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {filters.tags?.map((tag) => (
                  <button key={tag} type="button" onClick={() => handleRemoveTag(tag)} className="rounded-md bg-secondary-container/30 px-3 py-1 text-[10px] font-semibold  text-on-secondary-container hover:bg-error-container hover:text-error transition-colors">
                    {tag} &times;
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input type="text" value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddTag(); } }} placeholder="Add tag..." className="rounded-xl border-outline-variant/30" />
                <Button size="sm" variant="ghost" onClick={handleAddTag} className="rounded-xl text-primary"><Tag className="h-4 w-4" strokeWidth={1.5} /></Button>
              </div>
            </div>

            {/* Score Range */}
            <div className="flex gap-4">
              <div><Label className="text-xs font-medium text-on-surface-variant mb-2 block">Min Score</Label><Input type="number" value={filters.minScore ?? ""} onChange={(e) => setFilters((f) => ({ ...f, minScore: e.target.value ? Number(e.target.value) : undefined }))} placeholder="0" className="w-24 rounded-xl border-outline-variant/30" /></div>
              <div><Label className="text-xs font-medium text-on-surface-variant mb-2 block">Max Score</Label><Input type="number" value={filters.maxScore ?? ""} onChange={(e) => setFilters((f) => ({ ...f, maxScore: e.target.value ? Number(e.target.value) : undefined }))} placeholder="100" className="w-24 rounded-xl border-outline-variant/30" /></div>
            </div>

            {/* Activity */}
            <div><Label className="text-xs font-medium text-on-surface-variant mb-2 block">Active in last N days</Label><Input type="number" value={filters.lastActivityDays ?? ""} onChange={(e) => setFilters((f) => ({ ...f, lastActivityDays: e.target.value ? Number(e.target.value) : undefined }))} placeholder="30" className="w-32 rounded-xl border-outline-variant/30" /></div>

            {/* Contact info */}
            <div className="flex gap-6">
              <div className="flex items-center gap-2">
                <Checkbox id="hasEmail" checked={filters.hasEmail ?? false} onCheckedChange={(checked) => setFilters((f) => ({ ...f, hasEmail: checked === true || undefined }))} />
                <Label htmlFor="hasEmail" className="text-sm">Has email</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="hasPhone" checked={filters.hasPhone ?? false} onCheckedChange={(checked) => setFilters((f) => ({ ...f, hasPhone: checked === true || undefined }))} />
                <Label htmlFor="hasPhone" className="text-sm">Has phone</Label>
              </div>
            </div>
          </div>

          {/* Preview */}
          {preview && (
            <div className="rounded-xl bg-surface-container-low p-5">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-primary" strokeWidth={1.5} />
                <span className="text-sm font-semibold text-on-surface">{preview.count} contact{preview.count !== 1 ? "s" : ""}</span>
                <span className="text-sm text-on-surface-variant">match this criteria</span>
              </div>
              {preview.sample.length > 0 && (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                <p className="mt-2 text-xs text-on-surface-variant">Sample: {preview.sample.map((c: any) => c.primaryName).join(", ")}{preview.count > preview.sample.length && "..."}</p>
              )}
            </div>
          )}

          <div className="flex gap-3">
            <Button onClick={handleCreate} disabled={!name.trim()} className="rounded-md bg-primary px-8 py-3 text-on-primary shadow-sm">Create Segment</Button>
            <Button variant="ghost" onClick={resetForm} className="rounded-md px-6 py-3">Cancel</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold  text-primary">Audiences</h1>
          <p className="mt-1 text-on-surface-variant">Build audience segments and export for ad retargeting.</p>
        </div>
        <Button onClick={() => setShowBuilder(true)} className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm gap-2">
          <Plus className="h-4 w-4" strokeWidth={2} /> New Segment
        </Button>
      </div>

      {/* Upload Guide */}
      <div className="rounded-xl border border-dashed border-outline-variant/30 bg-surface-container-lowest p-6">
        <p className="text-xs font-medium text-on-surface-variant mb-4">How to Upload Audiences</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-on-surface-variant">
          <div>
            <p className="font-semibold text-on-surface mb-2">Meta (Facebook/Instagram)</p>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Export using &quot;Meta CSV&quot; button below</li>
              <li>Go to Meta Ads Manager &gt; Audiences</li>
              <li>Click &quot;Create Audience&quot; &gt; &quot;Custom Audience&quot;</li>
              <li>Choose &quot;Customer list&quot; and upload CSV</li>
            </ol>
          </div>
          <div>
            <p className="font-semibold text-on-surface mb-2">Google Ads</p>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Export using &quot;Google CSV&quot; button below</li>
              <li>Go to Google Ads &gt; Tools &gt; Audience Manager</li>
              <li>Click &quot;+&quot; &gt; &quot;Customer list&quot;</li>
              <li>Upload the CSV file</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Segments */}
      <div className="space-y-4">
        {segments === undefined && <p className="py-12 text-center text-on-surface-variant">Loading...</p>}
        {segments && segments.map(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (segment: any) => (
            <div key={segment._id} className="rounded-xl bg-surface-container-lowest px-8 py-6 shadow-none">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-sans text-lg font-semibold text-on-surface">{segment.name}</h3>
                  {segment.description && <p className="mt-1 text-sm text-on-surface-variant">{segment.description}</p>}
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-on-surface-variant">
                    <span className="flex items-center gap-1"><UsersRound className="h-3 w-3" strokeWidth={1.5} /> {segment.matchCount ?? 0} contacts</span>
                    {segment.filters.tags?.length > 0 && <span>Tags: {segment.filters.tags.join(", ")}</span>}
                    {segment.filters.minScore !== undefined && <span>Score: {segment.filters.minScore}{segment.filters.maxScore !== undefined ? `–${segment.filters.maxScore}` : "+"}</span>}
                    {segment.filters.lastActivityDays !== undefined && <span>Active in {segment.filters.lastActivityDays}d</span>}
                    <span>Last export: {formatDate(segment.lastExportedAt)}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => exportAsCsv(segment._id, "meta")} disabled={exportingId === segment._id} className="rounded-md gap-1 text-xs text-primary">
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} /> Meta
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => exportAsCsv(segment._id, "google")} disabled={exportingId === segment._id} className="rounded-md gap-1 text-xs text-primary">
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} /> Google
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => removeSegment({ id: segment._id })} className="rounded-md text-error/60 hover:text-error">
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </Button>
                </div>
              </div>
            </div>
          )
        )}
        {segments && segments.length === 0 && !showBuilder && (
          <div className="flex flex-col items-center py-20 text-center">
            <UsersRound className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
            <h3 className="font-sans text-2xl font-semibold text-primary">No Segments Yet</h3>
            <p className="mt-2 text-on-surface-variant">Create an audience segment to export contacts for ad retargeting.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── CSV Generation Helpers ──────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateMetaCsv(_segment: any): string {
  const headers = ["email", "phone", "fn", "ln", "ct", "st", "zip", "country"];
  const escapeCsv = (v: string) => v.includes(",") || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v;
  return headers.map(escapeCsv).join(",") + "\n";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateGoogleCsv(_segment: any): string {
  const headers = ["Email", "Phone", "First Name", "Last Name", "Country", "Zip"];
  const escapeCsv = (v: string) => v.includes(",") || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v;
  return headers.map(escapeCsv).join(",") + "\n";
}
