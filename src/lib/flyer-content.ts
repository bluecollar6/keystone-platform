import { type FontStyle, lookOf, readableOnWhite } from "../../convex/lib/look";
import {
  DEFAULT_FLYER_LAYOUT,
  FLYER_HEADLINE_CHARS,
  FLYER_LAYOUT_SPECS,
  FLYER_PHOTO_SCALE,
  FLYER_POINT_CHARS,
  FLYER_RIBBON_LABELS,
  FLYER_TEXT_SCALE,
  type FlyerEdits,
  type FlyerLayout,
  type FlyerShow,
  type FlyerSize,
  cleanLink,
  flyerDescriptionRoom,
  isFlyerLayout,
  isFlyerRibbon,
  isFlyerSize,
} from "../../convex/lib/flyer";
import { type FlyerCopy, cleanFlyerCopy, copyDescriptionRoom, copyPhotoCount, copyPointsRoom } from "../../convex/lib/flyerCopy";
import { displayPhone } from "../../convex/lib/openHouseVisits";

/**
 * What goes on a property flyer, worked out from what is saved on the property.
 *
 * Kept apart from the PDF drawing so it can be tested, and so the screen can
 * tell the agent what the flyer will be missing before they make it.
 */

export type FlyerProperty = {
  address: string;
  city?: string;
  state?: string;
  zip?: string;
  listPrice?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  yearBuilt?: number;
  propertyType?: string;
  headline?: string;
  description?: string;
  sellingPoints?: string[];
};

/**
 * The agent's contact block, one printed line each: who they are, how to reach
 * them, where the office is, and their licence. Anything not known is left out.
 * With an office phone the numbers get a line of their own, so no line runs long. A US number prints as
 * "(201) 555-0102" however it was typed; anything else as typed. Display only: what is saved is not changed.
 */
