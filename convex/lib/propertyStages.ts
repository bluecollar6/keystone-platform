/**
 * The stages a property moves through, and what each stage asks for.
 *
 * This is the product's answer to "every tool, without the overwhelm": the
 * agent never picks from a menu of twenty tools. They open a property, and the
 * stage it is in decides the short list of things worth doing next.
 *
 * Pure data and pure functions, shared by the server (Today list, progress)
 * and the browser (the stage rail and checklist).
 */

export const PROPERTY_STAGES = [
  "prospect",
  "prep",
  "marketing",
  "live",
  "under_contract",
  "closed",
] as const;

export type PropertyStage = (typeof PROPERTY_STAGES)[number];

export const STAGE_LABELS: Record<PropertyStage, string> = {
  prospect: "Win the listing",
  prep: "Prep",
  marketing: "Marketing",
  live: "Live",
  under_contract: "Under contract",
  closed: "Closed",
};

export const STAGE_BLURBS: Record<PropertyStage, string> = {
  prospect: "Get the seller, the price and the signed agreement.",
  prep: "Get the facts and photos in, then approve the description.",
  marketing: "Build the launch kit before the listing goes public.",
  live: "The listing is public. Run showings and keep the seller informed.",
  under_contract: "An offer is accepted. Work the deadlines to closing.",
  closed: "Sold. Ask for the review and stay in touch.",
};

/** The fields a step needs to decide for itself whether it is done. */
export type PropertySnapshot = {
  stage: PropertyStage;
  sellerContactId?: unknown;
  transactionId?: unknown;
  listPrice?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  description?: string;
  photoCount: number;
  photosReadCount: number;
  completedSteps?: string[];
  socialPosts?: unknown;
  video?: { filmStorageId?: unknown };
};

type StepDefinition = {
  key: string;
  stage: PropertyStage;
  label: string;
  hint: string;
  /** Present when the data itself proves the step; absent for a manual tick. */
  auto?: (property: PropertySnapshot) => boolean;
  /** Where in the workspace this step is done, when the app has a tool for it. */
  tool?: "details" | "photos" | "assistant" | "description" | "video" | "flyer" | "social";
  /** True when the tool for this step is planned but not built yet. */
  comingSoon?: boolean;
};

