import { internalMutation, internalQuery, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg, getClerkClaims } from "./auth";
import { type Id } from "./_generated/dataModel";
import { logger } from "./lib/logger";

/**
 * Internal query to get an org by Clerk org ID.
 * Used by actions that can't call getAuthenticatedOrg directly.
 */
export const getOrgByClerkId = internalQuery({
  args: { clerkOrgId: v.string(), minimum: v.optional(v.union(v.literal("agent"), v.literal("admin"), v.literal("owner"))) },
  handler: async (ctx, args) => {
    const { identity, org } = await getWritableOrg(ctx, args.minimum ?? "agent");
    if (getClerkClaims(identity).orgId !== args.clerkOrgId) throw new Error("Forbidden");
    return org;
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
      .withIndex("by_externalId", (q) => q.eq("externalId", args.externalId))
      .first();

    if (!comm) {
      logger.error(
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .withIndex("by_organizationId_billingPeriodStart", (q: any) =>
      q.eq("organizationId", organizationId).gte("billingPeriodStart", periodStart)
    )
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
