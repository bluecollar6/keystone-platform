"use client";

import { useState } from "react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"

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
  {
    key: "standard",
    name: "Standard Flyer",
    description: "Clean layout with photo grid, property details, and agent branding.",
    accentColor: "bg-blue-600",
  },
  {
    key: "justListed",
    name: "Just Listed",
    description: "Eye-catching design to announce new listings with large hero photo.",
    accentColor: "bg-green-600",
    badge: "JUST LISTED",
  },
  {
    key: "openHouse",
    name: "Open House",
    description: "Highlight date, time, and address prominently for open house events.",
    accentColor: "bg-amber-600",
    badge: "OPEN HOUSE",
  },
  {
    key: "justSold",
    name: "Just Sold",
    description: "Celebrate closings and build credibility with sold announcements.",
    accentColor: "bg-red-600",
    badge: "JUST SOLD",
  },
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
  { name: "Blue", value: "blue", bg: "bg-blue-600" },
  { name: "Green", value: "green", bg: "bg-green-600" },
  { name: "Red", value: "red", bg: "bg-red-600" },
  { name: "Purple", value: "purple", bg: "bg-purple-600" },
  { name: "Amber", value: "amber", bg: "bg-amber-600" },
  { name: "Slate", value: "slate", bg: "bg-slate-700" },
];

