import { query, mutation, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { bounceFor } from "./lib/emailBounce";
import { incrementUsage } from "./communications";
import { logger } from "./lib/logger";

/** The most people a newsletter can name one by one; a tag reaches more. */
const MAX_NAMED_RECIPIENTS = 2000;

/**
 * A contact named by id as a recipient, only if it belongs to this workspace and
 * is not deleted. Every read and send goes through this, so an id from another
 * workspace (or one saved before this check existed) never returns or sends anyone.
 */
async function ownContact(ctx: QueryCtx, organizationId: Id<"organizations">, id: Id<"contacts">) {
  const contact = await ctx.db.get(id);
  return contact && contact.organizationId === organizationId && !contact.deletedAt ? contact : null;
}

/**
 * Can be sent a newsletter: has an email, has not asked to stop getting emails, and that email has not
 * hard-bounced (until it is changed).
 */
const canEmail = (contact: Doc<"contacts">) =>
  !contact.unsubscribed && Boolean(contact.primaryEmail) && !bounceFor(contact, contact.primaryEmail);

/** The named recipients who would actually get it: this workspace's, not deleted, emailable, each once. */
async function namedRecipients(ctx: QueryCtx, organizationId: Id<"organizations">, ids: Id<"contacts">[]) {
  const recipients: Doc<"contacts">[] = [];
  for (const id of new Set(ids)) {
    const contact = await ownContact(ctx, organizationId, id);
    if (contact && canEmail(contact)) recipients.push(contact);
  }
  return recipients;
}

const blockValidator = v.object({
  type: v.string(),
  content: v.optional(v.any()),
});

const statusValidator = v.union(
  v.literal("draft"),
  v.literal("scheduled"),
  v.literal("sending"),
  v.literal("sent"),
  v.literal("failed")
);

const recipientFilterValidator = v.optional(
  v.union(v.literal("all"), v.literal("tags"), v.literal("manual"))
);

/**
 * List newsletters for the org.
 */
export const list = query({
  args: {
    status: v.optional(statusValidator),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let newsletters = await ctx.db
      .query("newsletters")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .order("desc")
      .collect();

    if (args.status) {
      newsletters = newsletters.filter((n) => n.status === args.status);
    }

    return newsletters;
  },
});

/**
 * Get a single newsletter.
 */
export const get = query({
  args: { id: v.id("newsletters") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) return null;
    return newsletter;
  },
});

/**
 * Create a new newsletter (draft).
 */
export const create = mutation({
  args: {
    name: v.string(),
    subject: v.string(),
    body: v.optional(v.string()),
    blocks: v.optional(v.array(blockValidator)),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    return await ctx.db.insert("newsletters", {
      organizationId: org._id,
      name: args.name,
      subject: args.subject,
      body: args.body ?? "",
      blocks: args.blocks,
      status: "draft",
      createdAt: Date.now(),
    });
  },
});

/**
 * Update a newsletter.
 */
export const update = mutation({
  args: {
    id: v.id("newsletters"),
    name: v.optional(v.string()),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    blocks: v.optional(v.array(blockValidator)),
    recipientFilter: recipientFilterValidator,
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) {
      throw new Error("Newsletter not found");
    }
    if (newsletter.status !== "draft") {
      throw new Error("Cannot edit a newsletter that is not in draft status");
    }

    const { id: _id, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }
    // People named one by one must be this workspace's own, and must not have asked to stop getting emails.
    if (args.recipientContactIds !== undefined) {
      const ids = [...new Set(args.recipientContactIds)];
      if (ids.length > MAX_NAMED_RECIPIENTS) {
        throw new Error("Choose at most 2,000 people by name. Use a tag to reach more.");
      }
      for (const id of ids) {
        const contact = await ownContact(ctx, org._id, id);
        if (!contact) throw new Error("Some of those people are not in your contacts. Reload and choose again.");
        if (contact.unsubscribed) {
          throw new Error(`${contact.primaryName} asked not to get emails, so they cannot be added.`);
        }
      }
      patch.recipientContactIds = ids;
    }

    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Schedule a newsletter for sending.
 */
export const schedule = mutation({
  args: {
    id: v.id("newsletters"),
    scheduledAt: v.optional(v.number()), // If undefined, send now
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) {
      throw new Error("Newsletter not found");
    }
    if (newsletter.status !== "draft") {
      throw new Error("Newsletter is not in draft status");
    }

    // Calculate recipient count
    let recipientCount = 0;
    if (
      newsletter.recipientFilter === "manual" &&
      newsletter.recipientContactIds
    ) {
      recipientCount = (await namedRecipients(ctx, org._id, newsletter.recipientContactIds)).length;
    } else if (newsletter.recipientFilter === "tags" && newsletter.recipientTags) {
      const recipientTags = newsletter.recipientTags;
      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", org._id)
        )
        .collect();
      recipientCount = contacts.filter(
        (c) =>
          !c.deletedAt &&
          !c.unsubscribed &&
          !bounceFor(c, c.primaryEmail) &&
          c.primaryEmail &&
          c.tags?.some((t) => recipientTags.includes(t))
      ).length;
    } else {
      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", org._id)
        )
        .collect();
      recipientCount = contacts.filter(
        (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail && !bounceFor(c, c.primaryEmail)
      ).length;
    }

    if (args.scheduledAt) {
      await ctx.db.patch(args.id, {
        status: "scheduled" as const,
        scheduledAt: args.scheduledAt,
        recipientCount,
      });
    } else {
      // Mark as sending (the action will handle actual send)
      await ctx.db.patch(args.id, {
        status: "sending" as const,
        recipientCount,
      });
    }

    return { recipientCount };
  },
});

