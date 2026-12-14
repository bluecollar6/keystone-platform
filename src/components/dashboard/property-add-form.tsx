"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAction, useMutation } from "convex/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { usePhotoUpload } from "@/hooks/use-photo-upload";
import {
  factsFromSavedPage,
  fetchPhotos,
  isSavedPage,
  photosFromSavedPage,
  photoUrlsFromHtml,
  textFromSavedPage,
} from "@/lib/listing-photos";
import { isLink, parseListingLink } from "@/lib/listing-link";
import { sliceForReading } from "@/lib/image-resize";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { readableListingLink, savedPageUrl } from "../../../convex/lib/listingPage";
import { PHOTO_SOURCE_PASTED, PHOTO_SOURCE_SAVED, cleanPhotoSource } from "../../../convex/lib/photoRights";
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
const SAVE_KEYS = ON_MAC ? "⌘S" : "Ctrl+S";
/** Why Add waits on a house brought in from a listing (A4). */
const LISTED_FIRST = "Choose whether this house is already listed first.";

/** Where copied photos came from, for the property's record: the page's own link when known, else the kind of page. */
const sourceOf = (link: string | undefined, kind: string) => (link ? cleanPhotoSource(link) : null) ?? kind;

/**
 * A pasted page is credited to the link pasted before it only when the page names that link's street
 * address. Otherwise it may be another listing's page, and it is kept as "pasted page".
 */
function pastedSource(text: string, link: string | undefined): string {
  const address = link ? parseListingLink(link)?.address : undefined;
  const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const named = address ? squash(address) : "";
  return named && squash(text).includes(named) ? sourceOf(link, PHOTO_SOURCE_PASTED) : PHOTO_SOURCE_PASTED;
}

/** A street address with case, punctuation and the usual short forms evened out, so "3609 Valle Santa Circle" matches "3609 valle santa cir.". */
const SHORT_FORMS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", circle: "cir", drive: "dr", road: "rd", boulevard: "blvd", lane: "ln",
  court: "ct", terrace: "ter", place: "pl", parkway: "pkwy", highway: "hwy", trail: "trl",
  north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw",
};
function looseStreet(street: string): string {
  return street.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean).map((word) => SHORT_FORMS[word] ?? word).join(" ");
}
const looseZip = (zip: string | undefined) => /\d{5}/.exec(zip ?? "")?.[0];

