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

/** How long after a stage move its Undo (properties.undoStage) is taken: past this, the stage row moves it back. */
export const STAGE_UNDO_MS = 5 * 60 * 1000;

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
  tool?: "details" | "photos" | "assistant" | "description" | "video" | "flyer" | "social" | "showings" | "openHouse";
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
    hint: "Ticks itself when you add the first visitor from an open house that has happened. You can still tick or untick it.",
    // A manual step: on a Live property, adding the first visitor from a past (or today's) open house ticks it
    // (openHouseVisits.addFromPaper), and the agent may untick it; nothing unticks it on its own.
    tool: "openHouse",
  },
  {
    key: "seller_updated",
    stage: "live",
    label: "Seller update sent this week",
    // Ticked by hand: the Showings tool makes the update, and the agent sends it.
    hint: "Make it in Showings, send it to the seller yourself, then tick this.",
    tool: "showings",
  },
  // ── Under contract
  {
    key: "transaction_opened",
    stage: "under_contract",
    label: "Open the deal checklist",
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
/** What changing one post costs, rounded up. Not yet measured against the real assistant. */
export const SOCIAL_REVISION_ESTIMATE_USD = 0.02;
export const SOCIAL_INSTRUCTION_CHARS = 300;

/**
 * Facebook and Instagram are not the same post in two places: each is laid
 * out its own way. `rule` is what the assistant is told; `about` is what the
 * agent is told; `maxChars` is the most the platform (or a text) will take.
 */
export const SOCIAL_PLATFORMS = {
  facebook: {
    name: "Facebook",
    maxChars: 3000,
    about: "Two short paragraphs that end with how to reach you. No hashtags. Web links can be clicked on Facebook.",
    rule: "A Facebook post: short paragraphs with a blank line between them, ending with how to reach the agent. No hashtags. A web address is welcome if one was given.",
  },
  instagram: {
    name: "Instagram",
    maxChars: 2200,
    about: "A first line that stands on its own (Instagram hides the rest behind \"more\"), then the caption, then hashtags on the last line. No web links: they cannot be clicked on Instagram.",
    rule: "An Instagram caption: the first line must make sense on its own in under 120 characters, because Instagram hides the rest. Then the caption, then a blank line, then 6 to 10 hashtags on one last line. No web addresses: they cannot be clicked on Instagram.",
  },
  short: {
    name: "Short post or text",
    maxChars: 400,
    about: "At most 240 characters, for X or a text message. No hashtags.",
    rule: "A short post of at most 240 characters for X or a text message, with no hashtags.",
  },
} as const;
export type SocialPlatform = keyof typeof SOCIAL_PLATFORMS;
export const SOCIAL_PLATFORM_KEYS = Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[];

export const SOCIAL_TONES = {
  plain: { name: "Plain", line: "Plain and factual. Short sentences, no flourish." },
  warm: { name: "Warm", line: "Warm and welcoming, still factual. Conversational, never gushing." },
  upbeat: { name: "Upbeat", line: "Upbeat and energetic, still factual. Lively verbs, never hype or all-caps." },
  polished: { name: "Polished", line: "Polished and elevated, still factual. Measured, never boastful." },
} as const;
export type SocialTone = keyof typeof SOCIAL_TONES;
export type SocialLength = "short" | "medium" | "long";
export type SocialChoices = { tone: SocialTone; length: SocialLength; showPrice: boolean; emoji: boolean };

/** Words in the Facebook post and in the Instagram caption (before its hashtags), by length. */
export const SOCIAL_WORDS: Record<SocialLength, { name: string; facebook: string; instagram: string }> = {
  short: { name: "Short", facebook: "30 to 50 words", instagram: "15 to 30 words" },
  medium: { name: "Medium", facebook: "50 to 90 words", instagram: "30 to 60 words" },
  long: { name: "Long", facebook: "100 to 150 words", instagram: "70 to 110 words" },
};

/** Where an agent who has chosen nothing starts: their Personalize tone, the price shown, no emoji. */
export function defaultSocialChoices(writingStyle?: "plain" | "warm" | "luxury" | null): SocialChoices {
  const tone: SocialTone = writingStyle === "warm" ? "warm" : writingStyle === "luxury" ? "polished" : "plain";
  return { tone, length: "medium", showPrice: true, emoji: false };
}

/**
 * Why the agent is posting. Each reason is a different post: how it opens, how
 * it ends, and how long its reel runs. `about` is for the agent, `line`
 * for the assistant.
 */
export const SOCIAL_PURPOSES = {
  engage: {
    name: "Engage",
    about: "Get people to stop, reply and send it on. Opens on the most striking thing about the home and ends with a question.",
    line: "Purpose: to engage. Open on the single most striking thing about the home. End with one short question people can answer in a word or two, about the home itself (for example, which room they would pick). No hard sell, and no ask to call.",
    reelSeconds: 20,
  },
  prompt: {
    name: "Prompt",
    about: "Get one thing done: a message, a visit, a showing. One clear ask, made once, at the end.",
    line: "Purpose: to prompt one action. Say what the home is in a line or two, then end with one clear ask, made once: the action in the agent's details when there is one (an open house time), otherwise to message the agent to see it. No other asks, and no question.",
    reelSeconds: 15,
  },
  inform: {
    name: "Inform",
    about: "Give the facts plainly: price, beds, baths, what is new. Ends with how to reach you.",
    line: "Purpose: to inform. Lead with the facts a buyer checks first: the price when it is shown, bedrooms, bathrooms, size, and what is new. End with how to reach the agent. No question, and no hype.",
    reelSeconds: 30,
  },
} as const;
export type SocialPurpose = keyof typeof SOCIAL_PURPOSES;
/** The reason most posts of each occasion have. The agent can pick another. */
export function defaultSocialPurpose(occasion: SocialOccasion): SocialPurpose {
  return occasion === "open_house" ? "prompt" : occasion === "price_change" || occasion === "under_contract" ? "inform" : "engage";
}

/** The agent's choices as lines for the assistant. A price change is about the price, so it is always shown. */
export function socialChoiceLines(choices: SocialChoices, occasion: SocialOccasion, purpose?: SocialPurpose): string[] {
  const words = SOCIAL_WORDS[choices.length];
  return [
    purpose ? SOCIAL_PURPOSES[purpose].line : "",
    `Tone: ${SOCIAL_TONES[choices.tone].line}`,
    `Length: the Facebook post ${words.facebook}; the Instagram caption ${words.instagram} before its hashtags.`,
    choices.showPrice || occasion === "price_change"
      ? ""
      : "Leave the asking price out of every post, even where the description mentions it.",
    choices.emoji ? "Emoji: welcome, at most three in a post." : "Emoji: none.",
  ].filter(Boolean);
}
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
/** How many photos the property page's small strip shows past Prep: these get the address of their small copy too. */
export const PHOTO_STRIP_MAX = 6;
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
