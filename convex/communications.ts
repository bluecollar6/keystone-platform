"use node";

import { action, internalMutation, internalQuery } from "./_generated/server";
import { query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";
import { withRetry } from "./lib/withRetry";
import { Id } from "./_generated/dataModel";

/**
 * Internal query to get an org by Clerk org ID.
 * Used by actions that can't call getAuthenticatedOrg directly.
 */
export const getOrgByClerkId = internalQuery({
  args: { clerkOrgId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId))
      .unique();
  },
});

/**
 * Send an email via Resend and log it as a communication.
 */
export const sendEmail = action({
  args: {
    contactId: v.id("contacts"),
    to: v.string(),
    cc: v.optional(v.string()),
    subject: v.string(),
    body: v.string(), // HTML body
  },
  handler: async (ctx, args) => {
    // Verify auth
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = identity.orgId as string | undefined;
    if (!clerkOrgId) throw new Error("No organization selected");

    // Get org for from address
    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");

    // Build from address
    let from = `${org.name} <${org.subdomain}@mail.realplatform.com>`;
    if (org.resendDomainVerified && org.customDomain) {
      from = `${org.name} <noreply@${org.customDomain}>`;
    }

    // Import Resend dynamically (Node.js action)
    const { Resend } = await import("resend");
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY is not set");
    const resend = new Resend(apiKey);

    // Send via Resend with retry
    const result = await withRetry(async () => {
      const emailOptions: {
        from: string;
        to: string[];
        cc?: string[];
        subject: string;
        html: string;
      } = {
        from,
        to: [args.to],
        subject: args.subject,
        html: args.body,
      };
      if (args.cc) {
        emailOptions.cc = [args.cc];
      }
      return resend.emails.send(emailOptions);
    });

    const externalId =
      result.data && "id" in result.data ? result.data.id : undefined;

    // Create communication record
    await ctx.runMutation(internal.communications.createRecord, {
      contactId: args.contactId,
      channel: "email",
      direction: "outbound",
      subject: args.subject,
      body: args.body,
      status: "sent",
      externalId: externalId ?? undefined,
    });

    return { success: true, messageId: externalId };
  },
});

/**
 * Internal mutation to create a communication record.
 * Called from the sendEmail action and webhook handlers.
 */
export const createRecord = internalMutation({
  args: {
    contactId: v.id("contacts"),
    channel: v.union(
      v.literal("email"),
      v.literal("sms"),
      v.literal("call"),
      v.literal("note")
    ),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("sent"),
        v.literal("delivered"),
        v.literal("opened"),
        v.literal("clicked"),
        v.literal("bounced"),
        v.literal("complained"),
        v.literal("failed")
      )
    ),
    externalId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Look up the contact to get the orgId
    const contact = await ctx.db.get(args.contactId);
    if (!contact) throw new Error("Contact not found");

    const commId = await ctx.db.insert("communications", {
      organizationId: contact.organizationId,
      contactId: args.contactId,
      channel: args.channel,
      direction: args.direction,
      subject: args.subject,
      body: args.body,
      status: args.status,
      externalId: args.externalId,
      createdAt: Date.now(),
    });

    // Increment usage ledger for outbound email/sms
    if (args.direction === "outbound") {
      await incrementUsage(ctx.db, contact.organizationId, args.channel);
    }

    return commId;
  },
});

/**
 * Update a communication record's status (called by webhook handlers).
 */
export const updateStatus = internalMutation({
  args: {
    externalId: v.string(),
    status: v.union(
      v.literal("delivered"),
      v.literal("opened"),
      v.literal("clicked"),
      v.literal("bounced"),
      v.literal("complained"),
      v.literal("failed")
    ),
  },
  handler: async (ctx, args) => {
    const comm = await ctx.db
      .query("communications")
      .filter((q) => q.eq(q.field("externalId"), args.externalId))
      .first();

    if (!comm) {
      console.error(
        `Communication not found for externalId: ${args.externalId}`
      );
      return null;
    }

    await ctx.db.patch(comm._id, { status: args.status });

    // Create contact activity for engagement events
    if (args.status === "opened" || args.status === "clicked") {
      await ctx.db.insert("contactActivity", {
        organizationId: comm.organizationId,
        contactId: comm.contactId,
        activityType:
          args.status === "opened" ? "email_open" : "email_click",
        timestamp: Date.now(),
      });
    }

    return comm._id;
  },
});

/**
 * List communications for a contact.
 */
export const listByContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const comms = await ctx.db
      .query("communications")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();

    // Verify all results belong to this org
    return comms.filter((c) => c.organizationId === org._id);
  },
});

/**
 * Increment usage ledger for the current billing period.
 */
async function incrementUsage(
  db: any,
  organizationId: Id<"organizations">,
  channel: "email" | "sms" | "call" | "note"
) {
  if (channel !== "email" && channel !== "sms") return;

  const now = Date.now();
  const periodStart = getMonthStart(now);
  const periodEnd = getMonthEnd(now);

  const existing = await db
    .query("usageLedger")
    .withIndex("by_organizationId", (q: any) =>
      q.eq("organizationId", organizationId)
    )
    .filter((q: any) => q.gte(q.field("billingPeriodStart"), periodStart))
    .first();

  if (existing) {
    const patch: Record<string, number> = {};
    if (channel === "email") {
      patch.emailsSent = existing.emailsSent + 1;
    } else {
      patch.smsSent = existing.smsSent + 1;
    }
    await db.patch(existing._id, patch);
  } else {
    const org = await db.get(organizationId);
    const limits = getUsageLimits(org?.tier ?? "solo");

    await db.insert("usageLedger", {
      organizationId,
      billingPeriodStart: periodStart,
      billingPeriodEnd: periodEnd,
      emailsSent: channel === "email" ? 1 : 0,
      emailsLimit: limits.emailsLimit,
      smsSent: channel === "sms" ? 1 : 0,
      smsLimit: limits.smsLimit,
    });
  }
}

function getUsageLimits(tier: string) {
  switch (tier) {
    case "team":
      return { emailsLimit: 15000, smsLimit: 1500 };
    case "brokerage":
      return { emailsLimit: 50000, smsLimit: 5000 };
    default:
      return { emailsLimit: 5000, smsLimit: 500 };
  }
}

function getMonthStart(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function getMonthEnd(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(
    d.getFullYear(),
    d.getMonth() + 1,
    0,
    23,
    59,
    59,
    999
  ).getTime();
}
