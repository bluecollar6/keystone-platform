import type { Doc } from "../_generated/dataModel";
import { linkSecretReady } from "./unsubscribeToken";
import { PLATFORM_DOMAIN, isStandInAddress } from "./platformDomain";
import { TEMPLATE_LIMITS, bodyIsEmpty, byteSize, templateProblem } from "./templateText";
import { verifiedEmail } from "./verifiedDomains";

/**
 * Whether a workspace may send marketing email (newsletters and follow-ups)
 * at all. Every one must carry a working unsubscribe link (the signing secret
 * and the server's public address are set up) and the workspace's mailing
 * address. No Convex server imports, so mutations and actions both use it.
 */

/** The longest mailing address kept. */
export const MAILING_ADDRESS_MAX = 300;

export type MarketingProblem = "link_not_set_up" | "email_not_set_up" | "web_address_not_set_up" | "no_mailing_address";

export const LINK_NOT_SET_UP_MESSAGE =
  "Marketing emails cannot be sent yet: the unsubscribe link every email must carry is not set up on the server. Nothing was sent.";
export const EMAIL_SERVICE_NOT_SET_UP_MESSAGE =
  "Marketing emails cannot be sent yet: the email service is not set up on the server. Nothing was sent.";
export const NO_WEB_ADDRESS_MESSAGE =
  "Marketing emails cannot be sent yet: the product's own web address is not set up, so the unsubscribe link in them would not work. This is ours to do, not yours. Nothing was sent.";
export const NO_MAILING_ADDRESS_MESSAGE =
  "Add your mailing address in Settings → Mailing address for your emails. The law requires it at the bottom of every marketing email, so nothing can be sent until it is filled in.";

export function marketingProblemMessage(problem: MarketingProblem): string {
  if (problem === "link_not_set_up") return LINK_NOT_SET_UP_MESSAGE;
  if (problem === "web_address_not_set_up") return NO_WEB_ADDRESS_MESSAGE;
  return problem === "email_not_set_up" ? EMAIL_SERVICE_NOT_SET_UP_MESSAGE : NO_MAILING_ADDRESS_MESSAGE;
}

/**
 * Whether the email service (Resend) is set up on the server. Every email we send (marketing, and the
 * confirmation emails of the unsubscribe pages) checks this before anything is counted, locked, advanced or
 * said to be sent.
 */
export function emailServiceReady(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim());
}

type Sender = Pick<Doc<"organizations">, "subdomain" | "customDomain" | "resendDomainVerified" | "emailVerificationSource">;

/** The address a workspace's one-to-one emails go out from. */
export function senderAddress(org: Sender): string {
  return verifiedEmail(org) && org.customDomain ? `noreply@${org.customDomain}` : `${org.subdomain}@mail.${PLATFORM_DOMAIN}`;
}

/** Whether a one-to-one email can go at all: the email service is set up, and the sender is not on the stand-in web address. */
export function oneToOneReady(org: Sender, env: Record<string, string | undefined> = process.env): boolean {
  return emailServiceReady(env) && !isStandInAddress(senderAddress(org).split("@")[1]);
}

/** What the agent's one-to-one email says when sending is not set up. */
export const COMPOSE_EMAIL_SERVICE_REFUSAL = "This email cannot be sent yet: sending email from here is not set up. Nothing was sent.";

/** What is wrong with a one-to-one email's words, or null: the same limits as an email template. */
export function composeProblem(subject: string, body: string): string | null {
  const problem = templateProblem("subject", subject);
  if (problem) return problem;
  if (bodyIsEmpty(body)) return "Write the email.";
  return byteSize(body) > TEMPLATE_LIMITS.body ? "The email is too long. Shorten it." : null;
}

/** What the unsubscribe page says when the "Email me again" confirmation email cannot go. */
export const AGAIN_NOT_SENT_MESSAGE = "The email could not be sent. Please try again later.";

/**
 * Everything that stops this workspace sending marketing email now, so a screen can list it all at once: the link's
 * signing and its server address, the email service, the product's own web address, and the mailing address.
 *
 * The web address: while it is the stand-in, the unsubscribe link people see would open somebody else's site
 * (linkBaseUrl), whatever address the workspace sends from; and one without a web address of its own would send from
 * the stand-in too. So nothing goes.
 */
export function marketingProblems(
  org: Pick<Doc<"organizations">, "subdomain" | "physicalAddress">,
  env: Record<string, string | undefined> = process.env,
): MarketingProblem[] {
  const problems: MarketingProblem[] = [];
  if (!linkSecretReady(env) || !env.CONVEX_SITE_URL?.trim()) problems.push("link_not_set_up");
  if (!emailServiceReady(env)) problems.push("email_not_set_up");
  if (isStandInAddress(linkBaseUrl(org))) problems.push("web_address_not_set_up");
  if (!org.physicalAddress?.trim()) problems.push("no_mailing_address");
  return problems;
}

/** The first thing that stops this workspace sending marketing email now, or null when nothing does. */
export function marketingProblem(
  org: Pick<Doc<"organizations">, "subdomain" | "physicalAddress">,
  env: Record<string, string | undefined> = process.env,
): MarketingProblem | null {
  return marketingProblems(org, env)[0] ?? null;
}

/**
 * Where the links people click in our emails go: the workspace's platform
 * subdomain, never its custom domain, so a dropped custom domain does not break
 * links already sent. The page finds the workspace from the token, never from
 * the host, so a later subdomain change does not break them either.
 */
export function linkBaseUrl(org: Pick<Doc<"organizations">, "subdomain">): string {
  return `https://${org.subdomain}.${PLATFORM_DOMAIN}`;
}

/** The one-click endpoint the List-Unsubscribe header points at (RFC 8058), on the server's own public address. */
export function oneClickUrl(token: string, env: Record<string, string | undefined> = process.env): string {
  return `${(env.CONVEX_SITE_URL ?? "").replace(/\/+$/, "")}/unsubscribe/one-click?t=${encodeURIComponent(token)}`;
}
