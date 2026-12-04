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
  flyerShowPrice?: boolean;
  flyerSmallPrint?: string;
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
  fileName: string;
};

/** One page holds about this much description beside the photos. */
export const FLYER_DESCRIPTION_CHARS = 800;
export const FLYER_POINTS = 6;
/** One large photo and three small ones. */
export const FLYER_PHOTOS = 4;

/** Cut at the end of a sentence where there is one, so the text never stops mid-word. */
function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function flyerContent(property: FlyerProperty, agent: FlyerAgent | null): FlyerContent {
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
      typeof property.listPrice === "number" && agent?.flyerShowPrice !== false
        ? `$${property.listPrice.toLocaleString("en-US")}`
        : null,
    address: property.address,
    cityLine: [property.city, stateZip].filter(Boolean).join(", "),
    facts,
    headline: shorten(property.headline ?? "", 110),
    description: shorten(property.description ?? "", FLYER_DESCRIPTION_CHARS),
    points: (property.sellingPoints ?? []).map((point) => shorten(point, 70)).filter(Boolean).slice(0, FLYER_POINTS),
    agentLines: [
      [agent?.name, agent?.brokerageName].filter(Boolean).join(" · "),
      [agent?.phone, agent?.email, agent?.website?.replace(/^https?:\/\//i, "").replace(/\/$/, "")].filter(Boolean).join(" · "),
      agent?.licenseNumber ? `License ${agent.licenseNumber}` : "",
    ].filter(Boolean),
    smallPrint: agent?.flyerSmallPrint?.trim() ?? "",
    accentColor: /^#[0-9a-fA-F]{6}$/.test(agent?.accentColor ?? "") ? (agent?.accentColor as string) : "#17403a",
    fileName: `${property.address.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "property"}-flyer.pdf`,
  };
}

/** What would make the flyer better, in the agent's words. Empty when it has everything. */
export function flyerGaps(property: FlyerProperty, photoCount: number, agent: FlyerAgent | null): string[] {
  return [
    photoCount === 0 ? "photos" : null,
    typeof property.listPrice !== "number" && agent?.flyerShowPrice !== false ? "the asking price" : null,
    !property.description?.trim() ? "an approved description" : null,
    !property.beds || !property.baths ? "beds and baths" : null,
    !agent?.phone ? "your phone number (add it in Personalize)" : null,
  ].filter((gap): gap is string => Boolean(gap));
}
