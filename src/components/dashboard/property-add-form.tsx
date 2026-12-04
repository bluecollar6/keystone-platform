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
import { usePhotoUpload } from "@/hooks/use-photo-upload";
import { fetchPhotos, photoUrlsFromHtml } from "@/lib/listing-photos";
import { isLink, parseListingLink } from "@/lib/listing-link";
import { sliceForReading } from "@/lib/image-resize";
import { api } from "../../../convex/_generated/api";
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_FILES,
  MAX_IMPORT_TEXT_CHARS,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_PROPERTY,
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

/** A listing already gathered for the form: its text, where it came from, and its photos. */
export type IncomingListing = { text: string; url?: string; photos: File[]; skipped: number };

const ON_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
const COPY_KEYS = ON_MAC ? "⌘A then ⌘C" : "Ctrl+A then Ctrl+C";
const PASTE_KEYS = ON_MAC ? "⌘V" : "Ctrl+V";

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
export function PropertyAddForm({
  onCancel,
  incoming,
  notice,
}: {
  onCancel: () => void;
  /** A listing handed over by the browser button. Remount the form (change its key) when one arrives. */
  incoming?: IncomingListing;
  /** A line shown at the top, for example while waiting for the browser button. */
  notice?: string;
}) {
  const router = useRouter();
  const status = useAuthedQuery(api.properties.assistantStatus, {}) as
    | { configured: boolean; importEstimateUsd: number }
    | undefined;
  const createProperty = useMutation(api.properties.create);
  const saveDescription = useMutation(api.properties.saveDescription);
  const extractListing = useAction(api.propertyAssistantActions.extractListing);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadPhotos = usePhotoUpload();
  const fromLink = incoming?.url ? parseListingLink(incoming.url) : null;
  const [form, setForm] = useState<Form>(() => ({
    ...EMPTY,
    address: fromLink?.address ?? "", city: fromLink?.city ?? "",
    state: fromLink?.state ?? "", zip: fromLink?.zip ?? "",
  }));
  const [pastedText, setPasted] = useState(incoming?.text.slice(0, MAX_IMPORT_TEXT_CHARS) ?? "");
  // Photos the agent chose themselves, and photos copied from a listing page by the browser button.
  const [ownPhotos, setOwnPhotos] = useState<File[]>([]);
  const [copiedPhotos, setCopiedPhotos] = useState<File[]>(incoming?.photos ?? []);
  const [rights, setRights] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  // Pictures named in the page the agent pasted, waiting for them to tick the box.
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [copying, setCopying] = useState(false);

  /** The one tick box: bring the pasted page's photos in, and confirm the right to use them. */
  async function copyPastedPhotos(checked: boolean) {
    if (!checked) {
      setCopiedPhotos([]);
      setRights(false);
      return;
    }
    setRights(true);
    setCopying(true);
    try {
      const { photos, skipped } = await fetchPhotos(photoUrls, MAX_PHOTO_BYTES);
      setCopiedPhotos(photos);
      if (photos.length === 0) {
        setRights(false);
        toast.error("That site would not let the photos be copied. Add them from your computer below.");
      } else if (skipped > 0) {
        toast.message(`${photos.length} photos copied. ${skipped} could not be copied; add them from your computer below.`);
      } else {
        toast.success(`${photos.length} ${photos.length === 1 ? "photo" : "photos"} copied from the listing.`);
      }
    } finally {
      setCopying(false);
    }
  }

  // A pasted link gives only the address. This holds the link so the form can walk the agent through the rest.
  const [linkHelp, setLinkHelp] = useState<{ url: string; site: string; gotAddress: boolean } | null>(null);

  /** A pasted link cannot be opened, but its address can be read for free. Returns true if it was a link. */
  function fillFromLink(text: string): boolean {
    const link = parseListingLink(text);
    if (!link) return false;
    if (link.address) {
      setForm((f) => ({
        ...f, address: link.address ?? "", city: link.city ?? f.city, state: link.state ?? f.state, zip: link.zip ?? f.zip,
      }));
    }
    setLinkHelp({ url: text.trim(), site: link.site, gotAddress: Boolean(link.address) });
    return true;
  }

  /** One click instead of "click in the box and paste": read what the agent copied, then fill in. */
  async function pasteAndFill() {
    let text = "";
    let html = "";
    try {
      for (const item of await navigator.clipboard.read()) {
        if (item.types.includes("text/plain")) text ||= await (await item.getType("text/plain")).text();
        if (item.types.includes("text/html")) html ||= await (await item.getType("text/html")).text();
      }
    } catch {
      try {
        text = await navigator.clipboard.readText();
      } catch {
        toast.error(`Your browser would not share what you copied. Click in the box below and press ${PASTE_KEYS}.`);
        return;
      }
    }
    text = text.trim();
    if (!text || isLink(text) || text.length < 200) {
      toast.error(
        `Nothing from the listing page is copied yet. Open the listing, press ${COPY_KEYS} on that page, then come back and click this again.`,
      );
      return;
    }
    const found = photoUrlsFromHtml(html);
    if (found.length > 0) setPhotoUrls(found);
    const clipped = text.slice(0, MAX_IMPORT_TEXT_CHARS);
    setPasted(clipped);
    setLinkHelp(null);
    await fill(clipped);
  }
  const [files, setFiles] = useState<File[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [filling, setFilling] = useState(false);
  const [filled, setFilled] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof Form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function fill(text?: string) {
    const pasted = text ?? pastedText;
    if (!pasted.trim() && files.length === 0) {
      toast.error("Paste the listing text or choose a file first.");
      return;
    }
    if (isLink(pasted) && files.length === 0) {
      fillFromLink(pasted);
      setPasted("");
      return;
    }
    setLinkHelp(null);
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
    // A link pasted into the address box becomes the address it names, never the address itself.
    if (isLink(form.address)) {
      const named = parseListingLink(form.address)?.address;
      fillFromLink(form.address);
      if (!named) set("address")("");
      return;
    }
    if (copiedPhotos.length > 0 && !rights) {
      toast.error("Tick the box to confirm you may use the photos from the listing, or remove them.");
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
      const photos = [...ownPhotos, ...copiedPhotos];
      if (photos.length > 0) {
        const result = await uploadPhotos(id, photos, MAX_PHOTOS_PER_PROPERTY, setProgress);
        for (const problem of result.problems) toast.error(problem);
        toast.success(`Property added with ${result.added} ${result.added === 1 ? "photo" : "photos"}.`);
      } else {
        toast.success("Property added.");
      }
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
      {notice ? (
        <p role="status" className="mb-4 rounded-md border px-3 py-2 text-sm">
          {notice}
        </p>
      ) : null}
      {incoming ? (
        <p role="status" className="mb-4 rounded-md border px-3 py-2 text-sm">
          Received the listing from your browser
          {incoming.photos.length > 0
            ? ` with ${incoming.photos.length} ${incoming.photos.length === 1 ? "photo" : "photos"}`
            : ""}
          .
          {incoming.skipped > 0
            ? ` ${incoming.skipped} ${incoming.skipped === 1 ? "photo" : "photos"} could not be copied from that site; add ${incoming.skipped === 1 ? "it" : "them"} below from your computer.`
            : ""}
          {status?.configured ? " Click the button below to fill in the details." : ""}
        </p>
      ) : null}
      {status?.configured ? (
        <section aria-labelledby="import-heading" className="border-b pb-5">
          <h2 id="import-heading" className="text-base font-semibold">
            Already listed somewhere? Paste it in
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Open the listing (MLS, Zillow, an email), select everything on the page,
            copy it and paste it here. If the page has photos, a tick box appears to
            bring them in too. A PDF of the MLS sheet or screenshots work
            too, and you can paste a screenshot straight in. The assistant fills in
            the form below with everything it finds. Nothing is saved until you add it.
          </p>
          {linkHelp ? (
            <div role="status" className="mt-3 rounded-md border-2 border-primary p-3 text-sm">
              <p className="font-semibold">
                {linkHelp.gotAddress
                  ? `The address is filled in from your ${linkHelp.site} link. Three quick steps get the price, details and photos.`
                  : "Three quick steps bring this listing in."}
              </p>
              <p className="mt-1 text-muted-foreground">
                A link on its own only gives the address: {linkHelp.site} does not let other services open its pages,
                so the listing has to come from your own screen.
              </p>
              <ol className="mt-2 list-decimal space-y-2 pl-5">
                <li>
                  <a
                    href={linkHelp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline"
                  >
                    Open the listing
                  </a>{" "}
                  (it opens in a new tab).
                </li>
                <li>
                  On that page press <kbd className="rounded border px-1">{COPY_KEYS}</kbd> to select everything and
                  copy it.
                </li>
                <li>
                  Come back to this tab and click{" "}
                  <Button type="button" size="sm" disabled={filling} onClick={() => void pasteAndFill()}>
                    {filling ? "Reading the listing…" : `Paste and fill in for about $${status.importEstimateUsd.toFixed(2)}`}
                  </Button>
                </li>
              </ol>
            </div>
          ) : null}
          <Label htmlFor="import-text" className="mt-3 block">
            Listing text
          </Label>
          <Textarea
            id="import-text"
            className="mt-1.5 max-h-60 min-h-24"
            value={pastedText}
            maxLength={MAX_IMPORT_TEXT_CHARS}
            onChange={(e) => {
              // A link is dealt with the moment it lands, without waiting for a button.
              if (isLink(e.target.value) && fillFromLink(e.target.value)) setPasted("");
              else setPasted(e.target.value);
            }}
            onPaste={(e) => {
              // A screenshot on the clipboard pastes in as a file instead of text.
              const images = Array.from(e.clipboardData?.files ?? []).filter((item) => item.type.startsWith("image/"));
              // A copied web page also names its pictures; remember them for the tick box below.
              const found = photoUrlsFromHtml(e.clipboardData?.getData("text/html") ?? "");
              if (found.length > 0) setPhotoUrls(found);
              if (images.length === 0) return;
              e.preventDefault();
              setFiles((current) => [...current, ...images].slice(0, MAX_IMPORT_FILES));
            }}
          />
          {photoUrls.length > 0 ? (
            <label className="mt-2 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                disabled={copying}
                checked={rights && (copying || copiedPhotos.length > 0)}
                onChange={(e) => void copyPastedPhotos(e.target.checked)}
              />
              <span>
                {copying
                  ? "Copying the photos…"
                  : `Also bring in the ${photoUrls.length} ${photoUrls.length === 1 ? "photo" : "photos"} from this listing. It is my own listing and I have the right to use them.`}
              </span>
            </label>
          ) : null}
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
        <div className="mt-4">
          <Label htmlFor="new-photos">Listing photos (optional)</Label>
          <input
            id="new-photos"
            type="file"
            multiple
            accept="image/*"
            className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
            onChange={(e) => setOwnPhotos(Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS_PER_PROPERTY))}
          />
          {ownPhotos.length > 0 ? (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {ownPhotos.length} of your own {ownPhotos.length === 1 ? "photo" : "photos"} will be added.
            </p>
          ) : null}
        </div>
        {copiedPhotos.length > 0 ? (
          <div className="mt-4 rounded-md border p-3">
            <p className="text-sm font-medium">
              {copiedPhotos.length} {copiedPhotos.length === 1 ? "photo" : "photos"} copied from the listing page
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Have better ones from your photographer? Remove these and choose your own above.
            </p>
            <label className="mt-2 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
              />
              This is my own listing and I have the right to use these photos.
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => {
                setCopiedPhotos([]);
                setRights(false);
              }}
            >
              Remove the copied photos
            </Button>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || filling}>
            {saving ? (progress ?? "Adding…") : "Add property"}
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
