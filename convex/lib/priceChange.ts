import { SOCIAL_OCCASIONS, STAGE_SOCIAL_OCCASIONS, type SocialOccasion, type SocialPlatform } from "./propertyStages";

/**
 * A new asking price on a Live property: what may be typed, how a change is put in words, and which of the agent's
 * own saved words still name an earlier price of this property. Shared by the server, the screen and the tests.
 * Nothing here rewrites, regenerates or posts anything: it only reads and says.
 */

/** The highest asking price that can be typed, in whole dollars. */
export const PRICE_MAX_DOLLARS = 999_999_999;
/** Price changes kept per property. Far more than a listing ever has. */
export const PRICE_CHANGES_MAX = 100;
/** A change bigger than this, either way, is asked about before it is saved. */
export const BIG_CHANGE = 0.25;

/** The things that may still show an older price and cannot be seen from here, so the agent ticks them off. */
export const PRICE_REMINDERS = ["flyer", "pictures", "reels", "otherPosts", "mls"] as const;
export type PriceReminder = (typeof PRICE_REMINDERS)[number];

/** The occasions whose posts Social posts shows on a Live property. */
export const LIVE_OCCASIONS: readonly SocialOccasion[] = STAGE_SOCIAL_OCCASIONS.live;

/** "$475,000", or "$489,000.50" for a price typed with cents in Property info. */
export function formatPriceCents(cents: number): string {
  const whole = Math.round(cents);
  const dollars = whole / 100;
  return whole % 100 === 0
    ? `$${dollars.toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The property's price (dollars, as it is kept on the property) as whole cents. */
export function centsOf(dollars: number): number {
  return Math.round(dollars * 100);
}

const THOUSANDS_WITH_A_POINT = "Use a comma or nothing between thousands: 475,000 or 475000.";

/** What was typed in the New price box, as whole cents, or the problem in plain words. */
export function parseNewPrice(typed: string): { cents: number } | { problem: string } {
  const text = typed.normalize("NFKC").replace(/\s+/g, "").replace(/^\$/, "").replace(/\.$/, "");
  if (!text) return { problem: "Type the new price." };
  if (/^\d[\d,]*(?:\.\d+)?(?:k|m|thousand|million)$/i.test(text)) {
    return { problem: "Type the whole number, for example 475000, not 475k." };
  }
  // "475.000" is how some write 475,000; read as dollars and cents it would be $475.
  if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) return { problem: THOUSANDS_WITH_A_POINT };
  const match = text.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/);
  if (!match) return { problem: "Type the price in numbers only, for example 475000 or $475,000." };
  if (match[2] && /[1-9]/.test(match[2])) return { problem: "Type whole dollars only, without cents." };
  const dollars = Number(match[1].replace(/,/g, ""));
  if (dollars < 1) return { problem: "The price must be at least $1." };
  if (dollars > PRICE_MAX_DOLLARS) return { problem: `The price can be at most ${formatPriceCents(PRICE_MAX_DOLLARS * 100)}.` };
  return { cents: dollars * 100 };
}

/** Why a new price cannot be saved over the current one, or null when it can. */
export function changeProblem(currentCents: number | null, newCents: number): string | null {
  if (currentCents === null) return "Add the price in Property info first. A first price is not a change.";
  if (!Number.isInteger(newCents) || newCents % 100 !== 0) return "Type whole dollars only, without cents.";
  if (newCents < 100 || newCents > PRICE_MAX_DOLLARS * 100) return "Type a price from $1 to $999,999,999.";
  if (newCents === currentCents) return "That is already the price.";
  return null;
}

/** The question asked before a change of more than a quarter either way, or null for a smaller one. */
export function bigChangeQuestion(currentCents: number, newCents: number): string | null {
  const share = Math.abs(newCents - currentCents) / currentCents;
  if (share <= BIG_CHANGE) return null;
  const percent = (share * 100).toFixed(1);
  return `That is ${percent}% ${newCents < currentCents ? "less" : "more"} than the price now (${formatPriceCents(currentCents)}). Change it to ${formatPriceCents(newCents)}?`;
}

/** Any raise is asked about first (a change of more than a quarter keeps its own question). */
export function raiseQuestion(currentCents: number, newCents: number): string | null {
  if (newCents <= currentCents) return null;
  return `That is higher than the price now (${formatPriceCents(currentCents)}). Raise it to ${formatPriceCents(newCents)}?`;
}

/** "$475,000, down from $489,000". */
export function changeWords(fromCents: number, toCents: number): string {
  return `${formatPriceCents(toCents)}, ${toCents < fromCents ? "down" : "up"} from ${formatPriceCents(fromCents)}`;
}

/**
 * The message an agent copies to the seller after a price change: "Hi Maria Perez, the asking price for 48 Heron
 * Lane is now $475,000, down from $489,000, as of December 8, 2026." and the agent's own lines. Facts only. The seller
 * is greeted by the name as saved, never a guessed first name (it may be two people or a company). A change recorded
 * afterwards has no true date, so it gives none.
 */
export function sellerPriceMessage(input: {
  sellerName: string | null;
  address: string;
  change: { fromCents: number; toCents: number; at: number; recordedAfterwards?: boolean };
  agentLines: string[];
}): string {
  const name = (input.sellerName ?? "").trim().replace(/\s+/g, " ");
  const when = input.change.recordedAfterwards
    ? ""
    : `, as of ${new Date(input.change.at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
  const sentence = `${name ? `Hi ${name}` : "Hi"}, the asking price for ${input.address} is now ${changeWords(input.change.fromCents, input.change.toCents)}${when}.`;
  return input.agentLines.length > 0 ? `${sentence}\n\n${input.agentLines.join("\n")}` : sentence;
}

/** "December 8, 2026, 2:20 PM" in the reader's own time zone. */
export function formatChangedAt(at: number): string {
  const when = new Date(at);
  const day = when.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const time = when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}

/** "Price came up in 4 of the 9 showings logged." Nothing when none are logged. For the agent only, never the seller. */
export function showingsPriceLine(logged: number, priceCameUp: number): string | null {
  if (logged === 0) return null;
  if (logged === 1) return priceCameUp ? "Price came up in the 1 showing logged." : "Price did not come up in the 1 showing logged.";
  return `Price came up in ${priceCameUp} of the ${logged} showings logged.`;
}

// ─── Earlier prices in the agent's own words ───────────────────────

const UNITS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 };
/**
 * A money figure as written: "$489,000", "$489k", "$1.2 million", "489,000". A bare number counts only with
 * thousands commas or a unit, so a year, a phone number or "2150" is never read as a price.
 */
const FIGURE = /(?<![\d.,\u00a0\u202f])(\$\s{0,3})?(\d{1,3}(?:(?:,\s?|[\u00a0\u202f])\d{3})+|\d+)(?:\.(\d+))?(?:\s?(k|m|million|thousand)\b)?(?![\d,\u00a0\u202f]*\d)/gi;
/**
 * Accepted limits, kept on purpose: "$489.000" written the European way is read as $489 and not matched; and a figure
 * that happens to equal an earlier price of this property ("$489,000 in upgrades") is named, since the words do say it.
 */
/** Words that present the figure after them as the old price: "Now $475,000, down from $489,000." */
const SAID_AS_OLD = /\b(?:from|was|originally|previously)[\s:]*$/i;

type Figure = { found: string; cents: number; precisionCents: number };

/** A figure quoted as it reads: "$489,000" for "$\n489 000" pasted with a line break and non-breaking spaces. */
function tidy(written: string): string {
  return written
    .replace(/(\d)[\u00a0\u202f](?=\d{3})/g, "$1,")
    .replace(/,\s+(?=\d)/g, ",")
    .replace(/\$\s+/, "$")
    .replace(/\s+/g, " ")
    .trim();
}

function figuresIn(text: string): Figure[] {
  const out: Figure[] = [];
  for (const match of text.matchAll(FIGURE)) {
    const [whole, dollarSign, digits, decimals, unit] = match;
    if (!dollarSign && !/[,\u00a0\u202f]/.test(digits) && !unit) continue;
    if (SAID_AS_OLD.test(text.slice(Math.max(0, (match.index ?? 0) - 30), match.index))) continue;
    const multiplier = unit ? UNITS[unit.toLowerCase()] : 1;
    const value = Number(`${digits.replace(/[^\d]/g, "")}${decimals ? `.${decimals}` : ""}`) * multiplier;
    // Written to the thousand ("$489k") or the hundred thousand ("$1.2M"); a plain figure to the dollar at least.
    const precision = unit ? multiplier / 10 ** (decimals?.length ?? 0) : 1;
    out.push({ found: tidy(whole), cents: Math.round(value * 100), precisionCents: Math.max(100, Math.round(precision * 100)) });
  }
  return out;
}

const roundTo = (cents: number, precision: number) => Math.round(cents / precision) * precision;

/**
 * The figures in these words that are an earlier price of this property and not the price now, as the words write
 * them. Exact: a figure counts only when it equals a recorded price at the precision it is written ("$489k" is
 * 489,000; "$1.2M" is a recorded 1,195,000 or 1,200,000), so "$75,000 in upgrades" or "last sold for $350,000" never do.
 * Prices are compared in whole dollars.
 */
export function earlierPricesIn(texts: (string | undefined)[], recordedCents: number[], currentCents: number): string[] {
  const whole = (cents: number) => roundTo(cents, 100);
  const current = whole(currentCents);
  const earlier = [...new Set(recordedCents.map(whole))].filter((cents) => cents !== current);
  const found: string[] = [];
  for (const text of texts) {
    if (!text) continue;
    for (const figure of figuresIn(text)) {
      const written = roundTo(figure.cents, figure.precisionCents);
      if (roundTo(current, figure.precisionCents) === written) continue;
      if (earlier.some((cents) => roundTo(cents, figure.precisionCents) === written)) found.push(figure.found);
    }
  }
  return [...new Set(found)];
}

/**
 * The seller net sheet's saved sale price, quoted as the sheet has it (cents too), when it is exactly an earlier
 * recorded price of this property, to the cent, and not the price now. Any other figure (an offer's price, a guess,
 * $475,000.40 against a recorded $475,000) is the agent's own and not named.
 */
export function netSheetEarlier(saleCents: number | null | undefined, recordedCents: number[], currentCents: number): string | null {
  if (typeof saleCents !== "number" || saleCents === currentCents) return null;
  return recordedCents.includes(saleCents) ? formatPriceCents(saleCents) : null;
}

export type SavedPost = { occasion: SocialOccasion; platform: SocialPlatform; text: string };
export type ListingPart = "headline" | "description" | "points";

export type StillShows =
  | { kind: "description"; found: string[]; parts: { part: ListingPart; found: string[] }[] }
  | { kind: "flyerWords"; found: string[] }
  | { kind: "post"; occasion: SocialOccasion; platform: SocialPlatform; found: string[] }
  | { kind: "priceNote"; found: string[]; where: ("social" | "pictures")[] }
  | { kind: "netSheet"; found: string[] };

/**
 * The agent's own saved words, reachable on Live, that still name an earlier price of this property. Each line
 * quotes the figure. Posts for occasions Social posts does not show on Live are not read: the otherPosts reminder
 * covers them. Files already downloaded or printed cannot be seen from here: those are reminders too.
 */
export function whatStillShows(input: {
  currentCents: number;
  recordedCents: number[];
  listing: { headline?: string; description?: string; sellingPoints?: string[] };
  flyerWords: { headline?: string; description?: string; points?: string[] } | null;
  posts: SavedPost[];
  /** The new price typed for Price change posts, with where it is filled in from. */
  priceNotes: { note: string; where: ("social" | "pictures")[] }[];
}): StillShows[] {
  const find = (texts: (string | undefined)[]) => earlierPricesIn(texts, input.recordedCents, input.currentCents);
  const lines: StillShows[] = [];
  const parts = (
    [
      ["headline", [input.listing.headline]],
      ["description", [input.listing.description]],
      ["points", input.listing.sellingPoints ?? []],
    ] as [ListingPart, (string | undefined)[]][]
  )
    .map(([part, texts]) => ({ part, found: find(texts) }))
    .filter((part) => part.found.length > 0);
  if (parts.length) lines.push({ kind: "description", found: [...new Set(parts.flatMap((part) => part.found))], parts });
  if (input.flyerWords) {
    const words = find([input.flyerWords.headline, input.flyerWords.description, ...(input.flyerWords.points ?? [])]);
    if (words.length) lines.push({ kind: "flyerWords", found: words });
  }
  for (const post of input.posts) {
    if (!LIVE_OCCASIONS.includes(post.occasion)) continue;
    const found = find([post.text]);
    if (found.length) lines.push({ kind: "post", occasion: post.occasion, platform: post.platform, found });
  }
  for (const note of input.priceNotes) {
    const found = find([note.note]);
    if (found.length) lines.push({ kind: "priceNote", found, where: note.where });
  }
  return lines;
}

/** "$489,000" or "$489,000 and $499k". */
export function foundWords(found: string[]): string {
  return found.length <= 1 ? (found[0] ?? "") : `${found.slice(0, -1).join(", ")} and ${found[found.length - 1]}`;
}

const POST_NAMES: Record<SocialPlatform, string> = { facebook: "Facebook post", instagram: "Instagram post", short: "short post" };

/** Which tool on the property page fixes a line. */
export type PriceTool = "description" | "flyer" | "social" | "netSheet";

/**
 * What one detected line says, the link's words and the tool it opens. `flyerPrints`: the flyer prints the listing's
 * own words where the figure is (worked out on screen by the flyer's own rule).
 */
export function stillShowsWords(line: StillShows, currentCents: number, flyerPrints = false): { text: string; link: string; tool: PriceTool } {
  const now = formatPriceCents(currentCents);
  const says = foundWords(line.found);
  const write = `To write a new Price change post there, type “Now ${now}” as the new price: writing it costs about 4 cents, shown on its button.`;
  switch (line.kind) {
    case "description":
      return {
        text: `Your listing description says ${says}. The price is now ${now}.${flyerPrints ? " The flyer prints these words too." : ""}`,
        link: "Go to description",
        tool: "description",
      };
    case "flyerWords":
      return { text: `The flyer's own words say ${says}. The price is now ${now}.`, link: "Open the flyer", tool: "flyer" };
    case "post":
      return {
        text: `Your ${SOCIAL_OCCASIONS[line.occasion]} ${POST_NAMES[line.platform]} says ${says}. The price is now ${now}. ${write}`,
        link: "Open Social posts",
        tool: "social",
      };
    case "netSheet":
      return {
        text: `Your seller net sheet is worked out at ${says}. The price is now ${now}. If you gave the seller a net sheet PDF, it shows the old figure too.`,
        link: "Open the net sheet",
        tool: "netSheet",
      };
    case "priceNote": {
      const from =
        line.where.length === 2
          ? "Social posts and Picture posts fill in their new-price boxes from it"
          : line.where[0] === "social"
            ? "Social posts fills in its new-price box from it"
            : "Picture posts fills in its new-price line from it";
      return {
        text: `The new price typed for your Price change posts says ${says}, and ${from}. Change it to ${now} before you write or make a new one.`,
        link: "Open Social posts",
        tool: "social",
      };
    }
  }
}

/**
 * What each reminder says: true whether or not anything was downloaded, printed or made. `flyerShowsPrice` is the
 * flyer's price switch now; `otherPosts` each occasion of posts written before the latest change that Social posts
 * does not show on Live, with the earlier prices of this property its posts actually say.
 */
export function reminderWords(
  reminder: PriceReminder,
  input: { currentCents: number; flyerShowsPrice: boolean; otherPosts: OtherPosts },
): { text: string; link: string | null; tool: PriceTool | null } {
  const now = formatPriceCents(input.currentCents);
  switch (reminder) {
    case "flyer":
      return input.flyerShowsPrice
        ? {
            text: `A flyer with the price on it, downloaded or printed before the price changed to ${now}, shows an older price. The flyer here shows ${now}: download it again for anything you hand out.`,
            link: "Open the flyer",
            tool: "flyer",
          }
        : {
            text: `A flyer downloaded or printed before the price changed may show an older price. The flyer here does not show the price now.`,
            link: "Open the flyer",
            tool: "flyer",
          };
    case "pictures":
      return {
        text: "A picture post with the price on it, made before the price changed, shows an older price. Make it again in Picture posts: choose Price change and type the new price.",
        link: "Open Social posts",
        tool: "social",
      };
    case "reels":
      return {
        text: `A reel made with the price tag on before the price changed shows an older price. The reel maker in Social posts makes it again with ${now}, free.`,
        link: "Open Social posts",
        tool: "social",
      };
    case "otherPosts": {
      // What the posts actually say when an earlier price of this property is in them; otherwise only that they may.
      const posts = input.otherPosts;
      const unsure = posts.filter((one) => one.found.length === 0).map((one) => SOCIAL_OCCASIONS[one.occasion]);
      const verb = unsure.length ? "check" : "change";
      if (posts.length === 1) {
        const [one] = posts;
        return {
          text: one.found.length
            ? `Posts written before the change (${SOCIAL_OCCASIONS[one.occasion]}) say ${foundWords(one.found)}. They are not shown on Live: if you post one again, change the price in it first.`
            : `Posts written before the change (${SOCIAL_OCCASIONS[one.occasion]}) may show an earlier price. They are not shown on Live: if you post one again, check the price in it first.`,
          link: null,
          tool: null,
        };
      }
      const parts = [
        ...posts.filter((one) => one.found.length > 0).map((one) => `the ${SOCIAL_OCCASIONS[one.occasion]} posts say ${foundWords(one.found)}`),
        ...(unsure.length ? [`the ${foundWords(unsure)} posts may show an earlier price`] : []),
      ];
      const said = parts.join("; ");
      return {
        text: `Posts written before the change are not shown on Live. ${said.charAt(0).toUpperCase()}${said.slice(1)}. If you post one again, ${verb} the price in it first.`,
        link: null,
        tool: null,
      };
    }
    case "mls":
      return { text: `Change the price to ${now} in the MLS yourself. The sites that show your listing take it from there.`, link: null, tool: null };
  }
}

/** Posts written before the latest change for occasions Live does not show, each occasion with what its posts say. */
export type OtherPosts = { occasion: SocialOccasion; found: string[] }[];

/** Which reminders apply after a change. The flyer one always does: a flyer printed earlier may show the old price. */
export function remindersFor(input: { picturesShowPrice: boolean; photoCount: number; reelCount: number; otherOccasions: SocialOccasion[] }): PriceReminder[] {
  return PRICE_REMINDERS.filter((reminder) => {
    if (reminder === "pictures") return input.picturesShowPrice && input.photoCount > 0;
    if (reminder === "reels") return input.reelCount > 0;
    if (reminder === "otherPosts") return input.otherOccasions.length > 0;
    return true;
  });
}
