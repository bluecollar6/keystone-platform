import type { Doc } from "../_generated/dataModel";
import type { MarketingProblem } from "./marketingReady";
import { TEMPLATE_LIMITS, characterCount, fingerprint } from "./templateText";

// What a newsletter's screen and its notification say about a send. Pure, so the browser uses the same words.

/** Why this person gets it: the line above the unsubscribe link in every marketing email, and in the preview. */
export const footerReason = (workspace: string) => `You are getting this email because you are in ${workspace}'s contacts.`;

/** The problem with a newsletter's name in plain words, or null. Checked as it will be saved (trimmed). */
export function newsletterNameProblem(value: string): string | null {
  const name = value.trim();
  if (!name) return "Give the newsletter a name.";
  return characterCount(name) > TEMPLATE_LIMITS.name ? `Keep the name to ${TEMPLATE_LIMITS.name} characters.` : null;
}

/**
 * A short fingerprint of what is saved, sent with a save or a send as "based on": one made on top of a version that
 * changed meanwhile (saved in another tab, or a tag renamed) is refused, not done quietly over it.
 */
export function newsletterVersion(
  saved: Pick<Doc<"newsletters">, "name" | "subject" | "body" | "recipientFilter" | "recipientTags" | "recipientContactIds">,
): string {
  return fingerprint(
    JSON.stringify([saved.name, saved.subject, saved.body, saved.recipientFilter ?? "", saved.recipientTags ?? [], saved.recipientContactIds ?? []]),
  );
}
export const NEWSLETTER_CHANGED_WHILE_SAVING =
  "This newsletter was changed somewhere else a moment ago, so nothing was done. Look at it again, then try once more.";

/** Why a send ended before everyone was reached. */
export type StopReason = NonNullable<Doc<"newsletters">["stopReason"]>;
/** Why a send ends: one of those, or something that stops every marketing email, or an email too long to send. */
export type EndReason = Exclude<StopReason, "not_ready"> | MarketingProblem | "too_long" | "not_sent";

export const STOP_WORDS: Record<StopReason, string> = {
  stopped: "It was stopped by hand.",
  busy: "The email service would not take more emails for now, which can be its limit for the day.",
  not_set_up: "The email service did not accept emails from your account.",
  refused: "The email service refused the emails.",
  no_answer: "The email service stopped answering.",
  interrupted: "The sending stopped by itself.",
  not_ready: "Something every marketing email needs is no longer set up.",
};

const FAILED_WORDS: Record<NonNullable<Doc<"newsletters">["failedReason"]>, string> = {
  no_recipients: "Nothing was sent: there was nobody to send it to (no one was chosen, or they have no email address, asked to stop, or their address bounced).",
  not_sent: "Nothing was sent.",
  link_not_set_up: "Nothing was sent: the unsubscribe link every email must carry is not set up on the server yet.",
  web_address_not_set_up:
    "Nothing was sent: our web address, which the unsubscribe link uses, is not set up yet. That is ours to fix, not yours.",
  email_not_set_up: "The email service is not set up on the server, so nothing was sent.",
  no_mailing_address: "Nothing was sent: add your mailing address in Settings → Mailing address for your emails first.",
  too_many_stops: "This workspace has too many stop records to check in one go. Nothing was sent.",
  too_long:
    "This newsletter is too long for Gmail to show whole, so its unsubscribe link could be cut off. Shorten it and send again. Nothing was sent.",
};

type Sending = Pick<
  Doc<"newsletters">,
  "status" | "stats" | "refused" | "unconfirmed" | "recipientCount" | "stoppedEarly" | "fewerLeft" | "stopReason" | "failedReason"
>;

/** Some of it went, or may have: it can never be opened again as a draft. */
export const sentAny = (newsletter: Pick<Sending, "stats" | "unconfirmed">): boolean => (newsletter.stats?.sent ?? 0) + (newsletter.unconfirmed ?? 0) > 0;

/** How far a send has got, or how it ended when it did not simply reach everyone; null when there is nothing to add. */
export function sendingLine(newsletter: Sending): string | null {
  const sent = newsletter.stats?.sent ?? 0;
  const refused = newsletter.refused ?? 0;
  const unconfirmed = newsletter.unconfirmed ?? 0;
  const tried = sent + refused + unconfirmed;
  // Over, and nothing recorded says why fewer were tried than counted (saved before that was kept): only what is known.
  const known = newsletter.status !== "sent" || newsletter.stoppedEarly || newsletter.fewerLeft;
  const total = known ? Math.max(newsletter.recipientCount ?? 0, tried) : tried;
  const stopped = newsletter.stopReason ? STOP_WORDS[newsletter.stopReason] : "";
  if (newsletter.status === "sending") return `Sending: ${sent} of ${total}.`;
  if (newsletter.status === "failed") {
    return [FAILED_WORDS[newsletter.failedReason ?? "not_sent"], stopped].filter(Boolean).join(" ");
  }
  if (newsletter.status !== "sent" || (sent >= total && !newsletter.stoppedEarly)) return null;
  return [
    `${sent} of ${total} were sent.`,
    refused ? `${refused} ${refused === 1 ? "was" : "were"} refused by the email service.` : "",
    unconfirmed ? `${unconfirmed} could not be confirmed, so they may or may not have got it.` : "",
    newsletter.stoppedEarly || tried < total ? "The rest were not sent." : "",
    !newsletter.stoppedEarly && newsletter.fewerLeft
      ? "They were not sent it: since it was counted they may have asked to stop, been deleted, lost the tag, or no longer have an address that works."
      : "",
    stopped,
  ]
    .filter(Boolean)
    .join(" ");
}

/** How a newsletter that is over reads at a glance: "Sent" only when nothing says otherwise. */
export function sentWord(newsletter: Sending): "Sent" | "Sent to some" | "Not confirmed" {
  if ((newsletter.stats?.sent ?? 0) === 0) return "Not confirmed";
  return newsletter.stoppedEarly || newsletter.fewerLeft ? "Sent to some" : "Sent";
}

/** The notification when a send ended without surely reaching everyone, since nobody may have been watching. */
export function sendEndedAlert(name: string, newsletter: Sending): string {
  const onlyInDoubt = newsletter.status === "sent" && !newsletter.stoppedEarly && !newsletter.refused && !newsletter.fewerLeft;
  const named = newsletter.status === "sent" && Boolean(newsletter.refused || newsletter.unconfirmed);
  return [
    `Your newsletter "${name}" ${onlyInDoubt ? "may not have reached everyone" : "did not go to everyone"}.`,
    sendingLine(newsletter),
    named ? "The newsletter's page says who." : "",
  ]
    .filter(Boolean)
    .join(" ");
}
