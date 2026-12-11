"use node";

import { action, internalAction } from "./_generated/server";
import { api, internal as _internal } from "./_generated/api";
import { getClerkClaims } from "./auth";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { logger } from "./lib/logger";
import { withRetry } from "./lib/withRetry";
import { smsBlockReason } from "./lib/smsConsent";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

const TEXTING_NOT_SET_UP = "Texting is not set up yet, so this was not sent. That is ours to do, not yours.";
const NOT_SENT = {
  number: "That text did not go: the phone network refused it. Check the number, then try again.",
  words: "That text did not go: it is too long. Shorten it, then try again.",
  stopped: "That text did not go: this number asked to stop texts.",
  ours: "That text did not go. Texting is not working right now. That is ours to fix, not yours.",
};
const TEXT_UNCONFIRMED = "We could not confirm whether that text went. Check with them before you send it again.";

const numberIn = (cause: unknown, name: "status" | "code"): number | null => {
  const value: unknown = typeof cause === "object" && cause !== null && name in cause ? (cause as Record<string, unknown>)[name] : null;
  return typeof value === "number" ? value : null;
};

/** Twilio answered, and the answer was no (a 4xx): this try did not go. Anything else, such as no answer, may have. */
function clearlyRefused(cause: unknown): boolean {
  const status = numberIn(cause, "status");
  return status !== null && status >= 400 && status < 500 && status !== 408;
}

/**
 * Twilio's own codes that are not ours to fix, from https://www.twilio.com/docs/api/errors as read on 2026-12-10. The
 * number: 21211 not valid, 21265 a short code, 21266 the number it is sent from, 21614 not a mobile, 21635 a landline.
 * The words: 21617, over 1,600 characters. The person: 21610, they texted STOP. Every other no (keys, permission, too
 * many at once, a setting) is ours, so nobody is sent to check a number that is fine.
 */
const FAULTS = new Map<number | null, keyof typeof NOT_SENT>([
  [21211, "number"], [21265, "number"], [21266, "number"], [21614, "number"], [21635, "number"], [21617, "words"], [21610, "stopped"],
]);
const faultOf = (cause: unknown) => FAULTS.get(numberIn(cause, "code")) ?? "ours";
/** The longest text Twilio takes. */
const TEXT_MAX = 1600;

/**
 * Send an SMS via Twilio. The one way a text leaves: sms.reserveText decides, whatever the screen shows.
 */
export const sendSMS = action({
  args: {
    contactId: v.id("contacts"),
    to: v.string(),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");
    const contact = await ctx.runQuery(api.contacts.get, { id: args.contactId });
    if (!contact) throw new Error("Contact not found");
    const normalizePhone = (phone: string) => phone.replace(/[^0-9]/g, "").replace(/^1(?=[0-9]{10}$)/, "");
    const recipient = normalizePhone(args.to);
    if (!recipient || ![contact.primaryPhone, contact.spousePhone].some(phone => phone && normalizePhone(phone) === recipient)) {
      throw new ConvexError("Choose a phone number on this contact");
    }
    // No text leaves without recorded consent and an approved carrier registration, nor to a number that asked to stop.
    const blocked = smsBlockReason(org, contact, await ctx.runQuery(internal.sms.stoppedOnContact, { contactId: args.contactId }));
    if (blocked) throw new ConvexError(blocked);
    if (!args.body.trim()) throw new ConvexError("Type a message first.");
    if (args.body.length > TEXT_MAX) throw new ConvexError(NOT_SENT.words);

    if (!org.twilioSubAccountSid) throw new ConvexError(TEXTING_NOT_SET_UP);

    // Get org's phone number
    const phoneNumber = await ctx.runQuery(internal.sms.getOrgPhoneNumber, {
      organizationId: org._id,
    });
    if (!phoneNumber) throw new ConvexError(TEXTING_NOT_SET_UP);

    // Send via Twilio with retry
    const twilio = (await import("twilio")).default;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) throw new ConvexError(TEXTING_NOT_SET_UP);

    const client = twilio(org.twilioSubAccountSid, authToken);

    // Last thing before it goes: agreement and STOP once more, the hours where they are, and the most in a day.
    const { place, to }: { place: Id<"smsSends">; to: string } = await ctx.runMutation(internal.sms.reserveText, {
      organizationId: org._id, contactId: args.contactId, to: args.to,
    });
    // One try without a clear no may have gone through, whatever a later try says.
    let mayHaveGone = false;
    const result = await withRetry(() =>
      client.messages.create({
        from: phoneNumber,
        // The number that was judged and counted, never the one that was typed.
        to,
        body: args.body,
      }).catch((cause: unknown) => {
        if (!clearlyRefused(cause)) mayHaveGone = true;
        throw cause;
      })
    ).catch(async (cause: unknown) => {
      logger.error("A text was not confirmed as sent", {
        organizationId: org._id, contactId: args.contactId, mayHaveGone, code: numberIn(cause, "code"), status: numberIn(cause, "status"),
        said: cause instanceof Error ? cause.message : String(cause),
      });
      const fault = faultOf(cause);
      // They asked for no texts, and that holds whatever became of an earlier try.
      if (fault === "stopped") await ctx.runMutation(internal.sms.textStopped, { place, mayHaveGone });
      // It keeps its place in the day's count unless it certainly did not go. `unsure`: sending again may send it twice.
      if (mayHaveGone) throw new ConvexError({ message: TEXT_UNCONFIRMED, unsure: true });
      if (fault !== "stopped") {
        await ctx.runMutation(internal.sms.textRefused, { place, contactId: args.contactId, fault: fault === "words" ? "none" : fault });
      }
      throw new ConvexError(NOT_SENT[fault]);
    });

    // It has gone: whatever happens to its record, this never says otherwise, or it would be sent again.
    let onTimeline = true;
    try {
      await ctx.runMutation(internal.communications.createRecord, {
        contactId: args.contactId,
        channel: "sms",
        direction: "outbound",
        body: args.body,
        status: "sent",
        externalId: result.sid,
      });
    } catch (cause) {
      onTimeline = false;
      logger.error("A text went but is not on the Timeline", {
        organizationId: org._id, contactId: args.contactId, sid: result.sid, said: cause instanceof Error ? cause.message : String(cause),
      });
    }

    return { success: true, sid: result.sid, onTimeline };
  },
});

