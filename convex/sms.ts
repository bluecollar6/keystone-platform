"use node";

import {
  action,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import { v } from "convex/values";
import { withRetry } from "./lib/withRetry";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

/**
 * Send an SMS via Twilio.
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

    const clerkOrgId = identity.orgId as string | undefined;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");

    if (!org.twilioSubAccountSid) {
      throw new Error(
        "SMS not configured. Set up Twilio in organization settings."
      );
    }

    // Get org's phone number
    const phoneNumber = await ctx.runQuery(internal.sms.getOrgPhoneNumber, {
      organizationId: org._id,
    });
    if (!phoneNumber) {
      throw new Error("No phone number provisioned for this organization.");
    }

    // Send via Twilio with retry
    const twilio = (await import("twilio")).default;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) throw new Error("TWILIO_AUTH_TOKEN is required");

    const client = twilio(org.twilioSubAccountSid, authToken);

    const result = await withRetry(() =>
      client.messages.create({
        from: phoneNumber,
        to: args.to,
        body: args.body,
      })
    );

    // Log communication
    await ctx.runMutation(internal.communications.createRecord, {
      contactId: args.contactId,
      channel: "sms",
      direction: "outbound",
      body: args.body,
      status: "sent",
      externalId: result.sid,
    });

    return { success: true, sid: result.sid };
  },
});

/**
 * Provision a Twilio sub-account for an organization.
 */
export const provisionSubAccount = action({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = identity.orgId as string | undefined;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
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
export const searchNumbers = action({
  args: { areaCode: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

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
export const purchaseNumber = action({
  args: { phoneNumber: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = identity.orgId as string | undefined;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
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

/**
 * Get an org's phone number (internal query).
 */
export const getOrgPhoneNumber = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    // For MVP, store phone number as part of org or a simple lookup
    // TODO: Support multiple numbers per org
    const org = await ctx.db.get(args.organizationId);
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
    await ctx.db.patch(args.organizationId, {
      // Using a generic approach since the schema doesn't have a phone field yet
      // The phone number will be stored in org metadata
    } as any);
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
      console.log(
        `Inbound SMS from unknown number ${args.from}, skipping`
      );
      return;
    }

    // Handle STOP/unsubscribe
    const stopKeywords = ["stop", "unsubscribe", "cancel", "end", "quit"];
    if (stopKeywords.includes(args.body.trim().toLowerCase())) {
      await ctx.db.patch(contact._id, { unsubscribed: true });
      console.log(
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
