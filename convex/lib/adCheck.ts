/**
 * A check on the words of an advertisement before it leaves Estate Vision.
 *
 * Three things, taken from the rules a Florida agent answers for:
 *   - the brokerage's name is on it (Fla. Admin. Code 61J2-10.025);
 *   - the words describe the property, not the people who might live in it or
 *     near it (the Fair Housing Act and Fla. Stat. 760.23);
 *   - the numbers in the words match the property's record.
 *
 * It is a word and number check, not a legal review. It cannot know what it
 * was not written to look for, so the agent still reads the flyer; what it
 * finds is shown with the reason, and the agent decides.
 */

export type AdFlag = {
  kind: "brokerage" | "fair_housing" | "fact";
  /** "stop": the item may not be made until it is fixed. "look": the agent reads it and decides. */
  level: "stop" | "look";
  /** The words found, as written. Empty for something missing. */
  found: string;
  why: string;
};

export type AdFacts = { listPrice?: number; beds?: number; baths?: number; sqft?: number; yearBuilt?: number };

const describePeople = "Describe the home, not who it suits. Fair housing law covers race, colour, religion, sex, disability, familial status and national origin.";

/**
 * Wording that points at people or at the character of an area. There is no
 * official list of banned words; these are the phrases the trade's own
 * guidance warns about most often.
 */
const FAIR_HOUSING: { pattern: RegExp; why: string }[] = [
  { pattern: /\b(?:perfect|ideal|great|suited|suitable|designed|made)\s+for\s+(?:a\s+|an\s+|the\s+)?(?:young\s+|growing\s+|large\s+|small\s+|active\s+|single\s+|professional\s+|retired\s+|mature\s+|older\s+)*(?:famil(?:y|ies)|couples?|singles?|bachelors?|retirees?|seniors?|professionals?|executives?|newlyweds?|empty[\s-]nesters?|kids|children|students?|adults?)\b/i, why: `This says who the home is for. ${describePeople}` },
  { pattern: /\b(?:empty[\s-]nesters?|newlyweds?|bachelor(?:\s+pad)?|retirees?|senior\s+citizens?|mature\s+(?:adults?|persons?|individuals?|couples?)|young\s+(?:couples?|professionals?|famil(?:y|ies)))\b/i, why: `This names a kind of buyer. ${describePeople}` },
  { pattern: /\b(?:no|without)\s+(?:kids|children|teenagers|students)\b|\b(?:adults?[\s-]only|adult\s+(?:community|living|building)|child[\s-]free|singles\s+only|couples\s+only)\b/i, why: "This reads as shutting out families with children, which is familial status under fair housing law. A lawful 55-and-over community should be named as exactly that." },
  { pattern: /\bfamily[\s-](?:friendly|oriented|neighbou?rhood|community|area)\b|\b(?:great|good|perfect)\s+for\s+(?:raising|bringing\s+up)\b/i, why: `This describes who lives in the area, not the property. ${describePeople}` },
  { pattern: /\b(?:safe|secure|crime[\s-]free|low[\s-]crime|desirable|respectable|prestigious|upscale)\s+(?:neighbou?rhood|community|area|street|part\s+of\s+town)\b/i, why: "A judgement about an area can read as a signal about who lives there (steering). State facts instead: a gated entrance, a cul-de-sac, the distance to the beach." },
  { pattern: /\bexclusive\b|\brestricted\s+(?:community|neighbou?rhood)\b|\bprivate\s+community\b/i, why: "\"Exclusive\" and \"restricted\" can read as keeping certain people out. Say what is actually there, such as a gated entrance or a members' club." },
  { pattern: /\b(?:christian|catholic|jewish|muslim|hindu|protestant|mormon|baptist)\b|\b(?:near|close\s+to|walking\s+distance\s+(?:to|from)|steps\s+from|next\s+to)\s+(?:a\s+|the\s+)?(?:church|synagogue|mosque|temple|parish|cathedral)\b/i, why: "Mentioning a religion or a place of worship can read as a religious preference." },
  { pattern: /\b(?:able[\s-]bodied|no\s+wheelchairs?|not\s+(?:suitable|suited)\s+for\s+(?:the\s+)?(?:disabled|handicapped)|must\s+be\s+(?:healthy|able\s+to\s+climb))\b/i, why: "This reads as shutting out people with a disability. Describe the feature instead, such as \"second-floor unit, stairs only\"." },
  { pattern: /\b(?:integrated|ethnic|white|black|hispanic|latino|asian|american[\s-]born|english[\s-]speaking)\s+(?:neighbou?rhood|community|area|famil(?:y|ies)|buyers?|residents?|people)\b|\b(?:men|women|males?|females?)\s+only\b/i, why: "This refers to race, national origin or sex. Fair housing law forbids stating a preference about any of them." },
  { pattern: /\b(?:man\s+cave|mother[\s-]in[\s-]law\s+(?:suite|apartment|quarters)|his\s+and\s+hers?|bachelor\s+pad)\b/i, why: "Many brokerages now avoid this phrase because it ties a room to a sex or a family role. A plain name works better: bonus room, guest suite, dual closets." },
];

