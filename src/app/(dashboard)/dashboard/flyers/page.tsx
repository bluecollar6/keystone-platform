"use client";

import { useState } from "react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { FileImage, Download, Share2 } from "lucide-react";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type FlyerTemplate = "standard" | "justListed" | "openHouse" | "justSold";

interface TemplateConfig {
  key: FlyerTemplate;
  name: string;
  description: string;
  accentColor: string;
  badge?: string;
}

const TEMPLATES: TemplateConfig[] = [
  { key: "standard", name: "Standard Flyer", description: "Clean layout with photo grid, property details, and agent branding.", accentColor: "bg-primary" },
  { key: "justListed", name: "Just Listed", description: "Eye-catching design to announce new listings.", accentColor: "bg-success", badge: "JUST LISTED" },
  { key: "openHouse", name: "Open House", description: "Highlight date, time, and address for events.", accentColor: "bg-warning", badge: "OPEN HOUSE" },
  { key: "justSold", name: "Just Sold", description: "Celebrate closings and build credibility.", accentColor: "bg-error", badge: "JUST SOLD" },
];

interface FlyerFormData {
  listingId: string;
  template: FlyerTemplate;
  tagline: string;
  description: string;
  colorScheme: string;
  openHouseDate: string;
  openHouseTime: string;
}

