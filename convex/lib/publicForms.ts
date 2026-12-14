import type { Id } from "../_generated/dataModel";

import { RateLimiter, MINUTE, HOUR } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { OPEN_HOUSE_LIMIT_MESSAGE, OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE, OPEN_HOUSE_SIGN_INS_PER_MINUTE } from "./openHouseLimits";

export { OPEN_HOUSE_LIMIT_MESSAGE, OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE, OPEN_HOUSE_SIGN_INS_PER_MINUTE };

export function validatePublicContact(args: { name: string; email: string; phone?: string; message?: string }) {
  if (!args.name.trim() || args.name.length > 200) throw new Error("Enter a name of at most 200 characters");
  if (args.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email.trim())) throw new Error("Invalid email format");
  if ((args.phone?.length ?? 0) > 50 || (args.message?.length ?? 0) > 4000) throw new Error("Submission is too long");
}

export async function verifyPublicChallenge(token: string | undefined, action: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) throw new Error("This form is temporarily unavailable. Please contact the agent directly.");
  if (!token || token.length > 2048) throw new Error("Complete the verification and try again");
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", body: new URLSearchParams({ secret, response: token }),
  });
  const result = await response.json() as { success?: boolean; action?: string };
  if (!response.ok || !result.success || result.action !== action) throw new Error("Verification failed. Please try again.");
}

/** What the public pages say when a per-IP limit is reached (CLAUDE.md rule 5); what was typed stays on the page. */
export const CONTACT_LIMIT_MESSAGE = "Too many messages from this connection just now. Please wait a minute and try again.";
export const SEARCH_LIMIT_MESSAGE = "Too many searches just now. Please wait a minute and try again.";
export const OPEN_HOUSE_UNAVAILABLE_MESSAGE = "This open house link is unavailable.";
export const SITE_NOT_SET_UP_MESSAGE = "This agent website is not configured yet.";
export const PUBLIC_TRY_AGAIN_MESSAGE = "That did not go through. Please try again.";
export const PUBLIC_TOO_LARGE_MESSAGE = "That was too long to send. Please shorten it and try again.";
export const SEARCH_NOT_RUN_MESSAGE = "This search could not be run. Please change the filters and try again.";

/** The refusals a public form may show as they are; anything else (an internal error) gets the general line. */
const PUBLIC_REFUSALS = [
  "Enter a name of at most 200 characters",
  "Invalid email format",
  "Submission is too long",
  "This form is temporarily unavailable. Please contact the agent directly.",
  "Complete the verification and try again",
  "Verification failed. Please try again.",
  "Too many submissions. Please try again later.",
];

export function publicRefusal(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return PUBLIC_REFUSALS.find((known) => message.includes(known)) ?? PUBLIC_TRY_AGAIN_MESSAGE;
}


/**
 * The UTC day a visitor's count belongs to. Every key of visitorLimits starts with it (visitorKey), so a key of an
 * earlier day is never used again and the daily clear of earlier days' rows deletes nothing still in force.
 */
export const visitorDay = (now: number): string => new Date(now).toISOString().slice(0, 10);
export const visitorKey = (key: string, now: number = Date.now()): string => `${visitorDay(now)}:${key}`;

/**
 * Limits on one visitor (an address, an email or a phone in the key), at most ten minutes long: in their own copy of
 * the rate limiter, cleared once a day of earlier days' counts (rateLimit.clearOldVisitorCounts), so what visitors
 * are counted by is not kept for good. At midnight UTC a count starts again: one extra allowance a day, at most.
 *
 * Every use of it (limit, check, reset, getValue…) must pass a key made by visitorKey. A key without the day would be
 * used again on later days, so the daily clear, which goes by when a row was first made, would delete a count still
 * in force (a visitor's limit starting over), and that visitor's address, email or phone would be kept past its day.
 * The uses today: rateLimit.checkQrScan and checkPublicLimit, openHouseSignIn.store, and limitPublicSubmission below.
 */
export const visitorLimits = new RateLimiter(components.visitorLimits, {
  qrScan: { kind: "fixed window", rate: 30, period: MINUTE },
  // Per IP, always with the workspace in the key, so traffic on one agent's site never uses up another's.
  // Open house: key `${organizationId}:${code}:${ip}`; and across all of one workspace's open houses,
  // `${organizationId}:${ip}`, so one address cannot flood every open house.
  openHouseIp: { kind: "fixed window", rate: OPEN_HOUSE_SIGN_INS_PER_MINUTE, period: MINUTE },
  openHouseIpAllCodes: { kind: "fixed window", rate: OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE, period: MINUTE },
  // Each email and phone at one open house, `${code}:${person}`.
  openHousePerson: { kind: "fixed window", rate: 3, period: 10 * MINUTE },
  // Contact form and portal search: key `${organizationId}:${ip}`.
  contactIp: { kind: "fixed window", rate: 3, period: MINUTE },
  searchIp: { kind: "fixed window", rate: 60, period: MINUTE },
  // The contact form: one email, `${organizationId}:${email}`.
  publicEmail: { kind: "fixed window", rate: 3, period: 10 * MINUTE },
});

export const submissionLimits = new RateLimiter(components.rateLimiter, {
  // One open house, from any address: key the code. Apart from the contact form's, so a flood at one open house closes
  // neither that form nor another open house.
  openHouseCode: { kind: "fixed window", rate: 60, period: 10 * MINUTE },
  // The contact form, from any address: all of one workspace's.
  publicOrganization: { kind: "fixed window", rate: 100, period: 10 * MINUTE },
  // The unsubscribe link. A valid link is never refused: past this many uses of one link a minute, the stop it
  // already made stands and nothing more is written. Only links that fail verification count per IP.
  unsubscribeToken: { kind: "fixed window", rate: 10, period: MINUTE },
  unsubscribeBadLinkIp: { kind: "fixed window", rate: 30, period: MINUTE },
  // "Email me again" sends an email: at most one an hour and three a day to an address.
  emailAgainHour: { kind: "fixed window", rate: 1, period: HOUR },
  emailAgainDay: { kind: "fixed window", rate: 3, period: 24 * HOUR },
});

export async function limitPublicSubmission(ctx: MutationCtx, organizationId: string, email: string) {
  const organization = await submissionLimits.limit(ctx, "publicOrganization", { key: organizationId });
  if (!organization.ok) throw new Error("Too many submissions. Please try again later.");
  const address = await visitorLimits.limit(ctx, "publicEmail", { key: visitorKey(`${organizationId}:${email.trim().toLowerCase()}`) });
  if (!address.ok) throw new Error("Too many submissions. Please try again later.");
}

/**
 * The living contact whose main email is this one, in any capitals or spacing, read through the email index
 * only (never the whole workspace). Every write saves main emails lower-cased and trimmed; contacts saved
 * before that are found once contacts:normalizeLegacyEmails has run (docs/deployment-guide.md).
 */
export async function findPublicContactByEmail(ctx: MutationCtx, organizationId: Id<"organizations">, email: string) {
  const normalized = email.trim().toLowerCase();
  return await ctx.db.query("contacts").withIndex("by_organizationId_email", q =>
    q.eq("organizationId", organizationId).eq("primaryEmail", normalized)
  ).filter(q => q.eq(q.field("deletedAt"), undefined)).first();
}