const money = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;

/** "$389,000", "$389k", "$1.2 million", "389,000 dollars" as dollars. */
function prices(text: string): { found: string; value: number }[] {
  const out: { found: string; value: number }[] = [];
  for (const match of text.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k\b|m\b|million\b|thousand\b)?/gi)) {
    const base = Number(match[1].replace(/,/g, ""));
    const unit = (match[2] ?? "").toLowerCase();
    const value = unit === "k" || unit === "thousand" ? base * 1e3 : unit === "m" || unit === "million" ? base * 1e6 : base;
    out.push({ found: match[0].trim(), value });
  }
  return out;
}

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const COUNT = String.raw`(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)`;

function counts(text: string, noun: string): { found: string; value: number }[] {
  const pattern = new RegExp(String.raw`\b${COUNT}(?:\s+and\s+a\s+half|\s*½)?[\s-]*(?:full\s+)?${noun}`, "gi");
  return [...text.matchAll(pattern)].map((match) => {
    const raw = match[1].toLowerCase();
    const half = /half|½/i.test(match[0]) ? 0.5 : 0;
    return { found: match[0].trim(), value: (NUMBER_WORDS[raw] ?? Number(raw)) + half };
  });
}

/**
 * Check the words of one advertisement. `texts` are the pieces an agent can
 * type or the assistant can write (headline, description, bullet points).
 */
export function checkAd(input: { texts: (string | undefined)[]; facts: AdFacts; brokerageName?: string; showsPrice?: boolean }): AdFlag[] {
  const flags: AdFlag[] = [];
  if (!input.brokerageName?.trim()) {
    flags.push({
      kind: "brokerage",
      level: "stop",
      found: "",
      why: "Your brokerage's name is missing. Florida requires the brokerage's licensed name on every advertisement. Add it in Personalize.",
    });
  }
  const seen = new Set<string>();
  const add = (flag: AdFlag) => {
    const key = `${flag.kind}:${flag.found.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      flags.push(flag);
    }
  };
  for (const text of input.texts) {
    if (!text?.trim()) continue;
    for (const rule of FAIR_HOUSING) {
      const match = text.match(rule.pattern);
      if (match) add({ kind: "fair_housing", level: "look", found: match[0], why: rule.why });
    }
    const { facts } = input;
    const wrong = (found: string, said: string, record: string) =>
      add({ kind: "fact", level: "look", found, why: `The words say ${said}, but the property's record says ${record}. Change whichever is wrong.` });
    if (facts.beds) {
      for (const hit of counts(text, String.raw`(?:bed(?:room)?s?\b|br\b)`)) {
        if (hit.value !== facts.beds) wrong(hit.found, `${hit.value} bedrooms`, `${facts.beds}`);
      }
    }
    if (facts.baths) {
      for (const hit of counts(text, String.raw`(?:bath(?:room)?s?\b|ba\b)`)) {
        // "2 bathrooms" is a fair way to describe 2.5; a different whole number is not.
        if (hit.value !== facts.baths && hit.value !== Math.floor(facts.baths)) wrong(hit.found, `${hit.value} bathrooms`, `${facts.baths}`);
      }
    }
    if (facts.sqft) {
      for (const match of text.matchAll(/\b(\d{1,2},\d{3}|\d{3,5})\s*(?:sq\.?\s*ft\.?|square\s+f(?:ee|oo)t|sf\b)/gi)) {
        const value = Number(match[1].replace(/,/g, ""));
        // Rounded figures ("about 1,700 square feet") are normal; more than 3% out is a different number.
        if (Math.abs(value - facts.sqft) / facts.sqft > 0.03) wrong(match[0].trim(), `${value.toLocaleString("en-US")} square feet`, facts.sqft.toLocaleString("en-US"));
      }
    }
    if (facts.yearBuilt) {
      for (const match of text.matchAll(/\b(?:built|constructed)\s+in\s+((?:18|19|20)\d{2})\b/gi)) {
        if (Number(match[1]) !== facts.yearBuilt) wrong(match[0], `built in ${match[1]}`, `${facts.yearBuilt}`);
      }
    }
    if (facts.listPrice) {
      for (const hit of prices(text)) {
        // Only figures the size of a house price: "$120 a month" is an HOA fee, not the asking price.
        if (hit.value >= 50_000 && Math.abs(hit.value - facts.listPrice) / facts.listPrice > 0.005) {
          wrong(hit.found, hit.found, `an asking price of ${money(facts.listPrice)}`);
        }
      }
    }
  }
  return flags;
}