const COLOR_SCHEMES = [
  { name: "Forest", value: "gold", bg: "bg-primary" },
  { name: "Sage", value: "purple", bg: "bg-secondary" },
  { name: "Teal", value: "orange", bg: "bg-tertiary-container" },
  { name: "Green", value: "green", bg: "bg-success" },
  { name: "Blue", value: "blue", bg: "bg-info" },
  { name: "Dark", value: "dark", bg: "bg-inverse-surface" },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function FlyerPreview({ template, formData, listing }: { template: TemplateConfig; formData: FlyerFormData; listing: any }) {
  const colorClass = COLOR_SCHEMES.find((c) => c.value === formData.colorScheme)?.bg ?? template.accentColor;

  return (
    <div className="aspect-[8.5/11] w-full max-w-[380px] overflow-hidden rounded-xl border border-border bg-white shadow-sm">
      {template.badge && (
        <div className={`${colorClass} py-2 text-center text-[10px] font-semibold tracking-normal text-white `}>{template.badge}</div>
      )}
      <div className="relative bg-surface-container-high flex items-center justify-center" style={{ height: "40%" }}>
        {listing ? (
          <div className="text-center">
            <p className="text-xs font-medium text-on-surface-variant">MLS Photo</p>
            <p className="mt-1 text-sm font-medium text-on-surface">{listing.address}</p>
          </div>
        ) : (
          <div className="text-center text-on-surface-variant">
            <FileImage className="mx-auto h-10 w-10" strokeWidth={1} />
            <p className="mt-2 text-xs">Select a listing</p>
          </div>
        )}
        {listing && (
          <div className={`absolute bottom-0 right-0 ${colorClass} px-4 py-2`}>
            <span className="text-lg font-semibold text-white">${listing.price?.toLocaleString() ?? "---"}</span>
          </div>
        )}
      </div>
      {formData.tagline && (
        <div className="px-4 pt-3">
          <p className="text-center font-sans text-sm  text-on-surface-variant">&ldquo;{formData.tagline}&rdquo;</p>
        </div>
      )}
      <div className="px-4 py-3">
        <h2 className="font-sans text-base font-semibold text-on-surface">{listing?.address ?? "123 Example Street"}</h2>
        <p className="text-xs text-on-surface-variant">{listing?.city ?? "City"}, {listing?.state ?? "FL"} {listing?.zip ?? "00000"}</p>
        <div className="mt-2 flex gap-4 text-xs text-on-surface-variant">
          <span>{listing?.beds ?? "3"} Beds</span>
          <span>{listing?.baths ?? "2"} Baths</span>
          <span>{listing?.sqft?.toLocaleString() ?? "1,800"} Sq Ft</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-on-surface-variant line-clamp-3">
          {formData.description || listing?.description || "Beautiful property with modern finishes. Schedule your showing today!"}
        </p>
      </div>
      {formData.template === "openHouse" && (formData.openHouseDate || formData.openHouseTime) && (
        <div className={`mx-4 rounded-lg ${colorClass} px-3 py-2 text-center text-white`}>
          <p className="text-[10px] font-semibold tracking-normal">OPEN HOUSE</p>
          <p className="text-sm font-semibold">
            {formData.openHouseDate && new Date(formData.openHouseDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            {formData.openHouseTime && ` at ${formData.openHouseTime}`}
          </p>
        </div>
      )}
      <div className="mt-auto border-t border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-md bg-surface-container-high" />
          <div>
            <p className="text-xs font-semibold text-on-surface">Agent Name</p>
            <p className="text-xs text-on-surface-variant">(555) 123-4567</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FlyersPage() {
  const [selectedTemplate, setSelectedTemplate] = useState<FlyerTemplate>("standard");
  const [selectedListing, setSelectedListing] = useState<string>("none");
  const [formData, setFormData] = useState<FlyerFormData>({
    listingId: "", template: "standard", tagline: "", description: "", colorScheme: "gold", openHouseDate: "", openHouseTime: "",
  });

  const listings = useAuthedQuery(api.listings.list, {});
  const currentTemplate = TEMPLATES.find((t) => t.key === selectedTemplate) ?? TEMPLATES[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const currentListing = selectedListing !== "none" ? listings?.find((l: any) => l._id === selectedListing) : undefined;

  const handleTemplateSelect = (key: FlyerTemplate) => {
    setSelectedTemplate(key);
    setFormData((prev) => ({ ...prev, template: key }));
  };

  const handleListingSelect = (id: string) => {
    const actualId = id === "none" ? "" : id;
    setSelectedListing(id);
    setFormData((prev) => ({ ...prev, listingId: actualId }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const listing = listings?.find((l: any) => l._id === actualId);
    if (listing?.description) setFormData((prev) => ({ ...prev, description: listing.description }));
  };

  const handleGeneratePdf = () => {
    toast.info("PDF generation coming soon — will use @react-pdf/renderer for print-ready output.");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-12">
      {/* Header */}
      <div>
        <h1 className="text-display-lg">Property Flyers</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Create print-ready flyers for your listings with professional templates.</p>
      </div>

      {/* Template Selection */}
      <div>
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">1. Choose a Template</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TEMPLATES.map((tmpl) => (
            <button key={tmpl.key} type="button" onClick={() => handleTemplateSelect(tmpl.key)}
              aria-pressed={selectedTemplate === tmpl.key}
              className={`rounded-xl border bg-card p-5 text-left transition-colors hover:border-gold/60 ${selectedTemplate === tmpl.key ? "border-primary bg-primary-container/50 ring-1 ring-primary" : "border-border"}`}>
              <div aria-hidden="true" className={`mb-4 h-px w-12 ${tmpl.accentColor}`} />
              <h3 className="font-display text-lg text-foreground">{tmpl.name}</h3>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{tmpl.description}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-12 border-t pt-10 lg:grid-cols-2">
        {/* Form */}
        <div className="space-y-8">
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">2. Select a Listing</p>
            <Select value={selectedListing} onValueChange={(v) => v !== null && handleListingSelect(v)}>
              <SelectTrigger>
                {currentListing
                  ? <span>{currentListing.address} — ${currentListing.price?.toLocaleString()}</span>
                  : <SelectValue placeholder="Choose a listing..." />
                }
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Choose a listing...</SelectItem>
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {listings?.map((listing: any) => (
                  <SelectItem key={listing._id} value={listing._id}>
                    {listing.address} — ${listing.price?.toLocaleString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">3. Customize</p>
            <div>
              <Label className="mb-2 block">Tagline</Label>
              <Input type="text" value={formData.tagline} onChange={(e) => setFormData((p) => ({ ...p, tagline: e.target.value }))} placeholder="Your dream home awaits..." />
            </div>
            <div>
              <Label className="mb-2 block">Description</Label>
              <Textarea value={formData.description} onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))} rows={3} placeholder="Property description..." />
            </div>
            <div>
              <Label className="mb-2 block">Color Scheme</Label>
              <div className="flex gap-2">
                {COLOR_SCHEMES.map((color) => (
                  <button key={color.value} type="button" onClick={() => setFormData((p) => ({ ...p, colorScheme: color.value }))}
                    aria-pressed={formData.colorScheme === color.value}
                    className={`h-9 w-9 rounded-md ${color.bg} ring-1 ring-foreground/10 transition-shadow ${formData.colorScheme === color.value ? "ring-2 ring-gold ring-offset-2 ring-offset-background" : ""}`} title={color.name} />
                ))}
              </div>
            </div>

            {selectedTemplate === "openHouse" && (
              <div className="space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Open House Details</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="mb-2 block">Date</Label>
                    <Input type="date" value={formData.openHouseDate} onChange={(e) => setFormData((p) => ({ ...p, openHouseDate: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="mb-2 block">Time</Label>
                    <Input type="text" value={formData.openHouseTime} onChange={(e) => setFormData((p) => ({ ...p, openHouseTime: e.target.value }))} placeholder="1:00 PM - 4:00 PM" />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 border-t pt-6">
            <Button onClick={handleGeneratePdf}>
              <Download className="h-4 w-4" strokeWidth={1.5} /> Download PDF
            </Button>
            <Button variant="ghost" disabled>
              <Share2 className="h-4 w-4" strokeWidth={1.5} /> Share Link
            </Button>
          </div>
        </div>

        {/* Preview */}
        <div>
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Preview</p>
          <div className="flex justify-center">
            <FlyerPreview template={currentTemplate} formData={formData} listing={currentListing} />
          </div>
        </div>
      </div>
    </div>
  );
}
