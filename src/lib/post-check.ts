import {
  SOCIAL_PLATFORMS,
  type SocialPlatform,
  type SocialPurpose,
} from "../../convex/lib/propertyStages";

/**
 * The check before posting: does this post, or this reel, do what the agent
 * is posting it for? Worked out on the page from the words and the ticked
 * shots, so it is free and changes as the agent types.
 *
 * Each line is something the agent can see and fix. `ok: false` is advice,
 * never a block: the agent can still copy the post or make the reel.
 */
export type Check = { ok: boolean; label: string; fix?: string };

/** Instagram shows about this much of a caption before "more". */
const INSTAGRAM_FIRST_LINE = 125;
// "text" counts only as an ask ("text me", "text 239…"), not as the noun.
const ASK = /\b(message|dm|contact|call|text (?:me|us|\(?\d)|email|comment|rsvp|book|schedule|reach out|get in touch|stop by|come by|come see|join (me|us)|visit|tap|click)\b/gi;
const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu;
const LINK = /\b(https?:\/\/|www\.)\S+|\b[\w-]+\.(com|net|org|io|co|realtor|homes)\b/i;

/** The post without its hashtags, and its hashtags. */
function parts(text: string) {
  const tags = text.match(HASHTAG) ?? [];
  const body = text.replace(HASHTAG, " ").trim();
  const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
  return { tags, body, lines };
}

export function postChecks(
  platform: SocialPlatform,
  purpose: SocialPurpose,
  text: string,
  options: { priceShown: boolean },
): Check[] {
  const { name, maxChars } = SOCIAL_PLATFORMS[platform];
  const { tags, body, lines } = parts(text);
  const first = lines[0] ?? "";
  const last = lines[lines.length - 1] ?? "";
  const asks = body.match(ASK)?.length ?? 0;
  const checks: Check[] = [];

  if (purpose === "engage") {
    checks.push({
      ok: last.includes("?"),
      label: "Ends with a question people can answer",
      fix: "End with a short question about the home, such as which room they would pick.",
    });
    checks.push({
      ok: asks <= 1,
      label: "Does not push for a call",
      fix: "A post to engage works without a sales ask. Keep one way to reach you at most.",
    });
  }
  if (purpose === "prompt") {
    checks.push({
      ok: asks >= 1,
      label: "Asks for one thing",
      fix: "Say the one thing to do: message you, come on Saturday, book a showing.",
    });
    checks.push({
      ok: asks <= 2 && !last.includes("?"),
      label: "The ask comes once, at the end",
      fix: "Keep a single ask in the last line, and drop any question.",
    });
  }
  if (purpose === "inform") {
    if (options.priceShown) {
      checks.push({ ok: /\$\s?\d/.test(body), label: "Says the price", fix: "Add the price, or switch the price off above." });
    }
    checks.push({
      ok: /\bbed/i.test(body) && /\bbath/i.test(body),
      label: "Gives the bedrooms and bathrooms",
      fix: "Add the bedrooms and bathrooms near the top.",
    });
    checks.push({ ok: asks >= 1, label: "Ends with how to reach you", fix: "End with how to reach you." });
  }

  if (platform === "instagram") {
    checks.push({
      ok: first.length > 0 && first.length <= INSTAGRAM_FIRST_LINE,
      label: "The first line fits before “more”",
      fix: `Instagram shows about ${INSTAGRAM_FIRST_LINE} characters before “more”. The first line is ${first.length}.`,
    });
    checks.push({
      ok: tags.length >= 3 && tags.length <= 10,
      label: "Has 3 to 10 hashtags",
      fix: tags.length < 3 ? "Add three or more hashtags at the end." : "Cut the hashtags to 10 or fewer.",
    });
    checks.push({ ok: !LINK.test(body), label: "No web link", fix: "Links cannot be clicked in an Instagram caption. Take it out." });
  }
  if (platform === "facebook") {
    checks.push({ ok: tags.length <= 2, label: "Few or no hashtags", fix: "Facebook posts read better with no hashtags." });
    checks.push({ ok: lines.length >= 2, label: "Broken into short paragraphs", fix: "Split it into two short paragraphs." });
  }
  if (platform === "short") {
    checks.push({ ok: text.trim().length <= 240, label: "240 characters or fewer", fix: `It is ${text.trim().length}. Shorten it.` });
  }
  checks.push({
    ok: text.length <= maxChars,
    label: `Fits ${name}`,
    fix: `${name} takes ${maxChars.toLocaleString("en-US")} characters at most.`,
  });
  return checks;
}

export type ReelShot = { id: string; number: number; room: string; inside: boolean; weak: boolean };

/**
 * A reel's shots against what holds viewers in listing videos: a brief look at
 * the front first, mostly rooms, one shot a room, nothing that rarely helps,
 * and about the number of shots the reason for posting wants.
 */
export function reelChecks(shots: ReelShot[], chosenIds: string[], wanted: number, music: string): Check[] {
  const chosen = shots.filter((shot) => chosenIds.includes(shot.id));
  if (chosen.length < 2) return [];
  const named = chosen.filter((shot) => shot.room);
  const checks: Check[] = [
    {
      ok: chosen[0].id === shots[0]?.id,
      label: "Opens on the film’s first shot",
      fix: "Tick shot 1: the film opens on the front of the home, and a reel that starts there is easier to follow.",
    },
    {
      ok: Math.abs(chosen.length - wanted) <= 2,
      label: `About ${wanted} shots`,
      fix: chosen.length > wanted
        ? `It has ${chosen.length}. Shorter shots and fewer of them hold people better: untick the weakest.`
        : `It has ${chosen.length}. Add a room or two so it shows the home.`,
    },
  ];
  if (named.length) {
    const inside = chosen.filter((shot) => shot.inside).length;
    checks.push({
      ok: inside * 2 >= chosen.length,
      label: "Mostly inside the home",
      fix: "Rooms hold viewers longer than outside views. Swap an outside shot for a room.",
    });
    const seen = new Set<string>();
    const twice = named.find((shot) => (seen.has(shot.room.toLowerCase()) ? true : (seen.add(shot.room.toLowerCase()), false)));
    checks.push({
      ok: !twice,
      label: "One shot of each room",
      fix: twice ? `${twice.room} is in twice. Keep its better shot.` : undefined,
    });
    const weak = chosen.find((shot) => shot.weak);
    checks.push({
      ok: !weak,
      label: "No room that rarely helps",
      fix: weak ? `Shot ${weak.number} is ${weak.room.toLowerCase()}. Secondary baths, closets and garages rarely help a reel.` : undefined,
    });
  }
  checks.push({
    ok: Boolean(music),
    label: music ? "Has music" : "Has sound",
    fix: "Choose a music track: a silent reel is shown to fewer people.",
  });
  return checks;
}
