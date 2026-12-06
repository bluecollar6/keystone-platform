import { type FontStyle, lookOf, readableOnWhite } from "../../convex/lib/look";
import {
  DEFAULT_FLYER_LAYOUT,
  FLYER_HEADLINE_CHARS,
  FLYER_LAYOUT_SPECS,
  FLYER_POINT_CHARS,
  type FlyerEdits,
  type FlyerLayout,
  type FlyerShow,
  cleanLink,
  isFlyerLayout,
} from "../../convex/lib/flyer";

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

export type FlyerAgent = {
  name?: string;
  phone?: string;
  email?: string;
  brokerageName?: string;
  licenseNumber?: string;
  website?: string;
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
  if (isFlyerLayout(edits?.layout)) return edits.layout;
  return isFlyerLayout(agent?.flyerLayout) ? agent.flyerLayout : DEFAULT_FLYER_LAYOUT;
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
  const look = lookOf(agent);
  const layout = flyerLayoutOf(agent, edits);
  const spec = FLYER_LAYOUT_SPECS[layout];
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
    description: shorten(fullDescription, spec.descriptionChars),
    points: shows.points
      ? (edits?.points ?? property.sellingPoints ?? []).map((point) => shorten(point, FLYER_POINT_CHARS)).filter(Boolean).slice(0, spec.points)
      : [],
    agentLines: [
      [agent?.name, agent?.brokerageName].filter(Boolean).join(" · "),
      [agent?.phone, agent?.email, agent?.website?.replace(/^https?:\/\//i, "").replace(/\/$/, "")].filter(Boolean).join(" · "),
      agent?.licenseNumber ? `License ${agent.licenseNumber}` : "",
    ].filter(Boolean),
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
    descriptionCut: fullDescription.length > spec.descriptionChars,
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
