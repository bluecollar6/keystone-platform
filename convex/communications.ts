import { internalMutation, internalQuery, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg, getClerkClaims } from "./auth";
import { type Id } from "./_generated/dataModel";
import { logger } from "./lib/logger";
import { countsAsContact, markContacted, wentThrough } from "./lib/lastContacted";
import { recordSpamComplaint } from "./lib/emailOptOut";
import { acceptWebhook } from "./lib/webhookReceipt";
import { recordBounce } from "./lib/emailBounce";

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
    // The address an outbound email went to, so a bounce can mark that address.
    toEmail: v.optional(v.string()),
    // Every other address it was copied to: a bounce on an email to more than one address marks none.
    ccEmails: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    // Look up the contact to get the orgId
    const contact = await ctx.db.get(args.contactId);
    if (!contact) throw new Error("Contact not found");

    const createdAt = Date.now();
    const commId = await ctx.db.insert("communications", {
      organizationId: contact.organizationId,
      contactId: args.contactId,
      channel: args.channel,
      direction: args.direction,
      subject: args.subject,
      body: args.body,
      status: args.status,
      externalId: args.externalId,
      ...(args.toEmail?.trim() ? { toEmail: args.toEmail.trim().toLowerCase() } : {}),
      ...(args.ccEmails?.some((email) => email.trim())
        ? { ccEmails: args.ccEmails.map((email) => email.trim().toLowerCase()).filter(Boolean) }
        : {}),
      createdAt,
    });

    if (countsAsContact(args)) {
      await markContacted(ctx, contact.organizationId, args.contactId, createdAt);
    }

    // Increment usage ledger for outbound email/sms that actually went out.
    // A refused or still-queued message does not count toward the plan.
    if (args.direction === "outbound" && wentThrough(args.status)) {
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
    // The webhook event's id (svix-id). A retried event with an id already applied changes nothing;
    // the receipt is written in this same transaction as the change it guards.
    eventId: v.optional(v.string()),
    // For a bounce, the kind the email service reported ("Permanent", "Transient", ...). Only classifies it.
    bounceType: v.optional(v.string()),
    bounceSubType: v.optional(v.string()),
    // The contact tag the email was sent with (newsletters), only to cross-check our own record: never used
    // to choose a contact or workspace.
    tagContact: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (!(await acceptWebhook(ctx, "resend", args.eventId))) return null;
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

    if (args.tagContact !== undefined && args.tagContact !== comm.contactId) {
      logger.warn("Email event's contact tag does not match its message record", {
        externalId: args.externalId, tagContact: args.tagContact, contactId: comm.contactId,
      });
    }

    await ctx.db.patch(comm._id, { status: args.status });

    // A spam complaint stops the person's marketing emails. The contact and
    // workspace come from this message record, never from the report itself.
    if (args.status === "complained") await recordSpamComplaint(ctx, comm);
    // A permanent bounce marks the address the message went to, so senders skip it until it is changed.
    if (args.status === "bounced") await recordBounce(ctx, comm, { type: args.bounceType, subType: args.bounceSubType });

    // A message that was waiting and is now confirmed counts from when it went out.
    if (countsAsContact({ ...comm, status: args.status })) {
      await markContacted(ctx, comm.organizationId, comm.contactId, comm.createdAt);
    }
    // ...and is counted toward the plan now, since it was not counted when
    // recorded. Only from queued or no status: a message recorded as sent was
    // counted then, and a late webhook moving bounced or complained back to
    // delivered or opened must not count it again.
    const notYetCounted = comm.status === undefined || comm.status === "queued";
    if (comm.direction === "outbound" && notYetCounted && wentThrough(args.status)) {
      await incrementUsage(ctx.db, comm.organizationId, comm.channel);
    }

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
export async function incrementUsage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  organizationId: Id<"organizations">,
  channel: "email" | "sms" | "call" | "note",
  count = 1,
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
      patch.emailsSent = existing.emailsSent + count;
    } else {
      patch.smsSent = existing.smsSent + count;
    }
    await db.patch(existing._id, patch);
  } else {
    const org = await db.get(organizationId);
    const limits = getUsageLimits(org?.tier ?? "solo");

    await db.insert("usageLedger", {
      organizationId,
      billingPeriodStart: periodStart,
      billingPeriodEnd: periodEnd,
      emailsSent: channel === "email" ? count : 0,
      emailsLimit: limits.emailsLimit,
      smsSent: channel === "sms" ? count : 0,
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
