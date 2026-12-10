/**
 * Signing in online at an open house: one set of rules and words for the public page, the server and the tests, so it
 * must not import server code. What a visitor is told never depends on whether the agent already knows them.
 */
import { VISITOR_LIMITS, isRealDate, utcDay } from "./openHouseVisits";

/** The answers to "When are you looking to buy?". Leaving it empty is fine. */
export const BUYING_TIMELINES = ["immediately", "1-3 months", "3-6 months", "6-12 months", "just looking"] as const;
export type BuyingTimeline = (typeof BUYING_TIMELINES)[number];

export type SignInForm = { name: string; email: string; phone: string };
export type SignInBox = keyof SignInForm;

export const SIGN_IN_MESSAGES = {
  name: "Enter your name.",
  nameLong: `A name can be up to ${VISITOR_LIMITS.name} characters.`,
  neither: "Enter your email or your phone number. One of the two is enough.",
  email: "That email does not look complete. Check it, or clear it and give a phone number instead.",
  phone: "That phone number does not look complete. Check it, or clear it and give an email instead.",
} as const;

/** The whole answer to a sign-in that went through, whoever signed in. */
export const SIGNED_IN = "Thank you. You are signed in.";
/** On any day but the open house's own. */
export const SIGN_IN_CLOSED = "Sign-in for this open house is closed.";
/** The list of visitors a house keeps is at its limit: the agent can still write them down. */
export const SIGN_IN_FULL = "The sign-in list for this house is full. Please give your name to the agent.";

const digits = (phone: string) => phone.replace(/[^0-9]/g, "").length;

/** What is wrong with each box, in the visitor's words. */
export function signInProblems(form: SignInForm): Partial<Record<SignInBox, string>> {
  const { name, email, phone } = cleanSignIn(form);
  const problems: Partial<Record<SignInBox, string>> = {};
  if (!name) problems.name = SIGN_IN_MESSAGES.name;
  else if (name.length > VISITOR_LIMITS.name) problems.name = SIGN_IN_MESSAGES.nameLong;
  if (!email && !phone) problems.email = SIGN_IN_MESSAGES.neither;
  if (email && (email.length > VISITOR_LIMITS.email || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))) problems.email = SIGN_IN_MESSAGES.email;
  if (phone && (phone.length > VISITOR_LIMITS.phone || digits(phone) < 7 || digits(phone) > 15)) problems.phone = SIGN_IN_MESSAGES.phone;
  return problems;
}

/** As it is kept: one line each, without < or > (a name is never markup), the email lower-cased, empty boxes left out. */
export function cleanSignIn(form: SignInForm): { name: string; email?: string; phone?: string } {
  const line = (value: string) => value.replace(/[\u0000-\u001f\u007f<>]+/g, " ").replace(/\s+/g, " ").trim();
  const email = form.email.trim().toLowerCase();
  const phone = line(form.phone);
  return { name: line(form.name), ...(email ? { email } : {}), ...(phone ? { phone } : {}) };
}

/** What a new contact's notes say of their answers; nothing when they did not pick a time. */
export function timelineNote(timeline?: string, preApproved?: boolean): string | undefined {
  return timeline ? `Buying timeline: ${timeline}${preApproved ? " (Pre-approved)" : ""}` : undefined;
}

/**
 * Whether sign-ins are taken for this open house at this moment: while its day is today anywhere in the world, since
 * the server does not know the house's time zone. In Florida that is from early morning the day before to about seven
 * the morning after.
 */
export function signInOpen(openHouseOn: string, now: number): boolean {
  return isRealDate(openHouseOn) && openHouseOn >= utcDay(now - 12 * 3_600_000) && openHouseOn <= utcDay(now + 14 * 3_600_000);
}
