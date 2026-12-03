"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useAction, useMutation } from "convex/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { sliceForReading } from "@/lib/image-resize";
import { api } from "../../../convex/_generated/api";
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_FILES,
  MAX_IMPORT_TEXT_CHARS,
  extraFactsToText,
  textToExtraFacts,
} from "../../../convex/lib/propertyStages";

const EMPTY = {
  address: "", city: "", state: "", zip: "", propertyType: "",
  listPrice: "", beds: "", baths: "", sqft: "", yearBuilt: "",
  headline: "", description: "", sellingPoints: "", extraFacts: "",
};
type Form = typeof EMPTY;

const NUMBERS = [
  ["listPrice", "Asking price ($)"],
  ["beds", "Beds"],
  ["baths", "Baths"],
  ["sqft", "Square feet"],
  ["yearBuilt", "Year built"],
] as const;

/** The fields worth telling the agent about when a listing did not state them. */
const EXPECTED: [keyof Form, string][] = [
  ["address", "street address"], ["city", "city"], ["listPrice", "asking price"], ["beds", "beds"],
  ["baths", "baths"], ["sqft", "square feet"], ["yearBuilt", "year built"], ["description", "description"],
];

/**
 * Add a property by typing, or by pasting a listing (or dropping in its PDF or
 * a screenshot) and letting the assistant fill the form in. Either way the
 * agent sees every field before anything is saved.
 */
