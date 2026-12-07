import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { logger } from "./lib/logger";
import type { Doc } from "./_generated/dataModel";
import { revokeSmsConsent } from "./lib/smsConsent";
import { markContacted } from "./lib/lastContacted";
import { isStopMessage, normalizeUsPhone } from "../src/lib/sms-consent";

/**
 * Get an org's phone number (internal query).
 */
export const getOrgPhoneNumber = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    // One number per org for now, stored on the org when it is purchased.
    const org = await ctx.db.get(args.organizationId);
    return org?.twilioPhoneNumber ?? null;
  },
});

/**
 * Update org with Twilio sub-account SID.
 */
export const updateOrgTwilio = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    twilioSubAccountSid: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.organizationId, {
      twilioSubAccountSid: args.twilioSubAccountSid,
    });
  },
});

/**
 * Store purchased phone number.
 */
export const storePhoneNumber = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    phoneNumber: v.string(),
    twilioPhoneSid: v.string(),
  },
  handler: async (ctx, args) => {
    // One number per org for now.
    // TODO: Move to a dedicated phoneNumbers table if multi-number needed
    await ctx.db.patch(args.organizationId, {
      twilioPhoneNumber: args.phoneNumber,
      twilioPhoneSid: args.twilioPhoneSid,
    });
  },
});

/**
 * Handle inbound SMS: match to contact, create record, alert agent.
 */
export const handleInboundSMS = internalMutation({
  args: {
    from: v.string(),
    to: v.string(),
    body: v.string(),
    twilioSid: v.string(),
  },
  handler: async (ctx, args) => {
    // The number that was texted tells us whose customer this is. Only that
    // organization's contacts are searched: a reply to one agent must never
    // touch another agent's contact.
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_twilioPhoneNumber", (q) => q.eq("twilioPhoneNumber", args.to))
      .first();
    if (!org) {
      logger.info(`Inbound SMS to unknown number ${args.to}, skipping`);
      return;
    }

    const sender = normalizeUsPhone(args.from);
    let contact: Doc<"contacts"> | null = null;
    for await (const candidate of ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))) {
      if (candidate.deletedAt) continue;
      const phones = [candidate.primaryPhone, candidate.spousePhone]
        .filter((phone): phone is string => !!phone)
        .map(normalizeUsPhone);
      if (sender && phones.includes(sender)) {
        contact = candidate;
        break;
      }
    }

    if (!contact) {
      logger.info(`Inbound SMS from unknown number ${args.from}, skipping`);
      return;
    }

    // A STOP reply withdraws texting consent, and is kept as a record.
    if (isStopMessage(args.body)) {
      await revokeSmsConsent(ctx, {
        contact,
        source: "stop_reply",
        phone: args.from,
        detail: args.body,
      });
      logger.info(
        `Contact ${contact.primaryName} opted out of texts via STOP keyword`
      );
    }

    // Create communication record
    const receivedAt = Date.now();
    await ctx.db.insert("communications", {
      organizationId: contact.organizationId,
      contactId: contact._id,
      channel: "sms",
      direction: "inbound",
      body: args.body,
      status: "delivered",
      externalId: args.twilioSid,
      createdAt: receivedAt,
    });
    await markContacted(ctx, org._id, contact._id, receivedAt);

    // Create alert for the agent
    const preview =
      args.body.length > 50 ? args.body.substring(0, 50) + "..." : args.body;
    await ctx.db.insert("alerts", {
      organizationId: contact.organizationId,
      contactId: contact._id,
      type: "activity",
      message: `New text from ${contact.primaryName}: ${preview}`,
      isRead: false,
      createdAt: Date.now(),
    });
  },
});
