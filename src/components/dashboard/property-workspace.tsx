"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useCanEdit } from "@/hooks/use-can-edit";
import { usePhotoUpload } from "@/hooks/use-photo-upload";
import { VideoSection } from "@/components/dashboard/property-video";
import { FLYER_PHOTOS, flyerContent, flyerGaps } from "@/lib/flyer-content";
import { makeSmallCopy } from "@/lib/image-resize";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import {
  MAX_PHOTOS_PER_PROPERTY,
  PROPERTY_STAGES,
  STAGE_BLURBS,
  SOCIAL_OCCASIONS,
  STAGE_LABELS,
  STAGE_SOCIAL_OCCASIONS,
  type PropertyStage,
  type SocialOccasion,
  extraFactsToText,
  nextStage,
  stepsFor,
  textToExtraFacts,
  type PropertyStep,
} from "../../../convex/lib/propertyStages";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Property = Workspace["property"];
type Photo = Workspace["photos"][number];

// Where a step is done. Details live behind the Property info button; the rest are below the checklist.
const SECTION_FOR_TOOL: Record<Exclude<NonNullable<PropertyStep["tool"]>, "details">, { href: string; label: string }> = {
  photos: { href: "#photos", label: "Go to photos" },
  assistant: { href: "#photos", label: "Go to photos" },
  description: { href: "#description", label: "Go to description" },
  video: { href: "#video", label: "Go to the video" },
  flyer: { href: "#flyer", label: "Go to the flyer" },
  social: { href: "#social", label: "Go to the posts" },
};

const price = (n: number) => `$${n.toLocaleString("en-US")}`;

function errorText(error: unknown, fallback: string): string {
  // Convex wraps a thrown message as "... Uncaught Error: <message>\n at ...".
  const message = error instanceof Error ? error.message : "";
  const match = message.match(/Uncaught Error: ([^\n]+)/);
  return match ? match[1].trim() : fallback;
}