export function PropertyAddForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const status = useAuthedQuery(api.properties.assistantStatus, {}) as
    | { configured: boolean; importEstimateUsd: number }
    | undefined;
  const createProperty = useMutation(api.properties.create);
  const saveDescription = useMutation(api.properties.saveDescription);
  const extractListing = useAction(api.propertyAssistantActions.extractListing);
  const fileInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [pasted, setPasted] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [filling, setFilling] = useState(false);
  const [filled, setFilled] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof Form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function fill() {
    if (!pasted.trim() && files.length === 0) {
      toast.error("Paste the listing text or choose a file first.");
      return;
    }
    if (/^https?:\/\/\S+$/i.test(pasted.trim()) && files.length === 0) {
      toast.error(
        "That is a link, and listing sites do not let Estate Vision open their pages. Open the listing, select everything on the page, copy it and paste it here.",
      );
      return;
    }
    if (pasted.length > MAX_IMPORT_TEXT_CHARS) {
      toast.error("That is too much text. Paste just the listing's details and description.");
      return;
    }
    setFilling(true);
    try {
      const uploads: { data: ArrayBuffer; contentType: string }[] = [];
      for (const file of files) {
        // A long screenshot is cut into readable pieces; PDFs go as they are.
        const room = MAX_IMPORT_FILES - uploads.length;
        if (room <= 0) break;
        const isImage = file.type.startsWith("image/");
        const bodies: Blob[] = isImage ? await sliceForReading(file, room) : [file];
        for (const body of bodies) {
          if (body.size > MAX_IMPORT_FILE_BYTES) {
            toast.error(`${file.name} is larger than 5 MB. Use a smaller PDF or a screenshot.`);
            return;
          }
          uploads.push({ data: await body.arrayBuffer(), contentType: body === file ? file.type : "image/jpeg" });
        }
      }
      const result = await extractListing({
        text: pasted.trim() || undefined,
        files: uploads.length ? uploads : undefined,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const f = result.fields;
      const text = (value: string | number | undefined) => (value === undefined ? "" : String(value));
      setForm({
        address: text(f.address), city: text(f.city), state: text(f.state), zip: text(f.zip),
        propertyType: text(f.propertyType), listPrice: text(f.listPrice), beds: text(f.beds),
        baths: text(f.baths), sqft: text(f.sqft), yearBuilt: text(f.yearBuilt),
        headline: text(f.headline), description: text(f.description),
        sellingPoints: (f.sellingPoints ?? []).join("\n"),
        extraFacts: extraFactsToText(f.extraFacts),
      });
      setMissing(EXPECTED.filter(([key]) => f[key as keyof typeof f] === undefined).map(([, label]) => label));
      setFilled(true);
      toast.success(`Filled in for $${result.costUsd.toFixed(2)}. Check each field before you add it.`);
    } catch {
      toast.error("The assistant stopped. Try again, or type the details in.");
    } finally {
      setFilling(false);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!form.address.trim()) {
      toast.error("Enter the property address.");
      return;
    }
    const args: { address: string } & Partial<Record<"city" | "state" | "zip" | "propertyType", string>> &
      Partial<Record<(typeof NUMBERS)[number][0], number>> = { address: form.address };
    for (const key of ["city", "state", "zip", "propertyType"] as const) {
      if (form[key].trim()) args[key] = form[key].trim();
    }
    for (const [key, label] of NUMBERS) {
      const raw = form[key].replace(/[$,\s]/g, "");
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) {
        toast.error(`${label} needs to be a number.`);
        return;
      }
      args[key] = value;
    }
    setSaving(true);
    try {
      const extraFacts = textToExtraFacts(form.extraFacts);
      const id = await createProperty({ ...args, ...(extraFacts.length ? { extraFacts } : {}) });
      if (form.description.trim()) {
        await saveDescription({
          id,
          headline: form.headline.trim() || undefined,
          description: form.description,
          sellingPoints: form.sellingPoints.split("\n").map((line) => line.trim()).filter(Boolean),
        });
      }
      toast.success("Property added.");
      router.push(`/dashboard/properties/${id}`);
    } catch {
      toast.error("The property could not be added. Try again.");
      setSaving(false);
    }
  }

  const field = (key: keyof Form, label: string, max?: number, required = false) => (
    <div>
      <Label htmlFor={`new-${key}`}>{label}</Label>
      <Input
        id={`new-${key}`}
        className="mt-1.5"
        value={form[key]}
        maxLength={max}
        required={required}
        onChange={(e) => set(key)(e.target.value)}
      />
    </div>
  );

  return (
    <div className="mt-6 rounded-xl border p-4">
      {status?.configured ? (
        <section aria-labelledby="import-heading" className="border-b pb-5">
          <h2 id="import-heading" className="text-base font-semibold">
            Already listed somewhere? Paste it in
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Open the listing (MLS, Zillow, an email), select everything on the page,
            copy it and paste it here. A PDF of the MLS sheet or screenshots work
            too, and you can paste a screenshot straight in. The assistant fills in
            the form below with everything it finds. Nothing is saved until you add it.
          </p>
          <Label htmlFor="import-text" className="mt-3 block">
            Listing text
          </Label>
          <Textarea
            id="import-text"
            className="mt-1.5 max-h-60 min-h-24"
            value={pasted}
            maxLength={MAX_IMPORT_TEXT_CHARS}
            onChange={(e) => setPasted(e.target.value)}
            onPaste={(e) => {
              // A screenshot on the clipboard pastes in as a file instead of text.
              const images = Array.from(e.clipboardData?.files ?? []).filter((item) => item.type.startsWith("image/"));
              if (images.length === 0) return;
              e.preventDefault();
              setFiles((current) => [...current, ...images].slice(0, MAX_IMPORT_FILES));
            }}
          />
          <Label htmlFor="import-file" className="mt-3 block">
            Or a PDF or screenshots
          </Label>
          <input
            ref={fileInput}
            id="import-file"
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, MAX_IMPORT_FILES))}
          />
          {files.length > 0 ? (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {files.length === 1 ? files[0].name : `${files.length} files chosen`}.{" "}
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => {
                  setFiles([]);
                  if (fileInput.current) fileInput.current.value = "";
                }}
              >
                Remove
              </button>
            </p>
          ) : null}
          <Button type="button" className="mt-4" disabled={filling || saving} onClick={() => void fill()}>
            {filling ? "Reading the listing…" : `Fill in the form for about $${status.importEstimateUsd.toFixed(2)}`}
          </Button>
        </section>
      ) : null}

      <form onSubmit={add} aria-label="Add a property" className={status?.configured ? "pt-5" : ""}>
        {filled ? (
          <div role="status" className="mb-4 rounded-md border px-3 py-2 text-sm">
            <p>
              The assistant filled this in from what you gave it. Check each field,
              and fix or clear anything that is wrong.
            </p>
            {missing.length > 0 ? (
              <p className="mt-1 font-medium">
                Not found in what you gave it: {missing.join(", ")}. Type {missing.length === 1 ? "it" : "them"} in,
                or paste more of the listing and fill in again.
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{field("address", "Street address", 300, true)}</div>
          {field("city", "City", 120)}
          <div className="grid grid-cols-2 gap-4">
            {field("state", "State", 60)}
            {field("zip", "ZIP", 20)}
          </div>
          {NUMBERS.map(([key, label]) => (
            <div key={key}>{field(key, label)}</div>
          ))}
          {field("propertyType", "Property type", 80)}
        </div>
        <div className="mt-4">
          <Label htmlFor="new-facts">More facts, one per line</Label>
          <Textarea
            id="new-facts"
            className="mt-1.5 min-h-20"
            placeholder={"Lot size: 0.23 acres\nHOA fee: $120 a month"}
            value={form.extraFacts}
            onChange={(e) => set("extraFacts")(e.target.value)}
          />
        </div>
        {filled || form.description ? (
          <div className="mt-4 space-y-4">
            {field("headline", "Headline", 200)}
            <div>
              <Label htmlFor="new-description">Listing description</Label>
              <Textarea
                id="new-description"
                className="mt-1.5 min-h-32"
                value={form.description}
                maxLength={10000}
                onChange={(e) => set("description")(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="new-points">Selling points, one per line</Label>
              <Textarea
                id="new-points"
                className="mt-1.5 min-h-20"
                value={form.sellingPoints}
                onChange={(e) => set("sellingPoints")(e.target.value)}
              />
            </div>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || filling}>
            {saving ? "Adding…" : "Add property"}
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
