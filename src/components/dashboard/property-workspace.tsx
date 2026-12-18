"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { useUser } from "@clerk/nextjs";
import { ArrowLeft, ArrowRight, Check, Info, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useCanEdit } from "@/hooks/use-can-edit";
import { usePhotoUpload, useUploadProgress } from "@/hooks/use-photo-upload";
import { VideoSection } from "@/components/dashboard/property-video";
import { FlyerEditor } from "@/components/dashboard/property-flyer-editor";
import { PropertyDeleteButton } from "@/components/dashboard/property-delete";
import { SocialSection } from "@/components/dashboard/property-social-posts";
import { ReplaceAllPhotos } from "@/components/dashboard/property-photo-replace";
import { NetSheetSection } from "@/components/dashboard/property-net-sheet";
import { OffersSection } from "@/components/dashboard/property-offers";
import { ShowingsSection } from "@/components/dashboard/property-showings";
import { OpenHouseSection } from "@/components/dashboard/property-open-house";
import { PriceChange, PriceHistory } from "@/components/dashboard/property-price";
import { offerDraftTimes, offerDraftsFor, subscribeOfferDrafts } from "@/lib/offer-drafts";
import { showingDraftTimes, subscribeShowingDrafts } from "@/lib/showing-drafts";
import { netSheetDraftAt } from "@/lib/net-sheet-drafts";
import { openHouseDraftAt, subscribeOpenHouseDrafts } from "@/lib/open-house-drafts";
import { serverRefusal } from "@/lib/server-message";
import { featureOn } from "@/lib/feature-readiness";
import { WalkthroughOrder } from "@/components/dashboard/property-photo-order";
import { ContactSearchPicker, type PickList, type PickedContact } from "@/components/dashboard/contact-search-picker";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  MAX_PHOTOS_PER_PROPERTY,
  PHOTO_STRIP_MAX,
  PROPERTY_STAGES,
  STAGE_BLURBS,
  STAGE_LABELS,
  STAGE_SOCIAL_OCCASIONS,
  extraFactsToText,
  nextStage,
  textToExtraFacts,
  type PropertyStep,
} from "../../../convex/lib/propertyStages";
import { photoSourceLabel } from "../../../convex/lib/photoRights";
import { HOMES_MAX } from "../../../convex/lib/website";

type Workspace = NonNullable<FunctionReturnType<typeof api.properties.get>>;
type Property = Workspace["property"];
type Photo = Workspace["photos"][number];

// Where a step is done. Details live behind the Property info button; the rest are below the checklist.
/** The tools on a property. Each is one button in the row under the checklist, and one is on screen at a time. */
const TOOL_LABELS = {
  photos: "Photos",
  description: "Description",
  video: "Promo video",
  social: "Social posts",
  flyer: "Flyer",
  netSheet: "Net sheet",
  offers: "Offers",
  showings: "Showings",
  openHouse: "Open house",
} as const;
export type PropertyTool = keyof typeof TOOL_LABELS;

/** What each stage offers. A stage only shows what belongs to it. */
const STAGE_TOOLS: Record<Property["stage"], PropertyTool[]> = {
  prospect: ["netSheet"],
  prep: ["photos", "description"],
  marketing: ["video", "social", "flyer"],
  // The posts written for these stages (open house, price change, under contract, sold) are opened from the Content page.
  // Showings first: logging them is most of what Live is.
  live: ["showings", "netSheet", "offers", "openHouse"],
  under_contract: ["netSheet"],
  closed: [],
};

const SECTION_FOR_TOOL: Record<Exclude<NonNullable<PropertyStep["tool"]>, "details">, { tool: PropertyTool; label: string }> = {
  photos: { tool: "photos", label: "Go to photos" },
  assistant: { tool: "photos", label: "Go to photos" },
  description: { tool: "description", label: "Go to description" },
  video: { tool: "video", label: "Go to the video" },
  flyer: { tool: "flyer", label: "Go to the flyer" },
  social: { tool: "social", label: "Go to the posts" },
  showings: { tool: "showings", label: "Go to showings" },
  openHouse: { tool: "openHouse", label: "Go to open house" },
};

const price = (n: number) => `$${n.toLocaleString("en-US")}`;

/** "A", "A and B", "A, B and C". */
const listWords = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/** How long a stage move's toast, and its Undo, stays: as long as a logged call's. */
const UNDO_SHOWN_MS = 10_000;

function errorText(error: unknown, fallback: string): string {
  return serverRefusal(error, fallback);
}

/** One property: its stage, the short list for that stage, and the tools that fill it in. */
/**
 * `show` names a tool to open straight away ("flyer"), which is how the Content page links to one.
 * `forPriceChange` (the price list's link to remake a picture post) starts Social posts on Price change with the
 * picture maker open.
 */