export const PROPERTY_STEPS: StepDefinition[] = [
  // ── Win the listing
  {
    key: "seller_linked",
    stage: "prospect",
    label: "Link the seller",
    hint: "Pick the seller from your contacts so every message and task ties back to this property.",
    auto: (p) => Boolean(p.sellerContactId),
    tool: "details",
  },
  {
    key: "price_set",
    stage: "prospect",
    label: "Set the asking price",
    hint: "Your agreed list price. You can change it later.",
    auto: (p) => typeof p.listPrice === "number" && p.listPrice > 0,
    tool: "details",
  },
  {
    key: "comps_reviewed",
    stage: "prospect",
    label: "Review comparable sales with the seller",
    hint: "Tick this once you have walked the seller through pricing.",
    comingSoon: true,
  },
  {
    key: "agreement_signed",
    stage: "prospect",
    label: "Listing agreement signed",
    hint: "Tick this when the signed agreement is back.",
  },
  // ── Prep
  {
    key: "facts_filled",
    stage: "prep",
    label: "Fill in beds, baths and square feet",
    hint: "The basics every flyer, post and description needs.",
    auto: (p) => [p.beds, p.baths, p.sqft].every((n) => typeof n === "number" && n > 0),
    tool: "details",
  },
  {
    key: "photos_added",
    stage: "prep",
    label: "Add the listing photos",
    hint: "Upload the photographer's originals. 8 to 15 good ones is plenty.",
    auto: (p) => p.photoCount > 0,
    tool: "photos",
  },
  {
    key: "photos_read",
    stage: "prep",
    label: "Have the assistant read the photos",
    hint: "It writes down exactly what is in each room so nothing gets invented later. You can correct it.",
    auto: (p) => p.photoCount > 0 && p.photosReadCount >= p.photoCount,
    tool: "assistant",
  },
  {
    key: "description_approved",
    stage: "prep",
    label: "Approve the listing description",
    hint: "The assistant drafts it from the facts and photos. Nothing is used until you approve it.",
    auto: (p) => Boolean(p.description?.trim()),
    tool: "description",
  },
  // ── Marketing
  {
    key: "video_ready",
    stage: "marketing",
    label: "Promo video (wide and tall)",
    hint: "Turns the photos into a walkthrough video for your site and for Reels.",
    auto: (p) => Boolean(p.video?.filmStorageId),
    tool: "video",
  },
  {
    key: "flyer_ready",
    stage: "marketing",
    label: "Property flyer",
    hint: "A printable one-page flyer. Tick this once you have downloaded it.",
    tool: "flyer",
  },
  {
    key: "social_ready",
    stage: "marketing",
    label: "Social posts written",
    hint: "A Facebook post, an Instagram post and a short one for the launch.",
    auto: (p) => Boolean(p.socialPosts),
    tool: "social",
  },
  {
    key: "open_house_qr",
    stage: "marketing",
    label: "Open house sign-in QR code",
    hint: "Visitors scan it and land in your contacts.",
    comingSoon: true,
  },
  {
    key: "announce_drafted",
    stage: "marketing",
    label: "Announcement email drafted",
    hint: "A just-listed email to your contacts.",
    comingSoon: true,
  },
  // ── Live
  {
    key: "mls_entered",
    stage: "live",
    label: "Entered in the MLS",
    hint: "Tick this once the listing is active.",
  },
  {
    key: "open_house_held",
    stage: "live",
    label: "First open house held",
    hint: "Tick this after your first open house.",
  },
  {
    key: "seller_updated",
    stage: "live",
    label: "Seller update sent this week",
    hint: "Showings, feedback and interest, sent to the seller.",
    comingSoon: true,
  },
  // ── Under contract
  {
    key: "transaction_opened",
    stage: "under_contract",
    label: "Open the transaction checklist",
    hint: "Deadlines and documents from contract to closing.",
    auto: (p) => Boolean(p.transactionId),
    comingSoon: true,
  },
  {
    key: "inspection_done",
    stage: "under_contract",
    label: "Inspection complete",
    hint: "Tick this when the inspection period is resolved.",
  },
  {
    key: "appraisal_done",
    stage: "under_contract",
    label: "Appraisal complete",
    hint: "Tick this when the appraisal is in.",
  },
  {
    key: "clear_to_close",
    stage: "under_contract",
    label: "Clear to close",
    hint: "Tick this when the lender and title are ready.",
  },
  // ── Closed
  {
    key: "review_requested",
    stage: "closed",
    label: "Ask for a review",
    hint: "The best time to ask is the week of closing.",
  },
  {
    key: "followup_planned",
    stage: "closed",
    label: "Plan the past-client follow-up",
    hint: "A check-in at one month and on the anniversary.",
  },
];

export type PropertyStep = {
  key: string;
  stage: PropertyStage;
  label: string;
  hint: string;
  done: boolean;
  /** Manual steps can be ticked by the agent; automatic ones follow the data. */
  manual: boolean;
  tool?: StepDefinition["tool"];
  comingSoon: boolean;
};

export function isManualStep(key: string): boolean {
  const step = PROPERTY_STEPS.find((s) => s.key === key);
  return Boolean(step && !step.auto);
}

export function stepsFor(property: PropertySnapshot, stage: PropertyStage = property.stage): PropertyStep[] {
  const ticked = new Set(property.completedSteps ?? []);
  return PROPERTY_STEPS.filter((s) => s.stage === stage).map((s) => ({
    key: s.key,
    stage: s.stage,
    label: s.label,
    hint: s.hint,
    done: s.auto ? s.auto(property) : ticked.has(s.key),
    manual: !s.auto,
    tool: s.tool,
    comingSoon: Boolean(s.comingSoon),
  }));
}

