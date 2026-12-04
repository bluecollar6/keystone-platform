/**
 * The words a person agrees to when they tick the texting box on a public
 * form. Shared by the forms (which show it) and the backend (which stores the
 * exact text with each consent record), so the stored proof always matches
 * what was on screen.
 *
 * Changing the wording? Bump SMS_CONSENT_VERSION so old records stay tied to
 * the wording they were given under.
 */
export const SMS_CONSENT_VERSION = "2026-12-03";

export function smsConsentDisclosure(senderName: string): string {
  const sender = senderName.trim() || "this agent";
  return (
    `I agree to receive text messages from ${sender} about real estate at the phone number above, ` +
    `including marketing messages that may be sent using an automated system. ` +
    `Consent is not a condition of any purchase or service. ` +
    `Message frequency varies. Message and data rates may apply. ` +
    `Reply STOP to opt out or HELP for help.`
  );
}

/** Replies that opt a person out of texts. Compared after trimming, lower-casing and removing spaces. */
export const SMS_STOP_KEYWORDS = [
  "stop",
  "stopall",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
  "revoke",
  "optout",
] as const;

export function isStopMessage(body: string): boolean {
  const normalized = body.trim().toLowerCase().replace(/[\s.!]/g, "");
  return (SMS_STOP_KEYWORDS as readonly string[]).includes(normalized);
}

/** Digits only, without a leading US country code, for comparing phone numbers. */
export function normalizeUsPhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "").replace(/^1(?=[0-9]{10}$)/, "");
}
