import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { SMS_CONSENT_VERSION, normalizeUsPhone, smsConsentDisclosure } from "../../src/lib/sms-consent";
import { contactPhoneKey } from "./contactMatchKeys";

type ConsentSource = Doc<"consentRecords">["source"];

const clip = (value: string | undefined, max: number) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
};

/**
 * Record that a person ticked the texting box on a public form.
 * Stores the exact words they were shown, then marks the contact as textable.
 */
export async function recordSmsConsent(
  ctx: MutationCtx,
  args: {
    org: Doc<"organizations">;
    contactId: Id<"contacts">;
    phone: string;
    source: Extract<ConsentSource, "contact_form" | "open_house">;
    pageUrl?: string;
    userAgent?: string;
  },
) {
  const contact = await ctx.db.get(args.contactId);
  if (!contact || contact.organizationId !== args.org._id) return;
  const given = normalizeUsPhone(args.phone);
  if (given.length < 10) return;

  const now = Date.now();
  await ctx.db.insert("consentRecords", {
    organizationId: args.org._id,
    contactId: args.contactId,
    channel: "sms",
    action: "granted",
    source: args.source,
    phone: args.phone,
    disclosure: smsConsentDisclosure(args.org.name),
    disclosureVersion: SMS_CONSENT_VERSION,
    pageUrl: clip(args.pageUrl, 500),
    userAgent: clip(args.userAgent, 500),
    createdAt: now,
  });

  // Consent covers the number the person typed. Only mark the contact as
  // textable when that is the number on file (or there was none on file):
  // the agent's saved number may be a different phone the person never agreed on.
  const onFile = [contact.primaryPhone, contact.spousePhone]
    .filter((phone): phone is string => !!phone)
    .map(normalizeUsPhone);
  if (onFile.length === 0) {
    await ctx.db.patch(args.contactId, {
      primaryPhone: args.phone,
      phoneKey: contactPhoneKey(args.phone),
      smsConsent: "granted",
      smsConsentAt: now,
    });
  } else if (onFile.includes(given)) {
    await ctx.db.patch(args.contactId, { smsConsent: "granted", smsConsentAt: now });
  }
}

/**
 * Record that a person withdrew consent (a STOP reply, or the agent removing
 * it on their behalf) and mark the contact as not textable.
 */
export async function revokeSmsConsent(
  ctx: MutationCtx,
  args: {
    contact: Doc<"contacts">;
    source: Extract<ConsentSource, "stop_reply" | "agent_removed">;
    phone?: string;
    detail?: string;
    /** When the request to stop arrived, if it is applied later (the background scan of a STOP). Default: now. */
    at?: number;
  },
) {
  const now = args.at ?? Date.now();
  await ctx.db.insert("consentRecords", {
    organizationId: args.contact.organizationId,
    contactId: args.contact._id,
    channel: "sms",
    action: "revoked",
    source: args.source,
    phone: args.phone,
    detail: clip(args.detail, 500),
    createdAt: now,
  });
  await ctx.db.patch(args.contact._id, { smsConsent: "revoked", smsConsentAt: now });
}

/** Why a text to this contact is not allowed, or null when it is. */
export function smsBlockReason(
  org: Pick<Doc<"organizations">, "twilio10dlcStatus">,
  contact: Pick<Doc<"contacts">, "smsConsent" | "unsubscribed">,
): string | null {
  if (contact.smsConsent === "revoked") {
    return "This contact asked not to be texted.";
  }
  // Stopping marketing emails stops texts too, but they did not ask that of texts, so say what is true.
  if (contact.unsubscribed) {
    return "Marketing is stopped for this contact, so texts are off too.";
  }
  if (contact.smsConsent !== "granted") {
    return "This contact has not agreed to receive texts yet. They can agree by ticking the texting box on your contact form or open house sign-in.";
  }
  if (org.twilio10dlcStatus !== "approved") {
    return "Texting is not switched on yet. Finish the texting setup in Settings and wait for carrier approval.";
  }
  return null;
}