function FlyerPreview({
  template,
  formData,
  listing,
}: {
  template: TemplateConfig;
  formData: FlyerFormData;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  listing: any;
}) {
  const colorClass =
    COLOR_SCHEMES.find((c) => c.value === formData.colorScheme)?.bg ??
    template.accentColor;

  return (
    <div className="aspect-[8.5/11] w-full max-w-[400px] overflow-hidden rounded-lg border bg-white shadow-lg">
      {/* Header Badge */}
      {template.badge && (
        <div className={`${colorClass} py-2 text-center text-sm font-bold tracking-widest text-white`}>
          {template.badge}
        </div>
      )}

      {/* Hero Photo Area */}
      <div className="relative bg-muted" style={{ height: "40%" }}>
        <div className="flex h-full items-center justify-center text-muted-foreground">
          {listing ? (
            <div className="text-center">
              <p className="text-xs">Photo from MLS</p>
              <p className="mt-1 text-sm font-medium">{listing.address}</p>
            </div>
          ) : (
            <div className="text-center">
              <svg
                className="mx-auto h-10 w-10 text-muted-foreground/40"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z"
                />
              </svg>
              <p className="mt-2 text-xs">Select a listing to populate</p>
            </div>
          )}
        </div>

        {/* Price overlay */}
        {listing && (
          <div className={`absolute bottom-0 right-0 ${colorClass} px-4 py-2`}>
            <span className="text-lg font-bold text-white">
              ${listing.listPrice?.toLocaleString() ?? "---,---"}
            </span>
          </div>
        )}
      </div>

      {/* Tagline */}
      {formData.tagline && (
        <div className="px-4 pt-3">
          <p className="text-center text-sm font-semibold italic text-gray-700">
            &ldquo;{formData.tagline}&rdquo;
          </p>
        </div>
      )}

      {/* Property Details */}
      <div className="px-4 py-3">
        <h2 className="text-base font-bold text-gray-900">
          {listing?.address ?? "123 Example Street"}
        </h2>
        <p className="text-xs text-gray-500">
          {listing?.city ?? "City"}, {listing?.state ?? "FL"}{" "}
          {listing?.zipCode ?? "00000"}
        </p>

        <div className="mt-2 flex gap-4 text-xs text-gray-600">
          <span>{listing?.bedrooms ?? "3"} Beds</span>
          <span>{listing?.bathrooms ?? "2"} Baths</span>
          <span>{listing?.squareFeet?.toLocaleString() ?? "1,800"} Sq Ft</span>
          {listing?.yearBuilt && <span>Built {listing.yearBuilt}</span>}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-gray-600 line-clamp-3">
          {formData.description ||
            listing?.description ||
            "Beautiful property with modern finishes throughout. Schedule your showing today!"}
        </p>
      </div>

      {/* Open House Info (for open house template) */}
      {formData.template === "openHouse" && (formData.openHouseDate || formData.openHouseTime) && (
        <div className={`mx-4 rounded ${colorClass} px-3 py-2 text-center text-white`}>
          <p className="text-xs font-bold tracking-wide">OPEN HOUSE</p>
          <p className="text-sm font-semibold">
            {formData.openHouseDate && new Date(formData.openHouseDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            {formData.openHouseTime && ` at ${formData.openHouseTime}`}
          </p>
        </div>
      )}

      {/* Agent Branding Footer */}
      <div className="mt-auto border-t px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-muted" />
          <div>
            <p className="text-xs font-bold text-gray-900">Agent Name</p>
            <p className="text-xs text-gray-500">License #12345</p>
            <p className="text-xs text-gray-500">(555) 123-4567</p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-xs font-medium text-gray-700">Brokerage Name</p>
            <p className="text-xs text-gray-400">agent@email.com</p>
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
    listingId: "",
    template: "standard",
    tagline: "",
    description: "",
    colorScheme: "blue",
    openHouseDate: "",
    openHouseTime: "",
  });

  // Fetch org listings to populate dropdown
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
    // Auto-populate description from listing
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const listing = listings?.find((l: any) => l._id === actualId);
    if (listing?.description) {
      setFormData((prev) => ({ ...prev, description: listing.description }));
    }
  };

  const handleGeneratePdf = () => {
    // TODO: Implement PDF generation with @react-pdf/renderer
    // This will render the flyer template to a downloadable PDF in both Letter (8.5x11) and A4 formats.
    // See: https://react-pdf.org/
    toast.info(
      "PDF generation coming soon. This will use @react-pdf/renderer to create a print-ready PDF."
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Property Flyers</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create print-ready flyers for your listings with professional templates.
          </p>
        </div>
      </div>

      {/* Template Selection */}
      <div className="mt-6">
        <h2 className="text-sm font-semibold">1. Choose a Template</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TEMPLATES.map((tmpl) => (
            <Button
              key={tmpl.key}
              variant="ghost"
              onClick={() => handleTemplateSelect(tmpl.key)}
              className={`h-auto rounded-lg border p-4 text-left transition-all hover:shadow-md ${
                selectedTemplate === tmpl.key
                  ? "border-primary ring-2 ring-primary"
                  : "border-border"
              }`}
            >
              <div>
                <div className={`mb-2 h-2 w-12 rounded ${tmpl.accentColor}`} />
                <h3 className="text-sm font-semibold">{tmpl.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{tmpl.description}</p>
              </div>
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Form Panel */}
        <div className="space-y-6">
          {/* Listing Selection */}
          <div>
            <h2 className="text-sm font-semibold">2. Select a Listing</h2>
            <Select value={selectedListing} onValueChange={(v) => v !== null && handleListingSelect(v)}>
              <SelectTrigger className="mt-2 w-full">
                <SelectValue placeholder="-- Choose a listing --" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">-- Choose a listing --</SelectItem>
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {listings?.map((listing: any) => (
                  <SelectItem key={listing._id} value={listing._id}>
                    {listing.address} - ${listing.listPrice?.toLocaleString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {listings !== undefined && listings.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                No listings found. Add listings via MLS sync or manually to use them in flyers.
              </p>
            )}
          </div>

          {/* Customize */}
          <div>
            <h2 className="text-sm font-semibold">3. Customize</h2>
            <div className="mt-3 space-y-4">
              <div>
                <Label className="text-xs text-muted-foreground">Tagline</Label>
                <Input
                  type="text"
                  value={formData.tagline}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tagline: e.target.value }))}
                  placeholder="Your dream home awaits..."
                  className="mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-muted-foreground">Description</Label>
                <Textarea
                  value={formData.description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Property description..."
                  rows={3}
                  className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>

              <div>
                <Label className="text-xs text-muted-foreground">Color Scheme</Label>
                <div className="mt-2 flex gap-2">
                  {COLOR_SCHEMES.map((color) => (
                    <Button
                      key={color.value}
                      variant="ghost"
                      size="icon-sm"
                      onClick={() =>
                        setFormData((prev) => ({ ...prev, colorScheme: color.value }))
                      }
                      className={`h-8 w-8 rounded-full ${color.bg} ${
                        formData.colorScheme === color.value
                          ? "ring-2 ring-offset-2 ring-primary"
                          : ""
                      }`}
                      title={color.name}
                    />
                  ))}
                </div>
              </div>

              {/* Open House specific fields */}
              {selectedTemplate === "openHouse" && (
                <div className="space-y-3 rounded-md border bg-muted/30 p-3">
                  <p className="text-xs font-semibold">Open House Details</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs text-muted-foreground">Date</Label>
                      <Input
                        type="date"
                        value={formData.openHouseDate}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, openHouseDate: e.target.value }))
                        }
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Time</Label>
                      <Input
                        type="text"
                        value={formData.openHouseTime}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, openHouseTime: e.target.value }))
                        }
                        placeholder="1:00 PM - 4:00 PM"
                        className="mt-1"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <Button onClick={handleGeneratePdf}>
              Download PDF
            </Button>
            <Button variant="outline" disabled>
              Share Web Link
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            PDF generation uses @react-pdf/renderer for print-ready output (Letter 8.5&quot;x11&quot; and A4).
            Web sharing link will be hosted on your branded portal.
          </p>
        </div>

        {/* Preview Panel */}
        <div>
          <h2 className="text-sm font-semibold">Preview</h2>
          <div className="mt-3 flex justify-center">
            <FlyerPreview
              template={currentTemplate}
              formData={formData}
              listing={currentListing}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
