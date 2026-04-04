import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { logger } from "./lib/logger";

/**
 * Get an org's phone number (internal query).
 */
export const getOrgPhoneNumber = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    // For MVP, store phone number as part of org or a simple lookup
    // TODO: Support multiple numbers per org
    const _org = await ctx.db.get(args.organizationId);
    // Phone number stored in org metadata or a separate table
    // For now, return null — will be stored after purchase
    return null;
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
    // Store on org for now — simple MVP approach
    // TODO: Move to a dedicated phoneNumbers table if multi-number needed
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (ctx.db.patch as any)(args.organizationId, {
      // Using a generic approach since the schema doesn't have a phone field yet
      // The phone number will be stored in org metadata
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
    // Find contact by phone number across all orgs that own the "to" number
    // For MVP: search all contacts by phone
    const contacts = await ctx.db.query("contacts").collect();
    const contact = contacts.find(
      (c) =>
        c.primaryPhone === args.from || c.spousePhone === args.from
    );

    if (!contact) {
      logger.info(`Inbound SMS from unknown number ${args.from}, skipping`);
      return;
    }

    // Handle STOP/unsubscribe
    const stopKeywords = ["stop", "unsubscribe", "cancel", "end", "quit"];
    if (stopKeywords.includes(args.body.trim().toLowerCase())) {
      await ctx.db.patch(contact._id, { unsubscribed: true });
      logger.info(
        `Contact ${contact.primaryName} unsubscribed via STOP keyword`
      );
    }

    // Create communication record
    await ctx.db.insert("communications", {
      organizationId: contact.organizationId,
      contactId: contact._id,
      channel: "sms",
      direction: "inbound",
      body: args.body,
      status: "delivered",
      externalId: args.twilioSid,
      createdAt: Date.now(),
    });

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
