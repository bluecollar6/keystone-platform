import type { Doc } from "../_generated/dataModel";
import type { MarketingProblem } from "./marketingReady";

// What a newsletter's screen and its notification say about a send. Pure, so the browser uses the same words.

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
  no_recipients: "Nothing was sent: no one chosen can get it (no email address, asked to stop, or their address bounced).",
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
  "status" | "stats" | "refused" | "unconfirmed" | "recipientCount" | "stoppedEarly" | "stopReason" | "failedReason"
>;

/** How far a send has got, or how it ended when it did not simply reach everyone; null when there is nothing to add. */
export function sendingLine(newsletter: Sending): string | null {
  const sent = newsletter.stats?.sent ?? 0;
  const refused = newsletter.refused ?? 0;
  const unconfirmed = newsletter.unconfirmed ?? 0;
  const tried = sent + refused + unconfirmed;
  const total = Math.max(newsletter.recipientCount ?? 0, tried);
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
    stopped,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The notification when a send ended without reaching everyone, since nobody may have been watching. */
export function sendEndedAlert(name: string, newsletter: Sending): string {
  return `Your newsletter "${name}" did not go to everyone. ${sendingLine(newsletter) ?? ""}`.trim();
}