export function agentLinesOf(agent: FlyerAgent | null | undefined): string[] {
  if (!agent) return [];
  const clean = (value: string | undefined) => value?.trim() ?? "";
  const name = [clean(agent.name), clean(agent.title)].filter(Boolean).join(", ");
  const officePhone = displayPhone(clean(agent.officePhone));
  const phones = [displayPhone(clean(agent.phone)), officePhone ? `Office ${officePhone}` : ""].filter(Boolean);
  const online = [clean(agent.email), clean(agent.website).replace(/^https?:\/\//i, "").replace(/\/$/, "")].filter(Boolean);
  return [
    [name, clean(agent.brokerageName)].filter(Boolean).join(" · "),
    ...(officePhone ? [phones.join(" · "), online.join(" · ")] : [[...phones, ...online].join(" · ")]),
    clean(agent.officeAddress),
    agent.licenseNumber ? `License ${agent.licenseNumber}` : "",
  ].filter(Boolean);
}

export type FlyerAgent = {
  name?: string;
  phone?: string;
  email?: string;
  brokerageName?: string;
  licenseNumber?: string;
  website?: string;
  /** Job title ("Broker Associate"), the office line and the office address, when the agent prints them. */
  title?: string;
  officePhone?: string;
  officeAddress?: string;
  accentColor?: string;
  secondColor?: string;
  fontStyle?: string;
  postLayout?: string;
  logoUrl?: string | null;
  headshotUrl?: string | null;
  flyerShowPrice?: boolean;
  flyerSmallPrint?: string;
  /** The layout and pieces this agent's flyers start with, from "Use this as my usual flyer". */
  flyerLayout?: string;
  flyerShowDefaults?: FlyerShow;
  flyerTextSize?: string;
  flyerPhotoSize?: string;
  /** The layout copied from the agent's own past flyer, when they have one. */
  flyerCopy?: unknown;
};

export type FlyerContent = {
  price: string | null;
  address: string;
  cityLine: string;
  facts: string[];
  headline: string;
  description: string;
  points: string[];
  agentLines: string[];
  smallPrint: string;
  accentColor: string;
  /** The second colour, for the rule above the agent's line. The main colour when none is picked. */
  secondColor: string;
  /** The main colour made dark enough to print words in on white paper. */
  textColor: string;
  fontStyle: FontStyle;
  layout: FlyerLayout;
  /** How many photos this layout places. */
  photoCount: number;
  showHeadshot: boolean;
  showLogo: boolean;
  /** "Saturday 14 June, 1 to 4 pm", printed as an open house banner. Empty for none. */
  openHouseLine: string;
  /** The web address printed as a QR code. Empty for none. */
  qrLink: string;
  /** How much larger or smaller than usual the words print: 1 is usual. */
  textScale: number;
  /** How much taller or shorter than usual the large photo is: 1 is usual. */
  photoScale: number;
  /** "JUST LISTED" and the like, printed over the corner of the large photo. Empty for none. */
  ribbon: string;
  /** The agent's own copied layout, when this flyer is drawn in it. Null for a ready-made design. */
  copy: FlyerCopy | null;
  /** True when the description was too long for this layout and was cut at a sentence. */
  descriptionCut: boolean;
  fileName: string;
};

/** What the classic layout holds: about this much description beside the photos. */
export const FLYER_DESCRIPTION_CHARS = FLYER_LAYOUT_SPECS.classic.descriptionChars;
export const FLYER_POINTS = FLYER_LAYOUT_SPECS.classic.points;
/** One large photo and three small ones. */
export const FLYER_PHOTOS = FLYER_LAYOUT_SPECS.classic.photos;

/** Which pieces are on, after this flyer's own choices and then the agent's usual ones. */
export function flyerShows(agent: FlyerAgent | null, edits?: FlyerEdits | null): Required<FlyerShow> {
  const pick = (key: keyof FlyerShow, fallback: boolean) => edits?.show?.[key] ?? agent?.flyerShowDefaults?.[key] ?? fallback;
  return {
    price: pick("price", agent?.flyerShowPrice !== false),
    points: pick("points", true),
    headshot: pick("headshot", true),
    logo: pick("logo", true),
  };
}

export function flyerLayoutOf(agent: FlyerAgent | null, edits?: FlyerEdits | null): FlyerLayout {
  const layout = isFlyerLayout(edits?.layout) ? edits.layout : isFlyerLayout(agent?.flyerLayout) ? agent.flyerLayout : DEFAULT_FLYER_LAYOUT;
  // "My flyer" only exists while the agent has a copied layout.
  return layout === "custom" && !cleanFlyerCopy(agent?.flyerCopy) ? DEFAULT_FLYER_LAYOUT : layout;
}

/** What the chosen design holds: its name, how many photos, and how much description and how many bullet points fit. */
export function flyerSpecOf(agent: FlyerAgent | null, edits?: FlyerEdits | null) {
  const layout = flyerLayoutOf(agent, edits);
  const sizes = flyerSizesOf(agent, edits);
  if (layout === "custom") {
    const copy = cleanFlyerCopy(agent?.flyerCopy)!;
    const scale = FLYER_TEXT_SCALE[sizes.textSize];
    return { layout, copy, name: "My flyer", photos: copyPhotoCount(copy), room: copyDescriptionRoom(copy, scale), points: copyPointsRoom(copy, scale) };
  }
  const spec = FLYER_LAYOUT_SPECS[layout];
  return { layout, copy: null, name: spec.name, photos: spec.photos, room: flyerDescriptionRoom(layout, sizes.textSize, sizes.photoSize), points: spec.points };
}

/** The text and photo sizes: this flyer's own, then the agent's usual, then medium. */
export function flyerSizesOf(agent: FlyerAgent | null, edits?: FlyerEdits | null): { textSize: FlyerSize; photoSize: FlyerSize } {
  const pick = (own: unknown, usual: unknown): FlyerSize => (isFlyerSize(own) ? own : isFlyerSize(usual) ? usual : "medium");
  return { textSize: pick(edits?.textSize, agent?.flyerTextSize), photoSize: pick(edits?.photoSize, agent?.flyerPhotoSize) };
}

/** Cut at the end of a sentence where there is one, so the text never stops mid-word. */
function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/**
 * `edits` is this property's flyer as the agent changed it in the editor.
 * Whatever they left alone comes from the listing and from Personalize.
 */
export function flyerContent(property: FlyerProperty, agent: FlyerAgent | null, edits?: FlyerEdits | null): FlyerContent {
  // This flyer's own colour, when the agent picked one, in place of the Personalize colour.
  const ownColor = edits?.color && /^#[0-9a-f]{6}$/i.test(edits.color) ? edits.color : null;
  const spec = flyerSpecOf(agent, edits);
  const { layout, room, copy } = spec;
  // A copied layout brings the colours and lettering of the flyer it came from.
  const look = lookOf({
    ...agent,
    ...(copy ? { accentColor: copy.accentColor, secondColor: copy.secondColor, fontStyle: copy.fontStyle } : {}),
    ...(ownColor ? { accentColor: ownColor } : {}),
  });
  const sizes = flyerSizesOf(agent, edits);
  const shows = flyerShows(agent, edits);
  const fullDescription = (edits?.description ?? property.description ?? "").replace(/\s+/g, " ").trim();
  const stateZip = [property.state, property.zip].filter(Boolean).join(" ");
  const facts = [
    property.beds ? `${property.beds} ${property.beds === 1 ? "bed" : "beds"}` : null,
    property.baths ? `${property.baths} ${property.baths === 1 ? "bath" : "baths"}` : null,
    property.sqft ? `${property.sqft.toLocaleString("en-US")} sq ft` : null,
    property.yearBuilt ? `Built ${property.yearBuilt}` : null,
    property.propertyType?.trim() || null,
  ].filter((fact): fact is string => Boolean(fact));
  return {
    price:
      typeof property.listPrice === "number" && shows.price
        ? `$${property.listPrice.toLocaleString("en-US")}`
        : null,
    address: property.address,
    cityLine: [property.city, stateZip].filter(Boolean).join(", "),
    facts,
    headline: shorten(edits?.headline ?? property.headline ?? "", FLYER_HEADLINE_CHARS),
    description: room > 0 ? shorten(fullDescription, room) : "",
    points: shows.points
      ? (edits?.points ?? property.sellingPoints ?? []).map((point) => shorten(point, FLYER_POINT_CHARS)).filter(Boolean).slice(0, spec.points)
      : [],
    agentLines: agentLinesOf(agent),
    smallPrint: agent?.flyerSmallPrint?.trim() ?? "",
    accentColor: look.accentColor,
    secondColor: look.secondColor,
    textColor: readableOnWhite(look.accentColor),
    fontStyle: look.fontStyle,
    layout,
    photoCount: spec.photos,
    showHeadshot: shows.headshot,
    showLogo: shows.logo,
    openHouseLine: edits?.openHouseLine?.replace(/\s+/g, " ").trim() ?? "",
    qrLink: cleanLink(edits?.qrLink) ?? "",
    textScale: FLYER_TEXT_SCALE[sizes.textSize],
    photoScale: FLYER_PHOTO_SCALE[sizes.photoSize],
    ribbon: isFlyerRibbon(edits?.ribbon) ? FLYER_RIBBON_LABELS[edits.ribbon].toUpperCase() : "",
    copy,
    // A copied layout with no place for a description simply leaves it out; that is not a cut.
    descriptionCut: room > 0 && fullDescription.length > room,
    fileName: `${property.address.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "property"}-flyer.pdf`,
  };
}

/** What would make the flyer better, in the agent's words. Empty when it has everything. */
export function flyerGaps(property: FlyerProperty, photoCount: number, agent: FlyerAgent | null, edits?: FlyerEdits | null): string[] {
  return [
    photoCount === 0 ? "photos" : null,
    typeof property.listPrice !== "number" && flyerShows(agent, edits).price ? "the asking price" : null,
    !(edits?.description ?? property.description)?.trim() ? "a description" : null,
    !property.beds || !property.baths ? "beds and baths" : null,
    !agent?.phone ? "your phone number (add it in Personalize)" : null,
  ].filter((gap): gap is string => Boolean(gap));
}
