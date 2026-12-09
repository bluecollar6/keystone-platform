/**
 * Open house visitors typed in from the paper sign-in sheet. One set of rules for the server, the screen and the
 * tests. Nothing here sends anything, enrols anyone or records consent: a visitor typed in from paper has agreed to
 * nothing (texting consent comes only from the person, through a form: convex/consent.ts).
 */

/** A property holds up to this many visitors. */
export const OPEN_HOUSE_VISITS_MAX = 500;
export const VISITOR_LIMITS = { name: 120, email: 254, phone: 40 } as const;

/** The boxes as typed. `date` is the open house date ("YYYY-MM-DD"), or "" for none picked. */
export type VisitorForm = { name: string; email: string; phone: string; date: string };
export type VisitorBox = keyof VisitorForm;

export const VISITOR_MESSAGES = {
  nameMissing: "Enter the visitor's name as it is on the sheet.",
  nameLong: `A name can be up to ${VISITOR_LIMITS.name} characters.`,
  neither: "Enter an email or a phone number: one of the two is enough.",
  email: "That email does not look complete. Check the sheet, or clear it: a visitor can be added with a phone, or with the name only.",
  phone: "That phone number does not look complete. Check the sheet, or clear it: a visitor can be added with an email, or with the name only.",
  dateMissing: "Pick the date of the open house.",
  dateReal: "Pick a real date.",
  dateFuture: "The open house date cannot be after today.",
} as const;

/** The cleaned visitor: trimmed, the email lower-cased, empty boxes left out. */
export type CleanVisitor = { name: string; email?: string; phone?: string; visitedOn: string };