/**
 * The one thing to do next on a property: the first unfinished step of its
 * current stage that the app can actually help with today, falling back to
 * the first unfinished step of any kind. Null when the stage is complete.
 */
export function nextStep(property: PropertySnapshot): PropertyStep | null {
  const open = stepsFor(property).filter((s) => !s.done);
  return open.find((s) => !s.comingSoon) ?? open[0] ?? null;
}

export function stageProgress(property: PropertySnapshot): { done: number; total: number } {
  const steps = stepsFor(property);
  return { done: steps.filter((s) => s.done).length, total: steps.length };
}

export function nextStage(stage: PropertyStage): PropertyStage | null {
  const index = PROPERTY_STAGES.indexOf(stage);
  return PROPERTY_STAGES[index + 1] ?? null;
}

/** What reading one photo costs, rounded up, shown before any spend. */
export const PHOTO_READING_ESTIMATE_USD = 0.04;
/** What drafting a description costs, rounded up. Measured 2026-12-03: $0.029 with one photo read. */
export const DESCRIPTION_ESTIMATE_USD = 0.05;
/** What filling in a property from pasted text or one uploaded file costs, rounded up. Measured 2026-12-03: $0.013 for pasted text. */
export const LISTING_IMPORT_ESTIMATE_USD = 0.03;
export const MAX_IMPORT_TEXT_CHARS = 30_000;
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const SOCIAL_POSTS_ESTIMATE_USD = 0.04;
export const SOCIAL_OCCASIONS = {
  just_listed: "Just listed",
  open_house: "Open house",
  price_change: "Price change",
  under_contract: "Under contract",
  sold: "Sold",
} as const;
export type SocialOccasion = keyof typeof SOCIAL_OCCASIONS;
/** The posts each stage writes. A stage only offers what belongs to it. */
export const STAGE_SOCIAL_OCCASIONS: Record<PropertyStage, SocialOccasion[]> = {
  prospect: [],
  prep: [],
  marketing: ["just_listed"],
  live: ["open_house", "price_change"],
  under_contract: ["under_contract"],
  closed: ["sold"],
};
/** Screenshots or PDF pages sent with one import. A long screenshot is cut into several. */
export const MAX_IMPORT_FILES = 6;
export const MAX_EXTRA_FACTS = 60;

/** A fact about a property that has no field of its own: "HOA fee: $120 a month". */
export type ExtraFact = { label: string; value: string };

/** Trim, drop blanks and duplicates, and cap the list. Shared by the server and the forms. */
export function cleanExtraFacts(facts: ExtraFact[] | undefined): ExtraFact[] {
  const seen = new Set<string>();
  const out: ExtraFact[] = [];
  for (const fact of facts ?? []) {
    const label = fact.label.trim().replace(/:+$/, "").slice(0, 80);
    const value = fact.value.trim().slice(0, 300);
    const key = label.toLowerCase();
    if (!label || !value || seen.has(key)) continue;
    seen.add(key);
    out.push({ label, value });
    if (out.length === MAX_EXTRA_FACTS) break;
  }
  return out;
}

/** "Lot size: 0.23 acres", one fact per line, for a plain text box. */
export function extraFactsToText(facts: ExtraFact[] | undefined): string {
  return (facts ?? []).map((fact) => `${fact.label}: ${fact.value}`).join("\n");
}

export function textToExtraFacts(text: string): ExtraFact[] {
  return cleanExtraFacts(
    text.split("\n").flatMap((line) => {
      const at = line.indexOf(":");
      return at > 0 ? [{ label: line.slice(0, at), value: line.slice(at + 1) }] : [];
    }),
  );
}
/** How many listing imports one workspace may run in an hour. */
export const LISTING_IMPORTS_PER_HOUR = 20;
/** The most the assistant may spend on one property before it stops and says so. */
export const AI_BUDGET_PER_PROPERTY_USD = 5;
/** The largest image the assistant can be sent. */
export const MAX_READABLE_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTOS_PER_PROPERTY = 60;
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