/** One property: its stage, the short list for that stage, and the tools that fill it in. */
export function PropertyWorkspace({ id }: { id: Id<"properties"> }) {
  const data = useAuthedQuery(api.properties.get, { id }) as Workspace | null | undefined;
  const canEdit = useCanEdit();
  // The stage being looked at. Nothing picked means the stage the property is in.
  const [picked, setPicked] = useState<PropertyStage | null>(null);
  const [info, setInfo] = useState(false);

  if (data === undefined) {
    return (
      <p role="status" className="mx-auto max-w-4xl text-sm text-muted-foreground">
        Loading property…
      </p>
    );
  }
  if (data === null) {
    return (
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight">Property not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          It may have been removed, or the link is wrong.
        </p>
        <Link href="/dashboard/properties" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">
          Back to properties
        </Link>
      </div>
    );
  }

  const { property } = data;
  const viewing = picked ?? property.stage;
  const facts = [
    property.beds ? `${property.beds} bed` : "",
    property.baths ? `${property.baths} bath` : "",
    property.sqft ? `${property.sqft.toLocaleString("en-US")} sq ft` : "",
    property.listPrice ? price(property.listPrice) : "",
  ].filter(Boolean);
  const posts = STAGE_SOCIAL_OCCASIONS[viewing].length > 0;
  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href="/dashboard/properties"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Properties
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{property.address}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {[property.city, property.state, property.zip].filter(Boolean).join(", ") || "No city yet"}
            {facts.length ? ` · ${facts.join(" · ")}` : ""}
            {data.seller ? (
              <>
                {" · Seller: "}
                <Link href={`/dashboard/contacts/${data.seller._id}`} className="font-medium text-primary hover:underline">
                  {data.seller.name}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <Button type="button" variant="outline" aria-expanded={info} onClick={() => setInfo((open) => !open)}>
          {info ? "Close property info" : "Property info"}
        </Button>
      </div>
      {property.archivedAt ? (
        <p className="mt-3 rounded-md border px-3 py-2 text-sm">
          This property is archived. It is hidden from your list and from Today.
        </p>
      ) : null}

      {info ? (
        <>
          <DetailsSection key={`details-${property._id}`} data={data} canEdit={canEdit} />
          <ArchiveSection property={property} canEdit={canEdit} />
        </>
      ) : null}

      <StageSection
        data={data}
        canEdit={canEdit}
        viewing={viewing}
        onView={(stage) => setPicked(stage === property.stage ? null : stage)}
        onOpenInfo={() => setInfo(true)}
      />

      {/* Each stage shows its own tools and nothing else. */}
      {viewing === "prep" ? (
        <>
          <PhotosSection data={data} canEdit={canEdit} />
          <DescriptionSection
            key={`description-${property._id}-${property.descriptionDraft?.generatedAt ?? 0}`}
            data={data}
            canEdit={canEdit}
          />
        </>
      ) : null}
      {viewing === "marketing" ? <FlyerSection data={data} /> : null}
      {posts ? <SocialSection key={`social-${viewing}`} data={data} canEdit={canEdit} stage={viewing} /> : null}
      {viewing === "marketing" ? <VideoSection data={data} canEdit={canEdit} /> : null}
    </div>
  );
}

// ─── Stage rail and checklist ───────────────────────────────────────

function StageSection({
  data,
  canEdit,
  viewing,
  onView,
  onOpenInfo,
}: {
  data: Workspace;
  canEdit: boolean;
  viewing: PropertyStage;
  onView: (stage: PropertyStage) => void;
  onOpenInfo: () => void;
}) {
  const { property } = data;
  const here = viewing === property.stage;
  const steps = here ? data.steps : stepsFor(property, viewing);
  const progress = { done: steps.filter((step) => step.done).length, total: steps.length };
  const setStage = useMutation(api.properties.setStage);
  const setStepDone = useMutation(api.properties.setStepDone);
  const [busy, setBusy] = useState(false);
  const following = nextStage(property.stage);
  const stageDone = progress.total > 0 && progress.done === progress.total;

  async function moveTo(stage: Property["stage"]) {
    if (stage === property.stage) return;
    setBusy(true);
    try {
      await setStage({ id: property._id, stage });
      onView(stage);
      toast.success(`Moved to ${STAGE_LABELS[stage]}.`);
    } catch (error) {
      toast.error(errorText(error, "The stage could not be changed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function tick(step: PropertyStep, done: boolean) {
    try {
      await setStepDone({ id: property._id, key: step.key, done });
    } catch (error) {
      toast.error(errorText(error, "That step could not be updated. Try again."));
    }
  }

  return (
    <section aria-labelledby="stage-heading" className="mt-8">
      <h2 id="stage-heading" className="sr-only">
        Checklist
      </h2>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="stage-view">Stage</Label>
          <NativeSelect
            id="stage-view"
            className="mt-1.5 min-w-64"
            value={viewing}
            onChange={(e) => onView(e.target.value as PropertyStage)}
          >
            {PROPERTY_STAGES.map((stage, index) => (
              <option key={stage} value={stage}>
                {index + 1}. {STAGE_LABELS[stage]}
                {stage === property.stage ? " (this property is here)" : ""}
              </option>
            ))}
          </NativeSelect>
        </div>
        {!here ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => onView(property.stage)}>
              Back to {STAGE_LABELS[property.stage]}
            </Button>
            {canEdit ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void moveTo(viewing)}>
                Move this property here
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {!here ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          You are looking at {STAGE_LABELS[viewing]}. This property is in {STAGE_LABELS[property.stage]}.
        </p>
      ) : null}

      <div className="mt-5 rounded-xl border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">{STAGE_LABELS[viewing]}</h3>
          <p className="text-sm text-muted-foreground">
            {progress.done} of {progress.total} done
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{STAGE_BLURBS[viewing]}</p>

        <ul className="mt-4 divide-y border-y">
          {steps.map((step) => {
            const section = step.tool && step.tool !== "details" ? SECTION_FOR_TOOL[step.tool] : null;
            return (
              <li key={step.key} className="flex items-start gap-3 py-3">
                {step.manual ? (
                  <Checkbox
                    className="mt-0.5"
                    aria-label={step.label}
                    checked={step.done}
                    disabled={!canEdit}
                    onCheckedChange={(checked) => void tick(step, checked === true)}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      step.done ? "border-primary bg-primary text-primary-foreground" : ""
                    }`}
                  >
                    {step.done ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {step.label}
                    {!step.manual ? (
                      <span className="sr-only">{step.done ? " (done)" : " (not done yet)"}</span>
                    ) : null}
                    {step.comingSoon ? (
                      <span className="ml-2 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                        Tool coming soon
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{step.hint}</p>
                </div>
                {section && !step.done ? (
                  <a href={section.href} className="shrink-0 text-sm font-medium text-primary hover:underline">
                    {section.label}
                  </a>
                ) : null}
                {step.tool === "details" && !step.done ? (
                  <button type="button" onClick={onOpenInfo} className="shrink-0 text-sm font-medium text-primary hover:underline">
                    Open property info
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>

        {here && following && canEdit ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              variant={stageDone ? "default" : "outline"}
              disabled={busy}
              onClick={() => void moveTo(following)}
            >
              Move to {STAGE_LABELS[following]}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Button>
            {!stageDone ? (
              <p className="text-sm text-muted-foreground">
                You can move on before everything is ticked.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ─── Details ────────────────────────────────────────────────────────

const TEXT_FIELDS = ["city", "state", "zip", "propertyType"] as const;
const NUMBER_FIELDS = ["listPrice", "beds", "baths", "sqft", "yearBuilt"] as const;
const NUMBER_LABELS: Record<(typeof NUMBER_FIELDS)[number], string> = {
  listPrice: "Asking price ($)",
  beds: "Beds",
  baths: "Baths",
  sqft: "Square feet",
  yearBuilt: "Year built",
};

function DetailsSection({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property } = data;
  const update = useMutation(api.properties.update);
  const contacts = useAuthedQuery(api.contacts.list, { limit: 500 }) as Doc<"contacts">[] | undefined;
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => ({
    address: property.address,
    city: property.city ?? "",
    state: property.state ?? "",
    zip: property.zip ?? "",
    propertyType: property.propertyType ?? "",
    listPrice: property.listPrice?.toString() ?? "",
    beds: property.beds?.toString() ?? "",
    baths: property.baths?.toString() ?? "",
    sqft: property.sqft?.toString() ?? "",
    yearBuilt: property.yearBuilt?.toString() ?? "",
    sellerContactId: (property.sellerContactId ?? "") as string,
    extraFacts: extraFactsToText(property.extraFacts),
  }));
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form.address.trim()) {
      toast.error("Enter the property address.");
      return;
    }
    type Clearable = (typeof TEXT_FIELDS)[number] | (typeof NUMBER_FIELDS)[number] | "sellerContactId";
    const clearFields: Clearable[] = [];
    const args: Partial<Record<(typeof TEXT_FIELDS)[number], string>> &
      Partial<Record<(typeof NUMBER_FIELDS)[number], number>> = {};
    for (const key of TEXT_FIELDS) {
      const value = form[key].trim();
      if (value) args[key] = value;
      else if (property[key] !== undefined) clearFields.push(key);
    }
    for (const key of NUMBER_FIELDS) {
      const raw = form[key].replace(/[$,\s]/g, "");
      if (!raw) {
        if (property[key] !== undefined) clearFields.push(key);
        continue;
      }
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) {
        toast.error(`${NUMBER_LABELS[key]} needs to be a number.`);
        return;
      }
      args[key] = value;
    }
    const sellerContactId = (form.sellerContactId || undefined) as Id<"contacts"> | undefined;
    if (!sellerContactId && property.sellerContactId) clearFields.push("sellerContactId");

    setSaving(true);
    try {
      await update({
        id: property._id,
        address: form.address,
        ...args,
        sellerContactId,
        extraFacts: textToExtraFacts(form.extraFacts),
        clearFields,
      });
      toast.success("Details saved.");
    } catch (error) {
      toast.error(errorText(error, "The details could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const text = (key: "address" | (typeof TEXT_FIELDS)[number], label: string, max: number) => (
    <div>
      <Label htmlFor={`detail-${key}`}>{label}</Label>
      <Input
        id={`detail-${key}`}
        className="mt-1.5"
        value={form[key]}
        maxLength={max}
        disabled={!canEdit}
        onChange={(e) => set(key)(e.target.value)}
      />
    </div>
  );

  return (
    <section id="details" aria-labelledby="details-heading" className="mt-6 scroll-mt-6">
      <h2 id="details-heading" className="text-base font-semibold">
        Property info
      </h2>
      <form onSubmit={save} className="mt-3 rounded-xl border p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{text("address", "Street address", 300)}</div>
          {text("city", "City", 120)}
          <div className="grid grid-cols-2 gap-4">
            {text("state", "State", 60)}
            {text("zip", "ZIP", 20)}
          </div>
          {NUMBER_FIELDS.map((key) => (
            <div key={key}>
              <Label htmlFor={`detail-${key}`}>{NUMBER_LABELS[key]}</Label>
              <Input
                id={`detail-${key}`}
                className="mt-1.5"
                inputMode="decimal"
                value={form[key]}
                disabled={!canEdit}
                onChange={(e) => set(key)(e.target.value)}
              />
            </div>
          ))}
          {text("propertyType", "Property type", 80)}
          <div className="sm:col-span-2">
            <Label htmlFor="detail-facts">More facts, one per line</Label>
            <Textarea
              id="detail-facts"
              className="mt-1.5 min-h-24"
              placeholder={"Lot size: 0.23 acres\nHOA fee: $120 a month"}
              value={form.extraFacts}
              disabled={!canEdit}
              onChange={(e) => set("extraFacts")(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              The assistant uses these when it drafts the description.
            </p>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="detail-seller">Seller</Label>
            <NativeSelect
              id="detail-seller"
              className="mt-1.5"
              value={form.sellerContactId}
              disabled={!canEdit || contacts === undefined}
              onChange={(e) => set("sellerContactId")(e.target.value)}
            >
              <option value="">No seller linked</option>
              {/* Keep the saved seller selectable while the contact list is still loading. */}
              {data.seller && !contacts?.some((c) => c._id === data.seller?._id) ? (
                <option value={data.seller._id}>{data.seller.name}</option>
              ) : null}
              {contacts?.map((contact) => (
                <option key={contact._id} value={contact._id}>
                  {contact.primaryName}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        {canEdit ? (
          <Button type="submit" className="mt-4" disabled={saving}>
            {saving ? "Saving…" : "Save details"}
          </Button>
        ) : null}
      </form>
    </section>
  );
}

// ─── Photos ─────────────────────────────────────────────────────────

function PhotosSection({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property, photos } = data;
  const uploadPhotos = usePhotoUpload();
  const removePhoto = useMutation(api.properties.removePhoto);
  const reorderPhotos = useMutation(api.properties.reorderPhotos);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const room = MAX_PHOTOS_PER_PROPERTY - photos.length;
  const readPhoto = useAction(api.propertyAssistantActions.readPhoto);
  const [reading, setReading] = useState<string | null>(null);
  const unread = photos.filter((photo) => !photo.reading);

  /** Read every unread photo, one at a time, and stop at the first refusal so no money is wasted. */
  async function readAll() {
    let done = 0;
    let spent = 0;
    try {
      for (const [index, photo] of unread.entries()) {
        setReading(`Reading ${index + 1} of ${unread.length}…`);
        const result = await readPhoto({ photoId: photo._id });
        if (!result.ok) {
          toast.error(result.message);
          break;
        }
        done++;
        spent += result.costUsd;
      }
    } catch (error) {
      toast.error(errorText(error, "The assistant stopped. Try again."));
    } finally {
      setReading(null);
    }
    if (done > 0) {
      toast.success(`${done} ${done === 1 ? "photo" : "photos"} read for $${spent.toFixed(2)}.`);
    }
  }

  async function upload(files: File[]) {
    const result = await uploadPhotos(property._id, files, room, setProgress);
    setProgress(null);
    if (input.current) input.current.value = "";
    if (result.added > 0) toast.success(`${result.added} ${result.added === 1 ? "photo" : "photos"} added.`);
    for (const problem of result.problems) toast.error(problem);
  }

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(errorText(error, fallback));
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, by: -1 | 1) {
    const ids = photos.map((photo) => photo._id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    void run(
      () => reorderPhotos({ propertyId: property._id, orderedIds: ids }),
      "The photo order could not be saved. Try again.",
    );
  }

  // Dragging is the quick way with a mouse; the arrows stay for touch and keyboards.
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  function dropOn(index: number) {
    const from = dragging;
    setDragging(null);
    setDropTarget(null);
    if (from === null || from === index) return;
    const ids = photos.map((photo) => photo._id);
    const [moved] = ids.splice(from, 1);
    ids.splice(index, 0, moved);
    void run(
      () => reorderPhotos({ propertyId: property._id, orderedIds: ids }),
      "The photo order could not be saved. Try again.",
    );
  }

  function remove(photo: Photo) {
    if (!window.confirm("Remove this photo from the property?")) return;
    void run(() => removePhoto({ id: photo._id }), "The photo could not be removed. Try again.");
  }

  return (
    <section id="photos" aria-labelledby="photos-heading" className="mt-10 scroll-mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="photos-heading" className="text-base font-semibold">
          Photos
        </h2>
        <p className="text-sm text-muted-foreground">
          {photos.length} of {MAX_PHOTOS_PER_PROPERTY}. The first photo is the cover.
          {canEdit && photos.length > 1 ? " Drag a photo to move it." : ""}
        </p>
      </div>

      {canEdit ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            ref={input}
            id="photo-files"
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={progress !== null || room <= 0}
            onChange={(e) => void upload(Array.from(e.target.files ?? []))}
          />
          <Button
            type="button"
            variant="outline"
            disabled={progress !== null || room <= 0}
            onClick={() => input.current?.click()}
          >
            {progress ?? "Add photos"}
          </Button>
          <label htmlFor="photo-files" className="text-sm text-muted-foreground">
            JPG or PNG, up to 25 MB each.
          </label>
        </div>
      ) : null}

      {photos.length > 0 ? (
        <div className="mt-4 rounded-xl border p-4">
          <p className="text-sm font-semibold">Have the assistant read the photos</p>
          <p className="mt-1 text-sm text-muted-foreground">
            It writes down exactly what is in each photo, so the description and
            later marketing only claim what a buyer will actually see. You can
            correct anything it gets wrong.
          </p>
          {!data.assistant.configured ? (
            <p className="mt-3 text-sm">The assistant is not connected yet.</p>
          ) : unread.length === 0 ? (
            <p className="mt-3 text-sm">All {photos.length} photos have been read.</p>
          ) : canEdit ? (
            <Button
              type="button"
              className="mt-3"
              disabled={reading !== null || progress !== null}
              onClick={() => void readAll()}
            >
              {reading ??
                `Read ${unread.length} ${unread.length === 1 ? "photo" : "photos"} for about $${data.assistant.readEstimateUsd.toFixed(2)}`}
            </Button>
          ) : null}
          {data.assistant.spentUsd > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Spent on this property so far: ${data.assistant.spentUsd.toFixed(2)} of a $
              {data.assistant.budgetUsd} limit.
            </p>
          ) : null}
        </div>
      ) : null}

      {photos.length === 0 ? (
        <p className="mt-3 border-y px-2 py-6 text-sm text-muted-foreground">
          No photos yet. Upload the photographer&apos;s originals; 8 to 15 good ones is plenty.
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li
              key={photo._id}
              draggable={canEdit && !busy && photos.length > 1}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                setDragging(index);
              }}
              onDragOver={(event) => {
                if (dragging === null) return;
                event.preventDefault();
                setDropTarget(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                dropOn(index);
              }}
              onDragEnd={() => {
                setDragging(null);
                setDropTarget(null);
              }}
              className={`overflow-hidden rounded-lg border ${canEdit && photos.length > 1 ? "cursor-grab" : ""} ${dragging === index ? "opacity-50" : ""} ${dropTarget === index && dragging !== null && dragging !== index ? "ring-2 ring-primary" : ""}`}
            >
              {photo.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo.url}
                  alt={photo.caption ?? photo.reading?.roomType ?? `Photo ${index + 1}`}
                  className="aspect-[4/3] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center bg-muted text-sm text-muted-foreground">
                  Photo unavailable
                </div>
              )}
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <span className="truncate text-xs text-muted-foreground">
                  {index === 0 ? "Cover" : `Photo ${index + 1}`}
                  {photo.reading ? ` · ${photo.reading.roomType}` : ""}
                </span>
                {canEdit ? (
                  <span className="flex shrink-0 items-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move photo ${index + 1} earlier`}
                      disabled={busy || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move photo ${index + 1} later`}
                      disabled={busy || index === photos.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove photo ${index + 1}`}
                      disabled={busy}
                      onClick={() => remove(photo)}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </span>
                ) : null}
              </div>
              {photo.reading ? (
                <PhotoReading key={photo.readingEditedAt ?? photo.reading.readAt} photo={photo} canEdit={canEdit} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What the assistant saw in one photo, and a way to correct it for free. */
function PhotoReading({ photo, canEdit }: { photo: Photo; canEdit: boolean }) {
  const editReading = useMutation(api.properties.editPhotoReading);
  const reading = photo.reading;
  const [roomType, setRoomType] = useState(reading?.roomType ?? "");
  const [scene, setScene] = useState(reading?.sceneDescription ?? "");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await editReading({ id: photo._id, roomType, sceneDescription: scene });
      toast.success("Correction saved.");
    } catch (error) {
      toast.error(errorText(error, "The correction could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  if (!reading) return null;
  return (
    <details className="border-t px-2 py-1.5 text-xs">
      <summary className="cursor-pointer font-medium text-primary">What the assistant saw</summary>
      <form onSubmit={save} className="mt-2 space-y-2">
        <Label htmlFor={`room-${photo._id}`} className="text-xs">
          Room
        </Label>
        <Input
          id={`room-${photo._id}`}
          value={roomType}
          maxLength={120}
          disabled={!canEdit}
          onChange={(e) => setRoomType(e.target.value)}
        />
        <Label htmlFor={`scene-${photo._id}`} className="text-xs">
          What is in the photo
        </Label>
        <Textarea
          id={`scene-${photo._id}`}
          className="min-h-28 text-xs"
          value={scene}
          maxLength={2000}
          disabled={!canEdit}
          onChange={(e) => setScene(e.target.value)}
        />
        {reading.fixedFeatures.length > 0 ? (
          <p className="text-muted-foreground">Built in: {reading.fixedFeatures.join("; ")}</p>
        ) : null}
        {canEdit ? (
          <Button type="submit" size="sm" variant="outline" disabled={saving}>
            {saving ? "Saving…" : "Save correction"}
          </Button>
        ) : null}
      </form>
    </details>
  );
}

// ─── Description ────────────────────────────────────────────────────

function DescriptionSection({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property } = data;
  const saveDescription = useMutation(api.properties.saveDescription);
  const discardDraft = useMutation(api.properties.discardDescriptionDraft);
  const draft = property.descriptionDraft;
  const draftDescription = useAction(api.propertyAssistantActions.draftDescription);
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);

  async function writeDraft() {
    setDrafting(true);
    try {
      const result = await draftDescription({ propertyId: property._id });
      if (result.ok) toast.success(`Draft ready for $${result.costUsd.toFixed(2)}. Review it below.`);
      else toast.error(result.message);
    } catch (error) {
      toast.error(errorText(error, "The assistant stopped. Try again."));
    } finally {
      setDrafting(false);
    }
  }
  const [headline, setHeadline] = useState(property.headline ?? "");
  const [description, setDescription] = useState(property.description ?? "");
  const [points, setPoints] = useState((property.sellingPoints ?? []).join("\n"));

  function copyDraft() {
    if (!draft) return;
    setHeadline(draft.headline);
    setDescription(draft.description);
    setPoints(draft.sellingPoints.join("\n"));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await saveDescription({
        id: property._id,
        headline: headline.trim() || undefined,
        description,
        sellingPoints: points.split("\n").map((line) => line.trim()).filter(Boolean),
      });
      toast.success(description.trim() ? "Description approved and saved." : "Description cleared.");
    } catch (error) {
      toast.error(errorText(error, "The description could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  async function discard() {
    try {
      await discardDraft({ id: property._id });
    } catch (error) {
      toast.error(errorText(error, "The draft could not be discarded. Try again."));
    }
  }

  return (
    <section id="description" aria-labelledby="description-heading" className="mt-10 scroll-mt-6">
      <h2 id="description-heading" className="text-base font-semibold">
        Listing description
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Nothing is used in flyers, posts or emails until you save it here.
      </p>

      {canEdit && data.assistant.configured ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" disabled={drafting} onClick={() => void writeDraft()}>
            {drafting
              ? "Writing a draft…"
              : `${draft ? "Write a new draft" : "Draft with the assistant"} for about $${data.assistant.descriptionEstimateUsd.toFixed(2)}`}
          </Button>
          {data.assistant.unreadPhotos > 0 ? (
            <p className="text-sm text-muted-foreground">
              {data.assistant.unreadPhotos} {data.assistant.unreadPhotos === 1 ? "photo has" : "photos have"} not
              been read yet, so the draft will not know what is in {data.assistant.unreadPhotos === 1 ? "it" : "them"}.
            </p>
          ) : null}
        </div>
      ) : null}

      {draft ? (
        <div className="mt-3 rounded-xl border p-4">
          <p className="text-sm font-semibold">The assistant wrote a draft for you to review</p>
          <p className="mt-2 text-sm font-medium">{draft.headline}</p>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{draft.description}</p>
          {canEdit ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={copyDraft}>
                Copy draft into the editor
              </Button>
              <Button type="button" variant="ghost" onClick={() => void discard()}>
                Discard draft
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={save} className="mt-3 rounded-xl border p-4">
        <Label htmlFor="description-headline">Headline</Label>
        <Input
          id="description-headline"
          className="mt-1.5"
          value={headline}
          maxLength={200}
          disabled={!canEdit}
          onChange={(e) => setHeadline(e.target.value)}
        />
        <Label htmlFor="description-body" className="mt-4 block">
          Description
        </Label>
        <Textarea
          id="description-body"
          className="mt-1.5 min-h-40"
          value={description}
          maxLength={10000}
          disabled={!canEdit}
          onChange={(e) => setDescription(e.target.value)}
        />
        <Label htmlFor="description-points" className="mt-4 block">
          Selling points, one per line
        </Label>
        <Textarea
          id="description-points"
          className="mt-1.5 min-h-24"
          value={points}
          disabled={!canEdit}
          onChange={(e) => setPoints(e.target.value)}
        />
        {canEdit ? (
          <Button type="submit" className="mt-4" disabled={saving}>
            {saving ? "Saving…" : "Approve and save"}
          </Button>
        ) : null}
      </form>
    </section>
  );
}

// ─── Archive ────────────────────────────────────────────────────────

/** A flyer needs JPEG or PNG; photos may be anything, so each is redrawn as a JPEG first. */
async function photoForPdf(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const original = await response.blob();
    const jpeg = (await makeSmallCopy(original, 1600)) ?? (/^image\/(jpeg|png)$/.test(original.type) ? original : null);
    if (!jpeg) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(jpeg);
    });
  } catch {
    return null;
  }
}

function FlyerSection({ data }: { data: Workspace }) {
  const { property, photos, agent } = data;
  const [making, setMaking] = useState(false);
  const gaps = flyerGaps(property, photos.length, agent);

  async function download() {
    setMaking(true);
    try {
      // The first photos in the agent's order: the first is the large one.
      const chosen = photos.slice(0, FLYER_PHOTOS).flatMap((photo) => (photo.url ? [photo.url] : []));
      const images = (await Promise.all(chosen.map(photoForPdf))).filter((image): image is string => image !== null);
      const content = flyerContent(property, agent);
      const { renderFlyer } = await import("@/components/dashboard/property-flyer-pdf");
      const blob = await renderFlyer(content, images);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = content.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      if (images.length < chosen.length) {
        toast.message("The flyer was made, but some photos could not be placed on it.");
      } else {
        toast.success("Flyer downloaded. Open it to print or send.");
      }
    } catch (error) {
      toast.error(errorText(error, "The flyer could not be made. Try again."));
    } finally {
      setMaking(false);
    }
  }

  return (
    <section id="flyer" aria-labelledby="flyer-heading" className="mt-10 scroll-mt-6 border-t pt-6">
      <h2 id="flyer-heading" className="text-lg font-semibold">
        Flyer
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A one-page flyer to print or send, made from the first {FLYER_PHOTOS} photos, the details and the
        approved description. Free, and you can make it again whenever something changes.{" "}
        <Link href="/dashboard/personalize" className="font-medium text-primary hover:underline">
          Change the colour and your contact line
        </Link>
        .
      </p>
      {gaps.length > 0 ? (
        <p role="status" className="mt-2 text-sm">
          It will look better with {gaps.join(", ")}. You can still make it now.
        </p>
      ) : null}
      <Button type="button" className="mt-3" disabled={making} onClick={() => void download()}>
        {making ? "Making the flyer…" : "Download the flyer (PDF)"}
      </Button>
    </section>
  );
}

function SocialSection({ data, canEdit, stage }: { data: Workspace; canEdit: boolean; stage: PropertyStage }) {
  const { property, assistant } = data;
  const draft = useAction(api.propertyAssistantActions.draftSocialPosts);
  // Only the posts that belong to this stage: written here, and shown here.
  const allowed = STAGE_SOCIAL_OCCASIONS[stage];
  const saved = property.socialPosts && allowed.includes(property.socialPosts.occasion) ? property.socialPosts : undefined;
  const [occasion, setOccasion] = useState<SocialOccasion>(saved?.occasion ?? allowed[0]);
  const [note, setNote] = useState(saved?.note ?? "");
  const [working, setWorking] = useState(false);
  const noteHint: Record<SocialOccasion, string> = {
    just_listed: "Anything to mention? (optional)",
    open_house: "Day and time, for example: Saturday 14 June, 1 to 4 pm",
    price_change: "The new price, for example: now $379,000",
    under_contract: "Anything to mention? (optional)",
    sold: "Anything to mention? (optional)",
  };
  const needsNote = occasion === "open_house" || occasion === "price_change";

  async function write() {
    if (needsNote && !note.trim()) {
      toast.error(occasion === "open_house" ? "Type the open house day and time first." : "Type the new price first.");
      return;
    }
    setWorking(true);
    try {
      const result = await draft({ propertyId: property._id, occasion, note: note.trim() || undefined });
      if (result.ok) toast.success(`Posts written for $${result.costUsd.toFixed(2)}. Read them before you post.`);
      else toast.error(result.message);
    } catch (error) {
      toast.error(errorText(error, "The assistant stopped. Try again."));
    } finally {
      setWorking(false);
    }
  }

  async function copy(text: string, name: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${name} post copied. Paste it into ${name}.`);
    } catch {
      toast.error("Could not copy. Select the text and copy it by hand.");
    }
  }

  const posts = saved
    ? ([["Facebook", saved.facebook], ["Instagram", saved.instagram], ["Short post or text", saved.short]] as const)
    : [];

  return (
    <section id="social" aria-labelledby="social-heading" className="mt-10 scroll-mt-6 border-t pt-6">
      <h2 id="social-heading" className="text-lg font-semibold">
        Social posts
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Three posts written from your approved description: Facebook, Instagram and a short one. You copy and post
        them yourself; nothing is posted for you.
        {property.socialPosts && !saved
          ? ` Writing new posts replaces your ${SOCIAL_OCCASIONS[property.socialPosts.occasion].toLowerCase()} posts.`
          : ""}
      </p>
      {!assistant.configured ? (
        <p className="mt-3 text-sm text-muted-foreground">Posts cannot be written until the assistant is connected.</p>
      ) : !property.description?.trim() ? (
        <p role="status" className="mt-3 text-sm">Approve a listing description in Prep first. The posts are written from it.</p>
      ) : canEdit ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-[14rem_1fr]">
          {allowed.length > 1 ? (
            <div>
              <Label htmlFor="social-occasion">What is the post about?</Label>
              <NativeSelect
                id="social-occasion"
                className="mt-1.5"
                value={occasion}
                onChange={(e) => setOccasion(e.target.value as SocialOccasion)}
              >
                {allowed.map((value) => (
                  <option key={value} value={value}>{SOCIAL_OCCASIONS[value]}</option>
                ))}
              </NativeSelect>
            </div>
          ) : (
            <p className="self-end pb-2 text-sm font-medium">{SOCIAL_OCCASIONS[occasion]} posts</p>
          )}
          <div>
            <Label htmlFor="social-note">{needsNote ? "Details" : "Details (optional)"}</Label>
            <Input
              id="social-note"
              className="mt-1.5"
              maxLength={300}
              placeholder={noteHint[occasion]}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Button type="button" disabled={working} onClick={() => void write()}>
              {working
                ? "Writing the posts…"
                : `${saved ? "Write new posts" : "Write the posts"} for about $${assistant.socialEstimateUsd.toFixed(2)}`}
            </Button>
          </div>
        </div>
      ) : null}
      {posts.length > 0 && saved ? (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-muted-foreground">
            {SOCIAL_OCCASIONS[saved.occasion]} posts. Check every fact before you post.
          </p>
          {posts.map(([name, text]) => (
            <div key={name} className="rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{name}</h3>
                <Button type="button" variant="outline" size="sm" onClick={() => void copy(text, name)}>
                  Copy
                </Button>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{text}</p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ArchiveSection({ property, canEdit }: { property: Property; canEdit: boolean }) {
  const setArchived = useMutation(api.properties.setArchived);
  if (!canEdit) return null;
  const archived = Boolean(property.archivedAt);

  async function toggle() {
    try {
      await setArchived({ id: property._id, archived: !archived });
      toast.success(archived ? "Property restored." : "Property archived.");
    } catch (error) {
      toast.error(errorText(error, "That did not work. Try again."));
    }
  }

  return (
    <section className="mt-4">
      <Button type="button" variant="outline" onClick={() => void toggle()}>
        {archived ? "Restore this property" : "Archive this property"}
      </Button>
      {!archived ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Archiving hides it from your list. Nothing is deleted, and you can restore it.
        </p>
      ) : null}
    </section>
  );
}