export function PropertyWorkspace({ id, show, forPriceChange = false }: { id: Id<"properties">; show?: string; forPriceChange?: boolean }) {
  const data = useAuthedQuery(api.properties.get, { id }) as Workspace | null | undefined;
  // Whether there are offers, for the stage card's link to them (asked only once the property is known).
  const offerList = useAuthedQuery(api.propertyOffers.list, data ? { propertyId: id } : "skip") as { _id: string }[] | undefined;
  const canEdit = useCanEdit();
  const router = useRouter();
  // Offers with unsaved terms kept in this tab for this person ("new" for one not added yet). Read without waiting
  // for edit rights, which arrive later: arriving decides once.
  const { user } = useUser();
  const draftUser = user ? user.id : null;
  const draftIds = useSyncExternalStore(
    subscribeOfferDrafts,
    () => (draftUser ? offerDraftsFor(draftUser, id).join(",") : ""),
    () => "",
  );
  const offerDraft =
    offerList !== undefined &&
    draftIds.split(",").some((kept) => kept === "new" || offerList.some((offer) => offer._id === kept));
  // The same for showings: only which there are (the section reads the showings themselves).
  const showingIds = useAuthedQuery(api.propertyShowings.ids, data ? { propertyId: id } : "skip") as string[] | undefined;
  const showingList = showingIds?.map((one) => ({ _id: one }));
  const showingDraftIds = useSyncExternalStore(
    subscribeShowingDrafts,
    () => (draftUser ? Object.keys(showingDraftTimes(draftUser, id)).sort().join(",") : ""),
    () => "",
  );
  const showingDraft =
    showingList !== undefined &&
    showingDraftIds.split(",").some((kept) => kept === "new" || showingList.some((one) => one._id === kept));
  // The open house: only whether anyone is on its list (the section reads the list itself), and a visitor half
  // typed in this tab.
  const openHouseVisited = useAuthedQuery(api.openHouseVisits.hasVisits, data ? { propertyId: id } : "skip") as boolean | undefined;
  const openHouseDraft = useSyncExternalStore(
    subscribeOpenHouseDrafts,
    () => (draftUser ? openHouseDraftAt(draftUser, id) !== null : false),
    () => false,
  );
  const [info, setInfo] = useState(false);
  // The tool asked for in the address, the tool the agent picked, and the ones already opened (kept so nothing typed is lost).
  const asked = show && show in TOOL_LABELS ? (show as PropertyTool) : null;
  const [picked, setPicked] = useState<PropertyTool | null>(asked);
  const [opened, setOpened] = useState<PropertyTool[]>([]);
  // A link on this page naming another tool ("Open the seller net sheet") opens it, as arriving with it would.
  const [askedBefore, setAskedBefore] = useState(asked);
  const [arrivedWithDraft, setArrivedWithDraft] = useState(false);
  if (asked !== askedBefore) {
    setAskedBefore(asked);
    if (asked) setPicked(asked);
  }
  // Opened from a link naming a tool: once the property has loaded, the page starts at that tool, not above the checklist.
  const landed = useRef<string | null>(null);
  const followed = useRef(false);
  const loaded = Boolean(data);
  useEffect(() => {
    if (!asked || !loaded || landed.current === asked) return;
    // Arriving with a tool named scrolls to it; so does following a link on this page. Back or Forward within the
    // page does not: the browser puts the page back where it was.
    const first = landed.current === null;
    landed.current = asked;
    if (!first && !followed.current) return;
    followed.current = false;
    document.getElementById("tools")?.scrollIntoView?.({ block: "start" });
  }, [asked, loaded]);

  if (data === undefined) {
    return (
      <p role="status" className="max-w-4xl py-16 text-center text-sm text-muted-foreground">
        Loading property…
      </p>
    );
  }
  if (data === null) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-display-lg">Property not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          It may have been removed, or the link is wrong.
        </p>
        <Link href="/dashboard/properties" className="mt-6 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Back to properties
        </Link>
      </div>
    );
  }

  const { property } = data;
  const viewing = property.stage;
  const facts = [
    property.beds ? `${property.beds} bed` : "",
    property.baths ? `${property.baths} bath` : "",
    property.sqft ? `${property.sqft.toLocaleString("en-US")} sq ft` : "",
    property.listPrice ? price(property.listPrice) : "",
  ].filter(Boolean);
  const posts = STAGE_SOCIAL_OCCASIONS[viewing].length > 0;
  // This stage's tools, plus one opened from the Content page that belongs to another stage.
  const tools = [...STAGE_TOOLS[viewing]];
  const linked = asked && !tools.includes(asked) && (asked !== "social" || posts) ? asked : null;
  // A linked tool shows as it always has: the showings, the net sheet and the offers never join a row with it (the
  // stage card links to them).
  if (linked) {
    for (const added of ["showings", "netSheet", "offers", "openHouse"] as const) if (tools.includes(added)) tools.splice(tools.indexOf(added), 1);
    tools.push(linked);
  }
  // Back, Forward or a reload with unsaved typing in this tab: the tool holding it opens (the newest, if several do).
  if (!arrivedWithDraft && offerList !== undefined && showingList !== undefined && user !== undefined) {
    setArrivedWithDraft(true);
    if (picked === null && !asked && draftUser) {
      const newest = (times: Record<string, number>, list: { _id: string }[]) => {
        const kept = Object.entries(times).filter(([kept]) => kept === "new" || list.some((one) => one._id === kept));
        return kept.length ? Math.max(...kept.map(([, at]) => at)) : null;
      };
      const drafts = [
        ["showings", newest(showingDraftTimes(draftUser, id), showingList)],
        ["netSheet", netSheetDraftAt(draftUser, id)],
        ["offers", newest(offerDraftTimes(draftUser, id), offerList)],
        ["openHouse", openHouseDraftAt(draftUser, id)],
      ] as const;
      const open = drafts
        .filter(([tool, at]) => at !== null && tools.includes(tool))
        .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
      if (open) setPicked(open[0]);
    }
  }
  const showing = picked && tools.includes(picked) ? picked : (tools[0] ?? null);
  const mounted = (tool: PropertyTool) => tools.includes(tool) && (tool === showing || opened.includes(tool));
  const openTool = (tool: PropertyTool, scroll = false) => {
    setPicked(tool);
    setOpened((old) => [...new Set([...old, ...(showing ? [showing] : []), tool])]);
    // From the checklist the tool is further down the page, so the page moves to it.
    if (scroll) window.setTimeout(() => document.getElementById("tools")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 50);
  };
  // Where the tool is on this view, a jump to it (it starts well down the page); elsewhere, the page that shows it.
  const anchor = (tool: "netSheet" | "offers" | "showings" | "openHouse") =>
    tool === "netSheet" ? "net-sheet" : tool === "openHouse" ? "open-house" : tool;
  const toolLink = (tool: "netSheet" | "offers" | "showings" | "openHouse", jump: string, open: string) =>
    tools.includes(tool) ? (
      <a
        href={`#${anchor(tool)}`}
        onClick={(event) => {
          event.preventDefault();
          openTool(tool);
          window.setTimeout(() => {
            const heading = document.getElementById(`${anchor(tool)}-heading`);
            // The row of tools above it, where there is one, stays in sight below the sticky top bar too.
            const target = document.getElementById("tool-row") ?? heading;
            target?.scrollIntoView?.({ behavior: "smooth", block: "start" });
            heading?.focus({ preventScroll: true });
          }, 50);
        }}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {jump}
      </a>
    ) : (
      <Link
        href={`/dashboard/properties/${property._id}?show=${tool}`}
        onClick={() => {
          followed.current = true;
        }}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {open}
      </Link>
    );
  // The net sheet is reachable from every stage; the offers from Live (even while a tool from another stage stands in
  // their place), and from anywhere once there are some.
  const offersLink =
    STAGE_TOOLS[viewing].includes("offers") || (offerList?.length ?? 0) > 0 || offerDraft
      ? offerDraft && canEdit
        ? toolLink("offers", "Offers: you have terms that are not saved yet", "Offers: you have terms that are not saved yet")
        : toolLink("offers", "Offers: lay them side by side for the seller", "Open the offers")
      : null;
  // The showings from Live, and from anywhere once some are logged.
  const showingsLink =
    STAGE_TOOLS[viewing].includes("showings") || (showingList?.length ?? 0) > 0 || showingDraft
      ? showingDraft && canEdit
        ? toolLink("showings", "Showings: you have details that are not saved yet", "Showings: you have details that are not saved yet")
        : toolLink("showings", "Showings: log each one and give the seller an update", "Open the showings")
      : null;
  // The open house from Live, and from anywhere once someone is on its list.
  const openHouseLink =
    STAGE_TOOLS[viewing].includes("openHouse") || openHouseVisited || openHouseDraft
      ? openHouseDraft && canEdit
        ? toolLink("openHouse", "Open house: you have a visitor that is not added yet", "Open house: you have a visitor that is not added yet")
        : toolLink("openHouse", "Open house: who came", "Open house: who came")
      : null;
  const links = [
    showingsLink,
    toolLink("netSheet", "Seller net sheet: what the seller walks away with", "Open the seller net sheet"),
    offersLink,
    openHouseLink,
  ].filter(Boolean);
  const stageLinks = (
    <>
      {links.map((link, at) => (
        <span key={at}>
          {at > 0 ? (
            <span aria-hidden="true" className="mx-2 text-muted-foreground">
              ·
            </span>
          ) : null}
          {link}
        </span>
      ))}
    </>
  );
  return (
    <div className="w-full max-w-4xl">
      <Link
        href="/dashboard/properties"
        className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
        Properties
      </Link>
      <div className="mt-8">
        <div className="min-w-0">
          <p aria-hidden="true" className="eyebrow">Property</p>
          <h1 className="mt-3 text-display-lg">{property.address}</h1>
          <span aria-hidden="true" className="gold-rule rule-draw mt-5" />
          <p className="mt-5 text-[0.9375rem] leading-7 tabular-nums text-muted-foreground">
            {[property.city, property.state, property.zip].filter(Boolean).join(", ") || "No city yet"}
            {facts.length ? ` · ${facts.join(" · ")}` : ""}
            {data.seller ? (
              <>
                {" · Seller: "}
                <Link href={`/dashboard/contacts/${data.seller._id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                  {data.seller.name}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <Button type="button" variant="outline" className="mt-6" aria-expanded={info} onClick={() => setInfo((open) => !open)}>
          <Info aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          {info ? "Close property info" : "Property info"}
        </Button>
        {!info ? (
          <span className="mt-3 block text-sm text-muted-foreground sm:ml-4 sm:mt-0 sm:inline">Address, price, beds and baths, seller, more facts.</span>
        ) : null}
        {/* On Live the description, flyer and posts are not in the row: they open through the address, as from Content. */}
        <PriceChange
          property={property}
          canEdit={canEdit}
          onOpenTool={(tool, forPrice) => {
            router.push(`/dashboard/properties/${property._id}?show=${tool}${forPrice ? "&for=price_change" : ""}`, { scroll: false });
            window.setTimeout(() => document.getElementById("tools")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 50);
          }}
          flyer={{ property, agent: data.agent }}
        />
      </div>
      {property.archivedAt ? (
        <p className="mt-6 rounded-lg bg-warning-container px-4 py-3 text-sm text-warning">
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
        onOpenInfo={() => setInfo(true)}
        infoOpen={info}
        onOpenTool={(tool) => openTool(tool, true)}
        netSheetLink={stageLinks}
      />

      {/* Past Prep the photos are not a tool of the stage: a small strip shows them and opens the photo tool. */}
      {viewing !== "prep" && showing !== "photos" ? (
        <PhotoStrip
          photos={data.photos}
          canEdit={canEdit}
          onOpen={() => {
            router.push(`/dashboard/properties/${property._id}?show=photos`, { scroll: false });
            window.setTimeout(() => document.getElementById("tools")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 50);
          }}
        />
      ) : null}

      {/* Each stage shows its own tools and nothing else, one at a time. */}
      <div id="tools" className="mt-12 scroll-mt-6 empty:hidden">
        {/* Photos opened past Prep stands in for the stage's own tools: a way back to them, named, where no row shows. */}
        {showing === "photos" && viewing !== "prep" && tools.length === 1 ? (
          <p className="pt-4 text-sm">
            <a
              href={`/dashboard/properties/${property._id}`}
              onClick={(event) => {
                event.preventDefault();
                router.push(`/dashboard/properties/${property._id}`, { scroll: false });
              }}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {STAGE_TOOLS[viewing].length
                ? `Back to ${listWords(STAGE_TOOLS[viewing].map((one) => TOOL_LABELS[one]))}`
                : "Close photos"}
            </a>
          </p>
        ) : null}
        {tools.length > 1 ? (
          <div id="tool-row" role="group" aria-label="Tools for this stage" className="flex scroll-mt-24 flex-wrap gap-x-8 gap-y-0 rounded-xl bg-linen px-4 sm:px-6">
            {tools.map((tool) => (
              <button
                key={tool}
                type="button"
                aria-pressed={tool === showing}
                onClick={() => openTool(tool)}
                className={`min-h-11 border-b-2 pt-0.5 text-sm font-medium transition-colors focus-visible:-outline-offset-2 ${
                  tool === showing
                    ? "border-gold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {TOOL_LABELS[tool]}
              </button>
            ))}
          </div>
        ) : null}
        {mounted("photos") ? (
          <div hidden={showing !== "photos"}>
            <PhotosSection data={data} canEdit={canEdit} />
          </div>
        ) : null}
        {mounted("description") ? (
          <div hidden={showing !== "description"}>
            <DescriptionSection
              key={`description-${property._id}-${property.descriptionDraft?.generatedAt ?? 0}`}
              data={data}
              canEdit={canEdit}
            />
          </div>
        ) : null}
        {mounted("video") ? (
          <div hidden={showing !== "video"}>
            <VideoSection data={data} canEdit={canEdit} />
          </div>
        ) : null}
        {mounted("social") && posts ? (
          <div hidden={showing !== "social"}>
            <SocialSection
              key={`social-${viewing}`}
              data={data}
              canEdit={canEdit}
              stage={viewing}
              startOnPriceChange={forPriceChange && asked === "social"}
            />
          </div>
        ) : null}
        {mounted("flyer") ? (
          <div hidden={showing !== "flyer"}>
            <FlyerEditor key={`flyer-${property._id}`} data={data} canEdit={canEdit} />
          </div>
        ) : null}
        {mounted("netSheet") ? (
          <div hidden={showing !== "netSheet"}>
            <NetSheetSection
              key={`net-sheet-${property._id}`}
              property={property}
              sellerName={data.seller?.name}
              agent={data.agent}
              canEdit={canEdit}
            />
          </div>
        ) : null}
        {mounted("showings") ? (
          <div hidden={showing !== "showings"}>
            <ShowingsSection
              key={`showings-${property._id}`}
              property={property}
              agent={data.agent}
              canEdit={canEdit}
            />
          </div>
        ) : null}
        {mounted("offers") ? (
          <div hidden={showing !== "offers"}>
            <OffersSection
              key={`offers-${property._id}`}
              property={property}
              sellerName={data.seller?.name}
              agent={data.agent}
              canEdit={canEdit}
            />
          </div>
        ) : null}
        {mounted("openHouse") ? (
          <div hidden={showing !== "openHouse"}>
            <OpenHouseSection key={`open-house-${property._id}`} property={property} agent={data.agent} canEdit={canEdit} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ─── Stage rail and checklist ───────────────────────────────────────

function StageSection({
  data,
  canEdit,
  onOpenInfo,
  infoOpen,
  onOpenTool,
  netSheetLink,
}: {
  data: Workspace;
  canEdit: boolean;
  onOpenInfo: () => void;
  /** While Property info is open its Save is the page's one primary button, so Move to stays outlined. */
  infoOpen: boolean;
  onOpenTool: (tool: PropertyTool) => void;
  /** Under the stage's description, before its checklist, where the eye lands first: the net sheet and offers links. */
  netSheetLink: React.ReactNode;
}) {
  const { property, steps, progress } = data;
  const viewing = property.stage;
  const setStage = useMutation(api.properties.setStage);
  const undoStage = useMutation(api.properties.undoStage);
  const setStepDone = useMutation(api.properties.setStepDone);
  const [busy, setBusy] = useState(false);
  // Closed is asked first, whichever button asked for it; focus goes back to that button.
  const [askClosed, setAskClosed] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const cancelClosed = useRef<HTMLButtonElement | null>(null);
  // The newest move's toast: a newer move takes it, and its Undo, away.
  const moveToast = useRef<string | number | undefined>(undefined);
  // Set at once, so a second press before the page has drawn the first as busy moves nothing more.
  const moving = useRef(false);
  const following = nextStage(property.stage);
  const stageDone = progress.total > 0 && progress.done === progress.total;

  function moveTo(stage: Property["stage"], button: HTMLElement) {
    if (stage === property.stage) return;
    if (stage !== "closed") return void move(stage);
    opener.current = button;
    setAskClosed(true);
  }

  async function move(stage: Property["stage"]) {
    if (moving.current) return;
    moving.current = true;
    const from = property.stage;
    setBusy(true);
    try {
      const moved = await setStage({ id: property._id, stage });
      // Already there: nothing new is said, and the last move's Undo stays.
      if (!moved) return;
      if (moveToast.current !== undefined) toast.dismiss(moveToast.current);
      moveToast.current = toast.success(`Moved to ${STAGE_LABELS[stage]}.`, {
        duration: UNDO_SHOWN_MS,
        action: { label: "Undo", onClick: () => void undo({ id: property._id, movedAt: moved.movedAt, from, to: stage }) },
      });
    } catch (error) {
      toast.error(errorText(error, "The stage could not be changed. Try again."));
    } finally {
      moving.current = false;
      setBusy(false);
    }
  }

  /** Puts the house back as it was before the move; the server says when it was moved again, or archived, since. */
  async function undo(made: { id: Id<"properties">; movedAt: number; from: Property["stage"]; to: Property["stage"] }) {
    try {
      const answer = await undoStage(made);
      if (answer.ok) {
        const back = `Moved back to ${STAGE_LABELS[made.from]}.`;
        toast.success(answer.websiteFull ? `${back} It is not back on your website: it already shows ${HOMES_MAX} homes.` : back);
      } else {
        toast.error(
          answer.reason === "archived"
            ? "Not moved back: this house was archived."
            : answer.reason === "late"
              ? "Not moved back: that was too long ago. Use the stage row."
              : "Not moved back: this house's stage was changed somewhere else.",
        );
      }
    } catch (error) {
      toast.error(errorText(error, "The house was not moved back."), { action: { label: "Try again", onClick: () => void undo(made) } });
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
    <section aria-labelledby="stage-heading" className="mt-10">
      <h2 id="stage-heading" className="sr-only">
        Stage
      </h2>
      <ol className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-6">
        {PROPERTY_STAGES.map((stage, index) => {
          const current = stage === property.stage;
          return (
            <li key={stage}>
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                disabled={!canEdit || busy}
                onClick={(event) => moveTo(stage, event.currentTarget)}
                // An engraved stepper: the number (and its stop) in the display face over the stage's word, one text run
                // so the name is as it was; the stage you are on sits on a gold wash.
                className={`block min-h-11 w-full rounded-b-md border-t-2 px-2 pb-2.5 pt-3 text-left text-[11px] font-semibold uppercase leading-4 tracking-[0.08em] transition-colors first-letter:mr-0.5 first-letter:font-display first-letter:text-xl first-letter:font-normal first-letter:leading-none first-letter:tracking-normal disabled:cursor-not-allowed ${
                  current
                    ? "border-gold bg-gold-wash/70 text-foreground"
                    : index < PROPERTY_STAGES.indexOf(property.stage)
                      ? "border-primary text-primary hover:border-forest-soft hover:bg-linen/60"
                      : "border-sand text-muted-foreground hover:border-gold-bright hover:bg-linen/60 hover:text-foreground disabled:hover:border-sand disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                }`}
              >
                {index + 1}. {STAGE_LABELS[stage]}
              </button>
            </li>
          );
        })}
      </ol>

      {/* The stage's sheet on letterhead: its name, count and line on a linen head; the steps below with hairlines between. */}
      <div className="mt-8 overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
        <header className="border-b bg-linen px-5 py-5 sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-2xl">{STAGE_LABELS[viewing]}</h3>
          <p className="text-sm tabular-nums text-muted-foreground first-letter:font-display first-letter:text-2xl first-letter:text-foreground">
            {progress.done} of {progress.total} done
          </p>
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">{STAGE_BLURBS[viewing]}</p>
        <p className="mt-3 text-sm empty:hidden">{netSheetLink}</p>
        </header>

        <div className="px-5 pb-5 sm:px-7 sm:pb-7">
        <ul className="divide-y">
          {steps.map((step) => {
            const section = step.tool && step.tool !== "details" ? SECTION_FOR_TOOL[step.tool] : null;
            return (
              <li key={step.key} className="flex flex-wrap items-start gap-x-3.5 gap-y-1 py-4 sm:flex-nowrap">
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
                <div className="min-w-0 flex-1 basis-[calc(100%-2rem)] sm:basis-0">
                  <p className="text-sm font-medium">
                    {step.label}
                    {!step.manual ? (
                      <span className="sr-only">{step.done ? " (done)" : " (not done yet)"}</span>
                    ) : null}
                    {step.comingSoon && !(step.key === "transaction_opened" && featureOn("transactions")) ? (
                      <span className="ml-2 inline-flex h-5 items-center rounded-[14px] bg-muted px-2 align-middle text-[11px] font-medium text-muted-foreground">
                        Tool coming soon
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{step.hint}</p>
                </div>
                {section && !step.done ? (
                  <button type="button" onClick={() => onOpenTool(section.tool)} className="ml-[1.875rem] shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline sm:ml-0">
                    {section.label}
                  </button>
                ) : null}
                {step.tool === "details" && !step.done ? (
                  <button type="button" onClick={onOpenInfo} className="ml-[1.875rem] shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline sm:ml-0">
                    Open property info
                  </button>
                ) : null}
                {/* A house under contract starts its deal here, or opens the one it has (queue #23). */}
                {step.key === "transaction_opened" && featureOn("transactions") && (property.transactionId || canEdit) ? (
                  <Link
                    href={property.transactionId ? `/dashboard/transactions/${property.transactionId}` : `/dashboard/transactions/new?property=${property._id}`}
                    className="ml-[1.875rem] shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline sm:ml-0"
                  >
                    {property.transactionId ? "Open the deal" : "Start the deal"}
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>

        {following && canEdit ? (
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              variant={stageDone && !infoOpen ? "default" : "outline"}
              disabled={busy}
              onClick={(event) => moveTo(following, event.currentTarget)}
            >
              Move to {STAGE_LABELS[following]}
              <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            {!stageDone ? (
              <p className="text-sm text-muted-foreground">
                You can move on before everything is ticked.
              </p>
            ) : null}
          </div>
        ) : null}
        </div>
      </div>

      <AlertDialog open={askClosed} onOpenChange={(open) => (open ? undefined : setAskClosed(false))}>
        <AlertDialogContent initialFocus={cancelClosed} finalFocus={() => (opener.current?.isConnected ? opener.current : true)}>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {property.address} to Closed?</AlertDialogTitle>
            <AlertDialogDescription>
              Closed is for a sale that has gone through.{property.onWebsiteAt !== undefined ? " It comes off your website." : ""}
              {/* Past Live, its open house sign-in has already stopped. */}
              {property.stage === "live" ? " Its open house sign-in page stops working." : ""} You can move it back later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancelClosed}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => {
                setAskClosed(false);
                void move("closed");
              }}
            >
              Move to Closed
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
  const pickList = useAuthedQuery(api.contacts.pickList, {}) as PickList | undefined;
  // A seller found through "Search all your contacts", kept as an option once chosen.
  const [found, setFound] = useState<PickedContact | null>(null);
  const contacts = pickList?.contacts;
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
    <section id="details" aria-labelledby="details-heading" className="mt-10 scroll-mt-6">
      <h2 id="details-heading" className="text-2xl">
        Property info
      </h2>
      <span aria-hidden="true" className="gold-rule mt-3" />
      <form onSubmit={save} className="mt-5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
        <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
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
              aria-describedby="detail-facts-hint"
              value={form.extraFacts}
              disabled={!canEdit}
              onChange={(e) => set("extraFacts")(e.target.value)}
            />
            {/* An example as a line of its own, never grey text in the box: grey text was taken for a saved value. */}
            <p id="detail-facts-hint" className="mt-1.5 text-xs text-muted-foreground">
              For example: Lot size: 0.23 acres, then HOA fee: $120 a month on the next line. The assistant uses these when it drafts the
              description.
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
              {found && found._id !== data.seller?._id && !contacts?.some((c) => c._id === found._id) ? (
                <option value={found._id}>{found.primaryName}</option>
              ) : null}
              {contacts?.map((contact) => (
                <option key={contact._id} value={contact._id}>
                  {contact.primaryName}
                </option>
              ))}
            </NativeSelect>
            {/* Only past the first 500 by name, which is all the list above can offer. */}
            {pickList?.more ? (
              <ContactSearchPicker
                label="Search for the seller"
                returnFocusTo="detail-seller"
                disabled={!canEdit}
                onPick={(contact) => {
                  setFound(contact);
                  set("sellerContactId")(contact._id);
                }}
              />
            ) : null}
          </div>
        </div>
        {canEdit ? (
          <Button type="submit" className="mt-6" disabled={saving}>
            {saving ? "Saving…" : "Save details"}
          </Button>
        ) : null}
      </form>
      {data.photoRights ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {data.photoRights.by} confirmed on{" "}
          {new Date(data.photoRights.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} that
          this is {data.photoRights.byYou ? "your listing and you" : "their listing and they"} may use its photos (from{" "}
          {photoSourceLabel(data.photoRights.source)}).
        </p>
      ) : null}
      <div className="mt-8 border-t pt-6">
        <PriceHistory
          property={property}
          canEdit={canEdit}
          address={[property.address, property.city, [property.state, property.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
          agent={data.agent}
        />
      </div>
    </section>
  );
}

// ─── Photos ─────────────────────────────────────────────────────────

/** How many of the strip's PHOTO_STRIP_MAX show on a phone: one row always, so fewer there. */
const STRIP_PHOTOS_NARROW = 3;

/** The property's photos, kept small, on the stages that have no Photos tool. The link opens the full tool. */
function PhotoStrip({ photos, canEdit, onOpen }: { photos: Photo[]; canEdit: boolean; onOpen: () => void }) {
  const link = (words: string) => (
    <a
      href="?show=photos"
      onClick={(event) => {
        event.preventDefault();
        onOpen();
      }}
      className="text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {words}
    </a>
  );
  if (photos.length === 0) {
    return (
      <section aria-label="This property's photos" className="mt-10 text-sm text-muted-foreground">
        No photos yet.{canEdit ? <> {link("Add photos")}</> : null}
      </section>
    );
  }
  return (
    <section aria-label="This property's photos" className="mt-10 flex items-center gap-4">
      {/* Named apart from the Photos tool itself. */}
      <ul className="flex shrink-0 gap-1.5">
        {photos.slice(0, PHOTO_STRIP_MAX).map((photo, index) => {
          // Named as the Photos tool names it. The small copy where there is one (older photos have none).
          const name = photo.caption ?? photo.reading?.roomType ?? `Photo ${index + 1}`;
          const src = photo.smallUrl ?? photo.url;
          return (
            <li key={photo._id} className={index >= STRIP_PHOTOS_NARROW ? "hidden sm:block" : undefined}>
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element -- a stored file's own address, shown small
                <img src={src} alt={name} loading="lazy" className="h-12 w-12 rounded object-cover" />
              ) : (
                <span role="img" aria-label={name} className="block h-12 w-12 rounded bg-muted" />
              )}
            </li>
          );
        })}
      </ul>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{photos.length === 1 ? "1 photo" : `${photos.length} photos`}</p>
        {link("Open photos")}
      </div>
    </section>
  );
}

function PhotosSection({ data, canEdit }: { data: Workspace; canEdit: boolean }) {
  const { property, photos } = data;
  const uploadPhotos = usePhotoUpload();
  const removePhoto = useMutation(api.properties.removePhoto);
  const reorderPhotos = useMutation(api.properties.reorderPhotos);
  const input = useRef<HTMLInputElement>(null);
  // Kept by the upload itself, so it is still known after this page is left and opened again mid-upload.
  const progress = useUploadProgress(property._id);
  const [busy, setBusy] = useState(false);
  const room = MAX_PHOTOS_PER_PROPERTY - photos.length;
  // Photos come in five at a time while an upload runs, so moving or removing one then would act on a list about to change.
  const held = busy || progress !== null;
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
    const result = await uploadPhotos(property._id, files, room, () => {});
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
        <h2 id="photos-heading" className="text-2xl">
          Photos
        </h2>
        <p className="text-sm tabular-nums text-muted-foreground">
          {photos.length} of {MAX_PHOTOS_PER_PROPERTY}. The first photo is the cover.
          {canEdit && photos.length > 1 ? " Drag a photo to move it." : ""}
        </p>
      </div>
      <span aria-hidden="true" className="gold-rule mt-3" />

      {canEdit ? (
        <div className="mt-5 flex flex-wrap items-center gap-3">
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
          {photos.length > 0 ? <ReplaceAllPhotos data={data} disabled={progress !== null || reading !== null || busy} /> : null}
        </div>
      ) : null}
      {canEdit && progress !== null && photos.length > 0 ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          Moving and removing photos waits until the upload finishes.
        </p>
      ) : null}

      {photos.length > 0 ? (
        <div className="mt-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
          <p className="font-display text-lg">Have the assistant read the photos</p>
          <p className="mt-1.5 max-w-prose text-sm leading-6 text-muted-foreground">
            It writes down exactly what is in each photo, so the description and
            later marketing only claim what a buyer will actually see. You can
            correct anything it gets wrong.
          </p>
          {!data.assistant.configured ? (
            <p className="mt-3 text-sm">The assistant is not connected yet.</p>
          ) : unread.length === 0 ? (
            <p className="mt-3 text-sm">All {photos.length} photos have been read.</p>
          ) : canEdit ? (
            // In outline: a paid step is offered, not pressed on the agent ("Add photos" stays the strong one).
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              disabled={reading !== null || progress !== null}
              onClick={() => void readAll()}
            >
              {reading ??
                `Read ${unread.length} ${unread.length === 1 ? "photo" : "photos"} for about $${data.assistant.readEstimateUsd.toFixed(2)}`}
            </Button>
          ) : null}
          {data.assistant.spentUsd > 0 ? (
            <p className="mt-3 text-xs tabular-nums text-muted-foreground">
              Spent on this property so far: ${data.assistant.spentUsd.toFixed(2)} of a $
              {data.assistant.budgetUsd} limit.
            </p>
          ) : null}
        </div>
      ) : null}
      {canEdit && photos.length > 1 ? <WalkthroughOrder data={data} disabled={progress !== null || reading !== null || busy} /> : null}

      {photos.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-input bg-card/60 px-6 py-12 text-center text-sm text-muted-foreground">
          No photos yet. Upload the photographer&apos;s originals; 8 to 15 good ones is plenty.
        </p>
      ) : (
        <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li
              key={photo._id}
              draggable={canEdit && !held && photos.length > 1}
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
              className={`overflow-hidden rounded-lg border bg-card ${canEdit && photos.length > 1 ? "cursor-grab" : ""} ${dragging === index ? "opacity-50" : ""} ${dropTarget === index && dragging !== null && dragging !== index ? "ring-2 ring-primary" : ""}`}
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
              <div className="flex items-center justify-between gap-1 px-3 py-1.5">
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
                      disabled={held || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move photo ${index + 1} later`}
                      disabled={held || index === photos.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove photo ${index + 1}`}
                      disabled={held}
                      onClick={() => remove(photo)}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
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
    <details className="border-t px-3 py-2 text-xs">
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
      <h2 id="description-heading" className="text-2xl">
        Listing description
      </h2>
      <span aria-hidden="true" className="gold-rule mt-3" />
      <p className="mt-2 text-sm text-muted-foreground">
        Nothing is used in flyers, posts or emails until you save it here.
      </p>

      {canEdit && data.assistant.configured ? (
        <div className="mt-5 flex flex-wrap items-center gap-3">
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
        <div className="mt-6 rounded-xl border border-gold/40 bg-gold-wash/40 p-5 sm:p-7">
          <p className="eyebrow">The assistant wrote a draft for you to review</p>
          <p className="mt-3 font-display text-xl">{draft.headline}</p>
          <p className="mt-2 max-w-prose whitespace-pre-line text-sm leading-6 text-muted-foreground">{draft.description}</p>
          {canEdit ? (
            <div className="mt-5 flex flex-wrap gap-2">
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

      <form onSubmit={save} className="mt-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-7">
        <Label htmlFor="description-headline">Headline</Label>
        <Input
          id="description-headline"
          className="mt-1.5"
          value={headline}
          maxLength={200}
          disabled={!canEdit}
          onChange={(e) => setHeadline(e.target.value)}
        />
        <Label htmlFor="description-body" className="mt-5 block">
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
        <Label htmlFor="description-points" className="mt-5 block">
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
          <Button type="submit" className="mt-6" disabled={saving}>
            {saving ? "Saving…" : "Approve and save"}
          </Button>
        ) : null}
      </form>
    </section>
  );
}

// ─── Archive ────────────────────────────────────────────────────────

function ArchiveSection({ property, canEdit }: { property: Property; canEdit: boolean }) {
  const setArchived = useMutation(api.properties.setArchived);
  const router = useRouter();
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
    <section className="mt-8 border-t pt-6">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void toggle()}>
          {archived ? "Restore this property" : "Archive this property"}
        </Button>
        <PropertyDeleteButton id={property._id} address={property.address} onDeleted={() => router.push("/dashboard/properties")} />
      </div>
      {!archived ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Archiving hides it from your list. Nothing is deleted, and you can restore it.
        </p>
      ) : null}
    </section>
  );
}
