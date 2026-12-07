import { query, mutation, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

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
      recipientCount = newsletter.recipientContactIds.length;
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
        (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail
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
      return args.recipientContactIds.length;
    }

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    const eligible = contacts.filter(
      (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail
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
      const contacts = [];
      for (const id of args.recipientContactIds) {
        const contact = await ctx.db.get(id);
        if (
          contact &&
          !contact.deletedAt &&
          !contact.unsubscribed &&
          contact.primaryEmail
        ) {
          contacts.push(contact);
        }
      }
      return contacts;
    }

    const allContacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .collect();

    const eligible = allContacts.filter(
      (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail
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