/**
 * Delete a draft newsletter.
 */
export const remove = mutation({
  args: { id: v.id("newsletters") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) {
      throw new Error("Newsletter not found");
    }
    if (newsletter.status !== "draft") {
      throw new Error("Can only delete draft newsletters");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * Get recipient count for preview (before sending).
 */
export const getRecipientCount = query({
  args: {
    recipientFilter: v.union(
      v.literal("all"),
      v.literal("tags"),
      v.literal("manual")
    ),
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    if (args.recipientFilter === "manual" && args.recipientContactIds) {
      if (args.recipientContactIds.length > MAX_NAMED_RECIPIENTS) {
        throw new Error("Choose at most 2,000 people by name. Use a tag to reach more.");
      }
      return (await namedRecipients(ctx, org._id, args.recipientContactIds)).length;
    }

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    const eligible = contacts.filter(
      (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail && !bounceFor(c, c.primaryEmail)
    );

    if (args.recipientFilter === "tags" && args.recipientTags) {
      const recipientTags = args.recipientTags;
      return eligible.filter((c) =>
        c.tags?.some((t) => recipientTags.includes(t))
      ).length;
    }

    return eligible.length;
  },
});

/**
 * Mark newsletter as sent (internal, called after sending completes).
 */
export const markSent = internalMutation({
  args: {
    id: v.id("newsletters"),
    sentCount: v.number(),
    recipientCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      status: "sent" as const,
      sentAt: Date.now(),
      ...(args.recipientCount !== undefined ? { recipientCount: args.recipientCount } : {}),
      stats: {
        sent: args.sentCount,
        opens: 0,
        clicks: 0,
        bounces: 0,
      },
    });
  },
});

/**
 * Mark newsletter as failed (internal).
 */
export const markFailed = internalMutation({
  args: {
    id: v.id("newsletters"),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      status: "failed" as const,
    });
  },
});

/**
 * Mark newsletter as sending (internal).
 */
export const markSending = internalMutation({
  args: {
    id: v.id("newsletters"),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      status: "sending" as const,
    });
  },
});

// ─── Internal queries for newsletter actions ────────────────────────────────

/**
 * Get a newsletter by ID (no auth check, internal only).
 */
export const getInternal = internalQuery({
  args: { id: v.id("newsletters") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

/**
 * Get an org by ID (internal only).
 */
export const getOrgInternal = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.organizationId);
  },
});

/** Most sends recorded at once: one batch, as the email service takes them. */
const MAX_SENDS_RECORDED = 100;

/**
 * Record one accepted batch of a newsletter: one outbound email row per
 * recipient, with the email service's id and the address it went to, so a
 * later delivery, open, complaint or bounce finds that person. No body (it is
 * on the newsletter). The accepted emails count toward the month's email use.
 * A recipient copy never moves "Last contacted" (lib/lastContacted). Only the
 * newsletter's own workspace's contacts are recorded.
 */
export const recordSends = internalMutation({
  args: {
    newsletterId: v.id("newsletters"),
    accepted: v.number(),
    sends: v.array(v.object({ contactId: v.id("contacts"), toEmail: v.string(), externalId: v.string() })),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    const newsletter = await ctx.db.get(args.newsletterId);
    if (!newsletter) return 0;
    const createdAt = Date.now();
    let recorded = 0;
    for (const send of args.sends.slice(0, MAX_SENDS_RECORDED)) {
      const contact = await ctx.db.get(send.contactId);
      if (!contact || contact.organizationId !== newsletter.organizationId) {
        logger.warn("Newsletter send for a contact outside its workspace was not recorded", {
          newsletterId: args.newsletterId, contactId: send.contactId,
        });
        continue;
      }
      await ctx.db.insert("communications", {
        organizationId: newsletter.organizationId,
        contactId: contact._id,
        channel: "email",
        direction: "outbound",
        subject: newsletter.subject,
        status: "sent",
        externalId: send.externalId,
        toEmail: send.toEmail.trim().toLowerCase(),
        newsletterId: newsletter._id,
        createdAt,
      });
      recorded++;
    }
    const accepted = Math.min(Math.max(0, Math.floor(args.accepted)), MAX_SENDS_RECORDED);
    if (accepted > 0) await incrementUsage(ctx.db, newsletter.organizationId, "email", accepted);
    return recorded;
  },
});

/**
 * Get recipients for a newsletter (internal only).
 */
export const getRecipients = internalQuery({
  args: {
    organizationId: v.id("organizations"),
    recipientFilter: v.union(
      v.literal("all"),
      v.literal("tags"),
      v.literal("manual")
    ),
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
  },
  handler: async (ctx, args) => {
    if (args.recipientFilter === "manual" && args.recipientContactIds) {
      // Checked again at send time: only this newsletter's own workspace, never a deleted or unsubscribed person.
      return await namedRecipients(ctx, args.organizationId, args.recipientContactIds);
    }

    const allContacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const eligible = allContacts.filter(
      (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail && !bounceFor(c, c.primaryEmail)
    );

    if (args.recipientFilter === "tags" && args.recipientTags) {
      const recipientTags = args.recipientTags;
      return eligible.filter((c) =>
        c.tags?.some((t) => recipientTags.includes(t))
      );
    }

    return eligible;
  },
});

/**
 * Get newsletters that are scheduled and due to send.
 */
export const getDueNewsletters = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const scheduled = await ctx.db
      .query("newsletters")
      .withIndex("by_status", (q) => q.eq("status", "scheduled"))
      .collect();

    return scheduled.filter(
      (n) => n.scheduledAt && n.scheduledAt <= now
    );
  },
});