/** A property already in the workspace at this address: same street, and the same ZIP when both have one. */
export function sameHouse(
  form: { address: string; zip: string },
  properties: { _id: string; address: string; zip?: string }[] | undefined,
): { _id: string; address: string } | undefined {
  const street = looseStreet(form.address);
  if (!street || !/\d/.test(street)) return undefined;
  const zip = looseZip(form.zip);
  return properties?.find((p) => {
    if (looseStreet(p.address) !== street) return false;
    const theirs = looseZip(p.zip);
    return !zip || !theirs || zip === theirs;
  });
}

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
/** The boxes the agent's usual values from Personalize can fill, and how the line names them. */
const USUAL_KEYS = ["city", "state", "propertyType"] as const;
type UsualKey = (typeof USUAL_KEYS)[number];
const USUAL_LABELS: Record<UsualKey, string> = { city: "city", state: "state", propertyType: "property type" };
const joinWords = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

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
  // The workspace's properties, archived ones too, to notice a house that is already here.
  const existing = useAuthedQuery(api.properties.list, { includeArchived: true }) as
    | { _id: string; address: string; zip?: string }[]
    | undefined;
  // The agent's usual city, state and property type from Personalize: undefined while loading, null when none is set.
  const usual = useAuthedQuery(api.personalize.newPropertyDefaults, {}) as
    | { city: string; state: string; propertyType: string }
    | null
    | undefined;
  const createProperty = useMutation(api.properties.create);
  const saveDescription = useMutation(api.properties.saveDescription);
  const extractListing = useAction(api.propertyAssistantActions.extractListing);
  const readLink = useAction(api.listingLinkActions.read);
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
  const [copiedPhotos, replaceCopiedPhotos] = useState<File[]>(incoming?.photos ?? []);
  // Copied photos the agent unticked after seeing them. They stay on screen but are not uploaded.
  const [leftOut, setLeftOut] = useState<ReadonlySet<File>>(() => new Set());
  /** New copied photos all start ticked, and the files unticked before are let go. */
  function setCopiedPhotos(photos: File[]) {
    replaceCopiedPhotos(photos);
    setLeftOut(new Set());
  }
  const keptPhotos = copiedPhotos.filter((photo) => !leftOut.has(photo));
  // The upload fills the property with the agent's own photos first, then these, up to the limit.
  const copiedToAdd = keptPhotos.slice(0, Math.max(0, MAX_PHOTOS_PER_PROPERTY - ownPhotos.length));
  // Where the copied photos came from, kept on the property with the agent's tick.
  const [copiedFrom, setCopiedFrom] = useState(() => sourceOf(incoming?.url, PHOTO_SOURCE_PASTED));
  const [rights, setRights] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  // Pictures named in the page the agent pasted, waiting for them to tick the box.
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  // Where those pictures were named: the page's link if known, else "pasted page" or "saved page".
  const [photoUrlsFrom, setPhotoUrlsFrom] = useState(PHOTO_SOURCE_PASTED);
  // True when they came from reading the pasted link, where the agent already ticked that the listing is theirs.
  const [photosViaLink, setPhotosViaLink] = useState(false);
  // True when they came from a saved page's own gallery list: every photo of this home and no other.
  const [photosWhole, setPhotosWhole] = useState(false);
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
      setCopiedFrom(photoUrlsFrom);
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
  // A link to a site we can open for the agent: their tick that the listing is theirs, and how the reading went.
  const [linkMine, setLinkMine] = useState(false);
  const [linkReading, setLinkReading] = useState(false);
  const [linkByHand, setLinkByHand] = useState(false);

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
    setLinkMine(false);
    setLinkByHand(false);
    return true;
  }

  /** The pasted link, opened for the agent: the page's details fill the form and this home's photos come in. Free. */
  async function bringInFromLink() {
    if (!linkHelp || !linkMine) return;
    setLinkReading(true);
    try {
      const result = await readLink({ url: linkHelp.url, ownListing: true });
      if (!result.ok) {
        toast.error(result.message);
        setLinkByHand(true);
        return;
      }
      const facts = result.facts;
      if (facts) {
        setForm((f) => ({ ...f, ...facts }));
        setMissing(EXPECTED.filter(([key]) => !facts[key as keyof typeof facts] && !form[key]).map(([, label]) => label));
        setFilled(true);
        // Their own listing, on a listing site: it is on the market, unless they have already said otherwise.
        setAnswer((now) => (now?.byPerson ? now : { listed: "yes", byPerson: false }));
      }
      const from = sourceOf(linkHelp.url, PHOTO_SOURCE_PASTED);
      setPhotoUrls(result.photoUrls);
      setPhotoUrlsFrom(from);
      setPhotosViaLink(true);
      setPhotosWhole(result.wholeGallery);
      const { photos, skipped } = await fetchPhotos(result.photoUrls, MAX_PHOTO_BYTES);
      setCopiedPhotos(photos);
      setCopiedFrom(from);
      setRights(photos.length > 0);
      const count = `${photos.length} ${photos.length === 1 ? "photo" : "photos"}`;
      if (!facts) {
        // The photos came but the page did not lay its details out; the by-hand steps read those.
        toast.message(`${photos.length > 0 ? `${count} brought in. ` : ""}The details could not be read from the link. Use the steps below for those.`);
        setLinkByHand(true);
        return;
      }
      setLinkHelp(null);
      if (photos.length === 0) toast.message("The details are filled in. The photos could not be copied; add them from your computer below.");
      else if (skipped > 0) toast.message(`The details are filled in and ${count} brought in. ${skipped} could not be copied.`);
      else toast.success(`The details are filled in and ${count} brought in, free. Check each field.`);
    } catch {
      toast.error("The link could not be read. Use the steps below instead.");
      setLinkByHand(true);
    } finally {
      setLinkReading(false);
    }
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
    if (found.length > 0) {
      setPhotoUrls(found);
      // Copied in by hand after pasting a link: credited to that link only if the page names its address.
      setPhotoUrlsFrom(pastedSource(text, linkHelp?.url));
      setPhotosViaLink(false);
      setPhotosWhole(false);
    }
    const clipped = text.slice(0, MAX_IMPORT_TEXT_CHARS);
    setPasted(clipped);
    setLinkHelp(null);
    await fill(clipped);
  }
  const [files, setFiles] = useState<File[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [filling, setFilling] = useState(false);
  const [filled, setFilled] = useState(false);
  // A house brought in from a listing: is it on the market already? Yes starts it at Live. Unanswered, Add waits.
  // `byPerson`: the agent chose it. One the form chose itself (their own listing link) goes when another house comes in.
  const [answer, setAnswer] = useState<{ listed: "yes" | "no"; byPerson: boolean } | null>(null);
  const listed = answer?.listed ?? null;
  /** Another listing filled the form: an answer the form chose itself was about the house before, so it goes. */
  const forgetFormsAnswer = () => setAnswer((now) => (now?.byPerson ? now : null));
  const [saving, setSaving] = useState(false);
  // How many photos are uploading to the new house right now, or null.
  const [uploading, setUploading] = useState<number | null>(null);
  // The house was added but its photos did not all go in, and the page is still open: say so, with the way to them.
  const [stranded, setStranded] = useState<{ id: Id<"properties">; added: number; total: number } | null>(null);
  // Closing the tab during the upload leaves the house without photos, so the browser asks first.
  useEffect(() => {
    if (uploading === null) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);
  const set = (key: keyof Form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  // The property this form created. Once Add is pressed the check is frozen, and it never names this one:
  // the new row is in the live list while its photos upload.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [frozen, setFrozen] = useState<{ match: ReturnType<typeof sameHouse> } | null>(null);
  const already = frozen ? frozen.match : sameHouse(form, existing?.filter((p) => p._id !== createdId));
  // Brought in from a listing and not yet answered: Add waits.
  const unanswered = filled && listed === null;
  // On the market already, without what Live never asks for: said under the question until it is there.
  const notYet = [
    // In the words of its box, "Asking price ($)".
    ...(form.listPrice.trim() ? [] : ["asking price"]),
    ...(ownPhotos.length + copiedToAdd.length > 0 ? [] : ["photos"]),
  ];

  // The usual values fill the boxes that are still empty, once, as soon as they are known, unless a listing
  // has already been brought in. They count as typed first: anything brought in later works on them as on
  // anything the agent typed. `fromUsual` remembers what was put where, for the line that says so.
  const [fromUsual, setFromUsual] = useState<Partial<Record<UsualKey, string>> | null>(null);
  if (usual && fromUsual === null && !filled) {
    const put: Partial<Record<UsualKey, string>> = {};
    for (const key of USUAL_KEYS) if (usual[key] && !form[key].trim()) put[key] = usual[key];
    setFromUsual(put);
    setForm((f) => {
      const next = { ...f };
      for (const key of USUAL_KEYS) if (put[key] && !next[key].trim()) next[key] = put[key];
      return next;
    });
  }
  // The boxes still holding exactly what was put there.
  const stillUsual = USUAL_KEYS.filter((key) => fromUsual?.[key] && form[key] === fromUsual[key]);

  /**
   * A listing page the agent saved from their browser. Unlike a copied page it holds the page's own data, so it
   * can give every photo of the home, and on Zillow the facts too, with nothing for the assistant to read.
   */
  async function readSavedPage(file: File) {
    const html = await file.text();
    const { urls, whole } = photosFromSavedPage(html);
    const facts = factsFromSavedPage(html);
    const text = facts ? "" : textFromSavedPage(html, MAX_IMPORT_TEXT_CHARS);
    if (urls.length === 0 && !facts && text.length < 200) {
      toast.error(
        `No listing was found in ${file.name}. Open the listing, press ${SAVE_KEYS} to save the page, and choose that file. In Safari, save it as "Page Source".`,
      );
      return;
    }
    setPhotoUrls(urls);
    setPhotoUrlsFrom(sourceOf(savedPageUrl(html), PHOTO_SOURCE_SAVED));
    setPhotosViaLink(false);
    setPhotosWhole(whole);
    setCopiedPhotos([]);
    setRights(false);
    setLinkHelp(null);
    const photos = `${urls.length} ${urls.length === 1 ? "photo" : "photos"}`;
    if (facts) {
      setForm((f) => ({ ...f, ...facts }));
      setMissing(EXPECTED.filter(([key]) => !facts[key as keyof typeof facts]).map(([, label]) => label));
      setFilled(true);
      forgetFormsAnswer();
      toast.success(
        urls.length > 0
          ? `Filled in from the saved page for free, and found ${photos}. Tick the box to bring them in.`
          : "Filled in from the saved page for free. No photos were found on it.",
      );
    } else {
      setPasted(text);
      toast.message(
        urls.length > 0
          ? `Found ${photos} on the saved page. Click "Fill in the form" to read its details.`
          : `Click "Fill in the form" to read the saved page's details. No photos were found on it.`,
      );
    }
  }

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
      forgetFormsAnswer();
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
    if (copiedToAdd.length > 0 && !rights) {
      toast.error("Tick the box to confirm you may use the photos from the listing, or remove them.");
      return;
    }
    if (unanswered) {
      toast.error(LISTED_FIRST);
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
    setFrozen({ match: already });
    setSaving(true);
    const photos = [...ownPhotos, ...copiedToAdd];
    let made: Id<"properties"> | null = null;
    let added = 0;
    try {
      const extraFacts = textToExtraFacts(form.extraFacts);
      // The agent's tick is kept on the property as a record, with where the photos came from.
      const photoRights = copiedToAdd.length > 0 && rights ? { source: copiedFrom } : undefined;
      const id = await createProperty({
        ...args,
        ...(extraFacts.length ? { extraFacts } : {}),
        ...(photoRights ? { photoRights } : {}),
        // On the market already: it starts at Live. Otherwise at Win the listing, as always.
        ...(filled && listed === "yes" ? { stage: "live" as const } : {}),
      });
      made = id;
      setCreatedId(id);
      if (form.description.trim()) {
        await saveDescription({
          id,
          headline: form.headline.trim() || undefined,
          description: form.description,
          sellingPoints: form.sellingPoints.split("\n").map((line) => line.trim()).filter(Boolean),
        });
      }
      if (photos.length > 0) {
        // The house is already in the list; leaving now would leave it without photos, so say so and guard the tab.
        setUploading(photos.length);
        let result: Awaited<ReturnType<typeof uploadPhotos>>;
        try {
          result = await uploadPhotos(id, photos, MAX_PHOTOS_PER_PROPERTY, setProgress);
        } finally {
          setUploading(null);
        }
        for (const problem of result.problems) toast.error(problem);
        added = result.added;
        if (added === 0) {
          setStranded({ id, added: 0, total: photos.length });
          setProgress(null);
          return;
        }
        toast.success(
          added < photos.length
            ? `Property added with ${added} of ${photos.length} photos.`
            : `Property added with ${added} ${added === 1 ? "photo" : "photos"}.`,
        );
      } else {
        toast.success("Property added.");
      }
      // With photos, the property opens on them (whatever its stage), so the agent sees what came in.
      router.push(`/dashboard/properties/${id}${added > 0 ? "?show=photos" : ""}`);
    } catch {
      if (made) {
        // The house was added before the step that failed: say so, rather than inviting a second copy.
        setStranded({ id: made, added, total: photos.length });
        setProgress(null);
        return;
      }
      toast.error("The property could not be added. Try again.");
      setFrozen(null);
      setSaving(false);
    }
  }

  const field = (key: keyof Form, label: string, max?: number, required = false) => (
    <div>
      <Label htmlFor={`new-${key}`}>{label}</Label>
      <Input
        id={`new-${key}`}
        className="mt-2"
        value={form[key]}
        maxLength={max}
        required={required}
        onChange={(e) => set(key)(e.target.value)}
      />
    </div>
  );

  return (
    <div className="mt-10 max-w-3xl rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-9">
      {notice ? (
        <p role="status" className="mb-6 rounded-lg border-l-2 border-gold bg-gold-wash/50 px-4 py-3 text-sm leading-6">
          {notice}
        </p>
      ) : null}
      {incoming ? (
        <p role="status" className="mb-6 rounded-lg border-l-2 border-gold bg-gold-wash/50 px-4 py-3 text-sm leading-6">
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
        <section aria-labelledby="import-heading" className="border-b pb-9">
          <p aria-hidden="true" className="eyebrow">Bring a listing in</p>
          <h2 id="import-heading" className="mt-3 text-2xl">
            Already listed somewhere? Paste it in
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Paste the listing&rsquo;s link in the box below. For your own listing on Zillow, the link alone
            brings in the details and every photo, free. Other ways: copy the whole listing page and paste it in,
            choose the page saved from your browser ({SAVE_KEYS}), or a PDF of the MLS sheet or screenshots.
            Nothing is saved until you add it.
          </p>
          {linkHelp ? (
            <div role="status" className="mt-5 rounded-lg border border-gold/50 bg-gold-wash/40 p-4 text-sm leading-6 sm:p-5">
              {readableListingLink(linkHelp.url) ? (
                <div className={linkByHand ? "mb-4 border-b border-gold/30 pb-4" : ""}>
                  <p className="font-semibold">
                    {linkHelp.gotAddress ? `The address is filled in from your ${linkHelp.site} link. ` : ""}
                    Is this your own listing? Then the details and every photo can come in from the link, free.
                  </p>
                  <label className="mt-3 flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0"
                      checked={linkMine}
                      disabled={linkReading}
                      onChange={(e) => setLinkMine(e.target.checked)}
                    />
                    This is my own listing and I have the right to use its photos.
                  </label>
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!linkMine || linkReading}
                      aria-describedby={linkMine ? undefined : "link-tick-first"}
                      onClick={() => void bringInFromLink()}
                    >
                      {linkReading ? "Bringing the listing in…" : "Bring in the details and photos"}
                    </Button>
                    {!linkMine ? (
                      <span id="link-tick-first" className="text-muted-foreground">
                        Tick the box first.
                      </span>
                    ) : null}
                    {!linkByHand ? (
                      <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setLinkByHand(true)}>
                        Or copy the page in yourself
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {linkByHand || !readableListingLink(linkHelp.url) ? (
              <>
              <p className="font-semibold">
                {linkHelp.gotAddress
                  ? `The address is filled in from your ${linkHelp.site} link. Three quick steps get the price, details and photos.`
                  : "Three quick steps bring this listing in."}
              </p>
              <p className="mt-1 text-muted-foreground">
                {readableListingLink(linkHelp.url)
                  ? "This way the listing comes from your own screen."
                  : `A link on its own only gives the address: ${linkHelp.site} does not let other services open its pages, so the listing has to come from your own screen.`}
              </p>
              <ol className="mt-3 list-decimal space-y-2.5 pl-5 marker:text-gold-deep">
                <li>
                  <a
                    href={linkHelp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline underline-offset-4"
                  >
                    Open the listing
                  </a>{" "}
                  (it opens in a new tab).
                </li>
                <li>
                  On that page press <kbd className="rounded border border-input bg-paper px-1.5 py-0.5 font-sans text-xs">{COPY_KEYS}</kbd> to select everything and
                  copy it.
                </li>
                <li>
                  Come back to this tab and click{" "}
                  <Button type="button" size="sm" variant="outline" disabled={filling} onClick={() => void pasteAndFill()}>
                    {filling ? "Reading the listing…" : `Paste and fill in for about $${status.importEstimateUsd.toFixed(2)}`}
                  </Button>
                </li>
              </ol>
              <p className="mt-4">
                <span className="font-semibold">Want every photo?</span> Copying only brings the pictures showing on
                screen. Instead, on the listing page press <kbd className="rounded border border-input bg-paper px-1.5 py-0.5 font-sans text-xs">{SAVE_KEYS}</kbd> to
                save the page, then choose that file under &ldquo;Or the saved listing page&rdquo; below. On Zillow
                that also fills in the details for free.
              </p>
              </>
              ) : null}
            </div>
          ) : null}
          {already ? <AlreadyHere house={already} announce className="mt-5" /> : null}
          <Label htmlFor="import-text" className="mt-6 block">
            Listing text
          </Label>
          <Textarea
            id="import-text"
            className="mt-2 max-h-60 min-h-28"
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
              if (found.length > 0) {
                setPhotoUrls(found);
                setPhotoUrlsFrom(pastedSource(e.clipboardData?.getData("text/plain") ?? "", linkHelp?.url));
                setPhotosViaLink(false);
                setPhotosWhole(false);
              }
              if (images.length === 0) return;
              e.preventDefault();
              setFiles((current) => [...current, ...images].slice(0, MAX_IMPORT_FILES));
            }}
          />
          {photoUrls.length > 0 && !photosViaLink ? (
            <label className="mt-3 flex items-start gap-2.5 text-sm leading-6">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0"
                disabled={copying}
                checked={rights && (copying || copiedPhotos.length > 0)}
                onChange={(e) => void copyPastedPhotos(e.target.checked)}
              />
              <span>
                {copying
                  ? "Copying the photos…"
                  : photosWhole
                    ? `Also bring in all ${photoUrls.length} ${photoUrls.length === 1 ? "photo" : "photos"} of this home. It is my own listing and I have the right to use them.`
                    : `Also bring in the ${photoUrls.length} ${photoUrls.length === 1 ? "photo" : "photos"} from this listing. It is my own listing and I have the right to use them.`}
              </span>
            </label>
          ) : null}
          {photoUrls.length > 0 && !photosViaLink && !photosWhole ? (
            <p className="mt-1 pl-[1.625rem] text-sm leading-6 text-muted-foreground">
              These are the pictures that were showing on the page, so some may be of other homes and some of this
              home may be missing. For every photo of this home and nothing else, open the listing, press{" "}
              <kbd className="rounded border border-input bg-paper px-1.5 py-0.5 font-sans text-xs">{SAVE_KEYS}</kbd> to save the page, and choose the saved file below.
            </p>
          ) : null}
          <Label htmlFor="import-file" className="mt-6 block">
            Or the saved listing page, a PDF or screenshots
          </Label>
          <input
            ref={fileInput}
            id="import-file"
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,image/webp,text/html,.html,.htm,.webarchive"
            className="mt-2 block w-full text-sm text-muted-foreground file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-input file:bg-paper file:px-4 file:text-sm file:font-medium file:text-foreground file:transition-colors hover:file:border-gold/60"
            onChange={(e) => {
              // A saved listing page is read here in the browser; PDFs and screenshots wait for the assistant.
              const chosen = Array.from(e.target.files ?? []);
              const page = chosen.find(isSavedPage);
              setFiles(chosen.filter((file) => !isSavedPage(file)).slice(0, MAX_IMPORT_FILES));
              if (page) void readSavedPage(page);
            }}
          />
          {files.length > 0 ? (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {files.length === 1 ? files[0].name : `${files.length} files chosen`}.{" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-4 hover:underline"
                onClick={() => {
                  setFiles([]);
                  if (fileInput.current) fileInput.current.value = "";
                }}
              >
                Remove
              </button>
            </p>
          ) : null}
        </section>
      ) : null}

      <form onSubmit={add} aria-label="Add a property" className={status?.configured ? "pt-9" : ""}>
        {filled ? (
          <div role="status" className="mb-6 rounded-lg border-l-2 border-gold bg-gold-wash/50 px-4 py-3 text-sm leading-6">
            <p>
              This was filled in from what you gave it. Check each field,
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
        <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
          <div className="sm:col-span-2">{field("address", "Street address", 300, true)}</div>
          {/* The paid reading sits under the address, in outline, so "Add property" stays the one dark button. */}
          {status?.configured ? (
            <div className="sm:col-span-2">
              <Button type="button" variant="outline" disabled={filling || saving} onClick={() => void fill()}>
                {filling ? "Reading the listing…" : `Fill in the form for about $${status.importEstimateUsd.toFixed(2)}`}
              </Button>
            </div>
          ) : null}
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
        {stillUsual.length > 0 ? (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Your usual {joinWords(stillUsual.map((key) => USUAL_LABELS[key]))} from Personalize{" "}
            {stillUsual.length === 1 ? "is" : "are"} filled in. Change {stillUsual.length === 1 ? "it" : "them"} if this house is
            different.
          </p>
        ) : usual === null ? (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Same city, state and property type most of the time?{" "}
            <Link
              href="/dashboard/personalize?show=usual"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              Set them once in Personalize
            </Link>{" "}
            (it opens in a new tab) and they will be filled in here.
          </p>
        ) : null}
        <div className="mt-5">
          <Label htmlFor="new-facts">More facts, one per line</Label>
          <Textarea
            id="new-facts"
            className="mt-2 min-h-24"
            aria-describedby="new-facts-hint"
            value={form.extraFacts}
            onChange={(e) => set("extraFacts")(e.target.value)}
          />
          {/* An example as a line of its own, never grey text in the box: grey text was taken for a saved value. */}
          <p id="new-facts-hint" className="mt-1.5 text-xs text-muted-foreground">
            For example: Lot size: 0.23 acres, then HOA fee: $120 a month on the next line.
          </p>
        </div>
        {filled || form.description ? (
          <div className="mt-8 space-y-5 border-t pt-8">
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
        <div className="mt-8 border-t pt-8">
          <Label htmlFor="new-photos">Listing photos (optional)</Label>
          <input
            id="new-photos"
            type="file"
            multiple
            accept="image/*"
            className="mt-2 block w-full text-sm text-muted-foreground file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-input file:bg-paper file:px-4 file:text-sm file:font-medium file:text-foreground file:transition-colors hover:file:border-gold/60"
            onChange={(e) => setOwnPhotos(Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS_PER_PROPERTY))}
          />
          {ownPhotos.length > 0 ? (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {ownPhotos.length} of your own {ownPhotos.length === 1 ? "photo" : "photos"} will be added.
            </p>
          ) : null}
        </div>
        {copiedPhotos.length > 0 ? (
          <div className="mt-5 rounded-lg border bg-background/60 p-4">
            <p className="text-sm font-medium">
              {copiedPhotos.length} {copiedPhotos.length === 1 ? "photo" : "photos"} copied from the listing page
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Have better ones from your photographer? Remove these and choose your own above.
            </p>
            <p className="mt-3 text-sm">
              <span aria-live="polite" className="font-medium tabular-nums">
                {copiedToAdd.length < keptPhotos.length
                  ? `${keptPhotos.length} of ${copiedPhotos.length} ticked, but ${copiedToAdd.length === 0 ? "none" : `only ${copiedToAdd.length}`} will be added: a property holds ${MAX_PHOTOS_PER_PROPERTY} photos and your ${ownPhotos.length} own ${ownPhotos.length === 1 ? "photo comes" : "photos come"} first.`
                  : `${keptPhotos.length} of ${copiedPhotos.length} will be added.`}
              </span>{" "}
              <span className="text-muted-foreground">Untick any you do not want.</span>
            </p>
            <ul aria-label="Copied photos" className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
              {copiedPhotos.map((photo, index) => (
                <CopiedPhoto
                  key={`${index}-${photo.name}`}
                  file={photo}
                  number={index + 1}
                  kept={!leftOut.has(photo)}
                  onKeep={(keep) =>
                    setLeftOut((current) => {
                      const next = new Set(current);
                      if (keep) next.delete(photo);
                      else next.add(photo);
                      return next;
                    })
                  }
                />
              ))}
            </ul>
            <label className="mt-3 flex items-start gap-2.5 text-sm leading-6">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
              />
              This is my own listing and I have the right to use these photos.
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                setCopiedPhotos([]);
                setRights(false);
              }}
            >
              Remove the copied photos
            </Button>
          </div>
        ) : null}
        {filled ? (
          // Fixed while the house is being added, or once it is: the answer has gone with it.
          <fieldset aria-describedby="listed-stage" disabled={saving || stranded !== null} className="mt-9 rounded-lg border p-4 sm:p-5">
            <legend className="px-1 text-sm font-medium">Is this house already listed?</legend>
            <div className="mt-1 flex flex-col gap-1 text-sm sm:flex-row sm:gap-6">
              <label className="flex min-h-10 items-center gap-2.5 sm:min-h-0">
                <input
                  type="radio"
                  name="listed"
                  className="size-4 shrink-0"
                  checked={listed === "yes"}
                  onChange={() => setAnswer({ listed: "yes", byPerson: true })}
                />
                Yes, it is on the market
              </label>
              <label className="flex min-h-10 items-center gap-2.5 sm:min-h-0">
                <input
                  type="radio"
                  name="listed"
                  className="size-4 shrink-0"
                  checked={listed === "no"}
                  onChange={() => setAnswer({ listed: "no", byPerson: true })}
                />
                No, not yet
              </label>
            </div>
            <div id="listed-stage" className="mt-3 space-y-1.5 text-sm leading-6 text-muted-foreground">
              {listed === "yes" ? (
                <p>It starts at Live, where you log showings and offers. To write the Just listed post, move it to Marketing on its page.</p>
              ) : listed === "no" ? (
                <p>It starts at Win the listing.</p>
              ) : null}
              {listed === "yes" && notYet.length > 0 ? (
                <p className="font-medium text-foreground">
                  This house has no {notYet.join(" or ")} yet. Add {notYet.length === 1 && notYet[0] === "asking price" ? "it" : "them"} here
                  before you save, or on its page.
                </p>
              ) : null}
            </div>
          </fieldset>
        ) : null}
        {/* The same note by the Add button; read out once, from the top when that is on screen. */}
        {already ? <AlreadyHere house={already} announce={!status?.configured} className="mt-9" /> : null}
        {stranded ? (
          <p role="alert" className="mt-9 rounded-lg bg-error-container px-4 py-3 text-sm leading-6 text-on-error-container">
            The house was added, but without its photos: {stranded.added} of {stranded.total} went in.{" "}
            <Link
              href={`/dashboard/properties/${stranded.id}?show=photos`}
              className="font-medium underline underline-offset-4"
            >
              Open its photos
            </Link>{" "}
            and add them there.
          </p>
        ) : null}
        <div className={`${already || stranded ? "mt-5" : "mt-9"} flex flex-wrap items-center gap-3 border-t pt-7`}>
          {/* Once the house exists, a second press would only make a second copy. */}
          {!stranded ? (
            <Button type="submit" disabled={saving || filling || unanswered} aria-describedby={unanswered ? "listed-first" : undefined}>
              {saving ? (progress ?? "Adding…") : "Add property"}
            </Button>
          ) : null}
          {unanswered && !stranded ? (
            <span id="listed-first" className="text-sm text-muted-foreground">
              {LISTED_FIRST}
            </span>
          ) : null}
          <Button type="button" variant="outline" disabled={saving && !stranded} onClick={onCancel}>
            Cancel
          </Button>
          {uploading !== null ? (
            <p role="status" className="basis-full text-sm text-muted-foreground sm:basis-auto">
              Keep this page open until your {uploading === 1 ? "photo finishes" : `${uploading} photos finish`} uploading.
            </p>
          ) : null}
        </div>
      </form>
    </div>
  );
}

/**
 * One copied photo, small, with a tick to keep it. The picture is read straight from the file in the
 * browser; its address is let go when the photo changes or leaves the screen.
 */
export function CopiedPhoto({ file, number, kept, onKeep }: { file: File; number: number; kept: boolean; onKeep: (keep: boolean) => void }) {
  const picture = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = picture.current;
    // Browsers without object addresses (and test runners) show the grey box instead.
    if (!img || typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(file);
    img.src = url;
    return () => {
      img.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <li className="overflow-hidden rounded-lg border bg-card focus-within:ring-2 focus-within:ring-ring">
      <label className="block cursor-pointer">
        <span className="relative block aspect-[4/3] w-full bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={picture}
            alt=""
            className={`block size-full object-cover transition-opacity motion-reduce:transition-none ${kept ? "" : "opacity-40"}`}
          />
          {!kept ? (
            <span aria-hidden="true" className="absolute inset-x-1 top-1 rounded-[3px] bg-card/95 px-1 py-0.5 text-center text-[11px] font-medium leading-4 text-foreground shadow-soft">
              Left out
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-1.5 px-1.5 py-1.5">
          <input
            type="checkbox"
            className="size-4 shrink-0"
            aria-label={`Photo ${number}, keep`}
            checked={kept}
            onChange={(e) => onKeep(e.target.checked)}
          />
          <span aria-hidden="true" className="min-w-0 text-xs leading-4 text-muted-foreground">
            Photo {number}
          </span>
        </span>
      </label>
    </li>
  );
}

/** The house is already in Properties: say so, link to it, and still let the agent add it (a relisting). */
function AlreadyHere({ house, announce, className }: { house: { _id: string; address: string }; announce: boolean; className: string }) {
  return (
    <p role={announce ? "status" : undefined} className={`${className} rounded-lg bg-warning-container px-4 py-3 text-sm leading-6 text-warning`}>
      {house.address} is already in your properties.{" "}
      <Link href={`/dashboard/properties/${house._id}`} className="font-medium underline underline-offset-4">
        Open it
      </Link>{" "}
      instead, or add it again if this is a new listing of the same house.
    </p>
  );
}
