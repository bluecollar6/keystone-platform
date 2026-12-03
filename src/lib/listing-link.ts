/**
 * What a pasted listing link says on its own.
 *
 * Agents paste links; it is the natural thing to do. Estate Vision cannot open
 * a listing site's page, but the big sites write the address into the link
 * itself, so the address can be filled in for free, with no assistant and no
 * request to the site.
 */

export type LinkAddress = { address?: string; city?: string; state?: string; zip?: string; site: string };

const STREET_ENDINGS = new Set([
  "st", "street", "ave", "avenue", "rd", "road", "dr", "drive", "ln", "lane", "ct", "court", "cir", "circle",
  "blvd", "boulevard", "way", "pl", "place", "ter", "terrace", "pkwy", "parkway", "hwy", "highway", "trl",
  "trail", "loop", "sq", "square", "cv", "cove", "run", "path", "pass", "row", "walk", "aly", "alley",
]);
const DIRECTIONS = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw"]);
const UNIT_WORDS = new Set(["apt", "unit", "ste", "suite", "lot", "bldg"]);

export function isLink(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

function words(slug: string): string[] {
  return decodeURIComponent(slug).split(/[-\s]+/).filter(Boolean);
}

/** "3609 Valle Santa Cir Cape Coral" → street "3609 Valle Santa Cir", city "Cape Coral". */
function splitStreetAndCity(tokens: string[]): { address?: string; city?: string } {
  let end = -1;
  for (let index = tokens.length - 1; index > 0; index--) {
    if (STREET_ENDINGS.has(tokens[index].toLowerCase())) {
      end = index;
      break;
    }
  }
  if (end === -1) return { address: tokens.join(" ") || undefined };
  // Keep a trailing direction ("9th St SW") and a unit ("Apt 204", "#5") with the street.
  while (end + 1 < tokens.length) {
    const next = tokens[end + 1].toLowerCase();
    if (DIRECTIONS.has(next) || /^#/.test(next)) end += 1;
    else if (UNIT_WORDS.has(next) && end + 2 < tokens.length) end += 2;
    else break;
  }
  return {
    address: tokens.slice(0, end + 1).join(" ") || undefined,
    city: tokens.slice(end + 1).join(" ") || undefined,
  };
}

export function parseListingLink(text: string): LinkAddress | null {
  if (!isLink(text)) return null;
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  const site = host.split(".").slice(-2, -1)[0] ?? host;
  const named = site.charAt(0).toUpperCase() + site.slice(1);

  // zillow.com/homedetails/3609-Valle-Santa-Cir-Cape-Coral-FL-33909/103186753_zpid/
  if (host.endsWith("zillow.com") && parts[0] === "homedetails" && parts[1]) {
    const tokens = words(parts[1]);
    const zip = /^\d{5}$/.test(tokens.at(-1) ?? "") ? tokens.pop() : undefined;
    const state = /^[A-Za-z]{2}$/.test(tokens.at(-1) ?? "") ? tokens.pop()?.toUpperCase() : undefined;
    return { ...splitStreetAndCity(tokens), state, zip, site: "Zillow" };
  }
  // realtor.com/realestateandhomes-detail/3609-Valle-Santa-Cir_Cape-Coral_FL_33909_M12345-67890
  if (host.endsWith("realtor.com") && parts[0] === "realestateandhomes-detail" && parts[1]) {
    const [street, city, state, zip] = parts[1].split("_");
    return {
      address: street ? words(street).join(" ") : undefined,
      city: city ? words(city).join(" ") : undefined,
      state: /^[A-Za-z]{2}$/.test(state ?? "") ? state.toUpperCase() : undefined,
      zip: /^\d{5}$/.test(zip ?? "") ? zip : undefined,
      site: "Realtor.com",
    };
  }
  // redfin.com/FL/Cape-Coral/3609-Valle-Santa-Cir-33909/home/12345
  if (host.endsWith("redfin.com") && /^[A-Za-z]{2}$/.test(parts[0] ?? "") && parts[2]) {
    const tokens = words(parts[2]);
    const zip = /^\d{5}$/.test(tokens.at(-1) ?? "") ? tokens.pop() : undefined;
    return {
      address: tokens.join(" ") || undefined,
      city: words(parts[1]).join(" ") || undefined,
      state: parts[0].toUpperCase(),
      zip,
      site: "Redfin",
    };
  }
  return { site: named };
}