export function isRealDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 2000 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** "Saturday, December 12, 2026", read as the calendar date it is (never shifted by a time zone). */
export function visitDateLabel(date: string): string {
  if (!isRealDate(date)) return date;
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Saturday, December 12, 2026: 6 visitors". */
export function visitorCountLine(date: string, count: number): string {
  return `${visitDateLabel(date)}: ${count} visitor${count === 1 ? "" : "s"}`;
}

const digits = (phone: string) => phone.replace(/[^0-9]/g, "").length;

/**
 * What is wrong with each box, in plain words. `latest` is the last date allowed ("YYYY-MM-DD"): today on the screen,
 * a day past today on the server (whose clock is not the agent's time zone).
 */
/**
 * What is wrong with a visitor typed in. With `nameOnly`, a visitor with neither an email nor a phone is allowed
 * (the agent said the sheet has none they can read); without it, one of the two is asked for.
 */
export function visitorProblems(
  form: VisitorForm,
  latest: string,
  { nameOnly = false }: { nameOnly?: boolean } = {},
): Partial<Record<VisitorBox, string>> {
  const problems: Partial<Record<VisitorBox, string>> = {};
  const name = form.name.trim();
  const email = form.email.trim();
  const phone = form.phone.trim();
  if (!name) problems.name = VISITOR_MESSAGES.nameMissing;
  else if (name.length > VISITOR_LIMITS.name) problems.name = VISITOR_MESSAGES.nameLong;
  if (!email && !phone && !nameOnly) problems.email = VISITOR_MESSAGES.neither;
  if (email && (email.length > VISITOR_LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) problems.email = VISITOR_MESSAGES.email;
  if (phone && (phone.length > VISITOR_LIMITS.phone || digits(phone) < 7 || digits(phone) > 15)) problems.phone = VISITOR_MESSAGES.phone;
  if (!form.date) problems.date = VISITOR_MESSAGES.dateMissing;
  else if (!isRealDate(form.date)) problems.date = VISITOR_MESSAGES.dateReal;
  else if (form.date > latest) problems.date = VISITOR_MESSAGES.dateFuture;
  return problems;
}

export function cleanVisitor(form: VisitorForm): CleanVisitor {
  const email = form.email.trim().toLowerCase();
  const phone = form.phone.trim();
  return { name: form.name.trim(), ...(email ? { email } : {}), ...(phone ? { phone } : {}), visitedOn: form.date };
}

/** "YYYY-MM-DD" of a moment, in UTC. */
export function utcDay(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/**
 * The agent's today, as their screen sent it, when it can be a real calendar's today somewhere (clocks run from 12
 * hours behind UTC to 14 ahead); otherwise the earliest today anywhere, so a day is never taken as past too soon.
 */
export function agentToday(sent: string | undefined, now: number): string {
  const earliest = utcDay(now - 12 * 3_600_000);
  const latest = utcDay(now + 14 * 3_600_000);
  return sent && /^\d{4}-\d{2}-\d{2}$/.test(sent) && sent >= earliest && sent <= latest ? sent : earliest;
}

/** The checklist step a visitor typed in from a past (or today's) open house ticks, once. */
export const OPEN_HOUSE_HELD_STEP = "open_house_held";

/** Said under the visitor just added, when adding them ticked the step. */
export const OPEN_HOUSE_HELD_TICKED = "“First open house held” is now ticked on this property's checklist. You can untick it there.";

/** Whether a visitor on the list can be texted, in the order of smsBlockReason's reasons (convex/lib/smsConsent.ts). */
export const VISITOR_TEXTING = ["agreed", "askedNot", "marketingStopped", "notAgreed", "removed"] as const;
export type VisitorTexting = (typeof VISITOR_TEXTING)[number];

/**
 * When the workspace cannot text anyone yet (smsBlockReason's last reason): said once, above the list. It is also
 * the page's one statement that a tick on paper is not agreeing. Under each visitor, then, only what adds to it
 * (TEXTING_OFF_VISITOR_LINES).
 */
export const TEXTING_OFF_LINE =
  "Nobody on this list can be texted yet. Texting is not switched on, and a visitor has to agree on the online sign-in form, which is not available yet: a tick on paper does not count.";

/**
 * Where a visitor agrees to texts. True today (the online sign-in form is not open to the public yet); change it
 * when that form opens (#19 slice 2).
 */
export const TEXTING_AGREE_WHERE = "Agreeing happens on the online sign-in form, which is not available yet.";
export const AGREED_TEXTING_OFF = "Agreed to texts by form.";

/** Under a visitor while texting is not switched on: only a line that adds to TEXTING_OFF_LINE. */
export const TEXTING_OFF_VISITOR_LINES: Partial<Record<VisitorTexting, string>> = {
  agreed: AGREED_TEXTING_OFF,
  askedNot: "Asked not to be texted.",
  marketingStopped: "Marketing is stopped for them, so texts are off too.",
};

/** The line under each visitor: one for every state, never a blank. */
export const VISITOR_TEXTING_LINES: Record<VisitorTexting, string> = {
  agreed: "Can be texted: they agreed by form.",
  askedNot: "Cannot be texted: they asked not to be texted.",
  marketingStopped: "Cannot be texted: marketing is stopped for them, so texts are off too.",
  notAgreed: `Cannot be texted: they have not agreed. ${TEXTING_AGREE_WHERE}`,
  removed: "Cannot be texted: the contact was removed.",
};

/**
 * The texting line under one visitor, or null when it would add nothing: while texting is off, only a refusal or
 * an agreement on record; and never anything about agreeing for a visitor with no phone.
 */
export function visitorTextingLine(state: VisitorTexting, textingSetUp: boolean, hasPhone: boolean): string | null {
  const aboutAgreeing = state === "agreed" || state === "notAgreed";
  if (!hasPhone && aboutAgreeing) return null;
  if (!textingSetUp) return TEXTING_OFF_VISITOR_LINES[state] ?? null;
  return VISITOR_TEXTING_LINES[state];
}

/** A name's words, for comparing: lower case, punctuation gone (an apostrophe joins, anything else splits). */
function wordsOf(name: string, { marks = false }: { marks?: boolean } = {}): string[] {
  // Accents aside ("Jose" is "José"), unless asked to keep them.
  const letters = marks ? name : name.normalize("NFD").replace(/\p{M}/gu, "");
  return letters
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}
function nameWords(name: string, options?: { marks?: boolean }): string[] {
  return wordsOf(name, options).sort();
}

/**
 * Whether the first word on the sheet is the contact's first or last word ("Ana" and "Ana Ruiz", "Ruiz" and
 * "Ana Ruiz"): only to put the likelier contacts first when the agent is asked, never to pick one.
 */
export function firstWordMatches(sheetName: string, contactName: string): boolean {
  const [first] = wordsOf(sheetName);
  const words = wordsOf(contactName);
  return Boolean(first) && (words[0] === first || words[words.length - 1] === first);
}

/**
 * Whether two names are the same name: capitals, spacing, punctuation and accents aside, and the words in either
 * order ("Delgado, Rosa" is "Rosa Delgado", "Jose Ruiz" is "José Ruiz"). Nothing cleverer: "Rosa" is not
 * "Rosa Delgado". With `marks`, accents count: for where a match attaches a visit without asking.
 */
export function sameName(a: string, b: string, options?: { marks?: boolean }): boolean {
  const left = nameWords(a, options);
  const right = nameWords(b, options);
  return left.length > 0 && left.length === right.length && left.every((word, at) => word === right[at]);
}

/** How long the scoring job looks back for new activity (convex/scoring.ts, processRecentActivity), and a margin. */
const SCORER_LOOKS_BACK_MS = 15 * 60 * 1000;
const MARGIN_MS = 60 * 1000;

/**
 * When a paper visit goes on the contact's activity: midday (UTC) of the open house day, so the timeline shows the
 * visit's date and not the day it was typed in, and never inside the scoring job's look-back, so typing in a
 * sheet never makes the job look at the contact again. A visit typed in on the day itself, before midday, goes
 * just outside the look-back instead.
 */
export function paperVisitStamp(visitedOn: string, now: number): number {
  return Math.min(Date.parse(`${visitedOn}T12:00:00Z`), now - SCORER_LOOKS_BACK_MS - MARGIN_MS);
}

/**
 * A phone as the list shows it: a US number in one form, "(239) 555-0188", however it was typed. Display only (the
 * contact keeps what was typed). Anything else (another country, an odd length, letters) is shown as typed.
 */
export function displayPhone(phone: string): string {
  const typed = phone.trim();
  if (!/^\+?[0-9\s().-]+$/.test(typed)) return typed;
  let number = typed.replace(/[^0-9]/g, "");
  if (typed.startsWith("+") && !number.startsWith("1")) return typed;
  if (number.length === 11 && number.startsWith("1")) number = number.slice(1);
  if (number.length !== 10) return typed;
  return `(${number.slice(0, 3)}) ${number.slice(3, 6)}-${number.slice(6)}`;
}