/**
 * Provision a Twilio sub-account for an organization.
 *
 * This and the two below are internal: they open accounts and buy numbers on the platform's own Twilio account, so
 * no browser may call them. A screen that offers a number, with its price, comes first.
 */
export const provisionSubAccount = internalAction({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "admin",
    });
    if (!org) throw new Error("Organization not found");

    if (org.twilioSubAccountSid) {
      return { subAccountSid: org.twilioSubAccountSid };
    }

    const twilio = (await import("twilio")).default;
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not configured");
    }

    const client = twilio(accountSid, authToken);
    const subAccount = await client.api.accounts.create({
      friendlyName: `${org.name} - ${org.subdomain}`,
    });

    await ctx.runMutation(internal.sms.updateOrgTwilio, {
      organizationId: org._id,
      twilioSubAccountSid: subAccount.sid,
    });

    return { subAccountSid: subAccount.sid };
  },
});

/**
 * Search available phone numbers by area code.
 */
export const searchNumbers = internalAction({
  args: { areaCode: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");
    await ctx.runQuery(internal.communications.getOrgByClerkId, { clerkOrgId, minimum: "admin" });

    const twilio = (await import("twilio")).default;
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not configured");
    }

    const client = twilio(accountSid, authToken);
    const numbers = await client.availablePhoneNumbers("US").local.list({
      areaCode: parseInt(args.areaCode),
      limit: 10,
      smsEnabled: true,
    });

    return numbers.map((n) => ({
      phoneNumber: n.phoneNumber,
      friendlyName: n.friendlyName,
      locality: n.locality,
      region: n.region,
    }));
  },
});

/**
 * Purchase a phone number for an org.
 */
export const purchaseNumber = internalAction({
  args: { phoneNumber: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "admin",
    });
    if (!org) throw new Error("Organization not found");

    if (!org.twilioSubAccountSid) {
      throw new Error("Sub-account must be provisioned first");
    }

    const twilio = (await import("twilio")).default;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) throw new Error("TWILIO_AUTH_TOKEN required");

    const client = twilio(org.twilioSubAccountSid, authToken);
    const purchased = await client.incomingPhoneNumbers.create({
      phoneNumber: args.phoneNumber,
      // Webhook URL for inbound SMS — set to Convex HTTP endpoint
      smsUrl: `${process.env.NEXT_PUBLIC_CONVEX_URL?.replace(".convex.cloud", ".convex.site")}/twilio-webhook`,
      smsMethod: "POST",
    });

    await ctx.runMutation(internal.sms.storePhoneNumber, {
      organizationId: org._id,
      phoneNumber: purchased.phoneNumber,
      twilioPhoneSid: purchased.sid,
    });

    return { phoneNumber: purchased.phoneNumber };
  },
});
