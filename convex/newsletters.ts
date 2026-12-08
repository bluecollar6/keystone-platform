import { query, mutation, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { ConvexError, v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { bounceFor } from "./lib/emailBounce";
import { stoppedAddresses } from "./lib/emailOptOut";
import { incrementUsage } from "./communications";
import { logger } from "./lib/logger";
import { refuseUnknownMergeFields } from "./lib/mergeFields";
import { marketingProblem, marketingProblemMessage } from "./lib/marketingReady";
import { TAG_COUNT_CAP } from "./lib/contactPaging";
import { contactsInOrder } from "./contacts";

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
    // A {{field}} nothing can fill is refused, never sent as typed or quietly taken out.
    refuseUnknownMergeFields(newsletter.subject, newsletter.body);
    // Every newsletter carries an unsubscribe link and the workspace's mailing address, or it is not sent.
    const problem = marketingProblem(org);
    if (problem) {
      if (problem === "link_not_set_up") logger.error("Newsletter refused: the unsubscribe link is not set up (UNSUBSCRIBE_LINK_SECRET or CONVEX_SITE_URL)");
      if (problem === "email_not_set_up") logger.error("Newsletter refused: the email service is not set up (RESEND_API_KEY)");
      throw new Error(marketingProblemMessage(problem));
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
      // Send now: marked as sending and the send started together (the scheduled send only runs if this saves).
      await ctx.db.patch(args.id, {
        status: "sending" as const,
        recipientCount,
        sendStartedAt: Date.now(),
        stats: { sent: 0, opens: 0, clicks: 0, bounces: 0 },
      });
      await ctx.scheduler.runAfter(0, internal.newsletterActions.sendNewsletter, { newsletterId: args.id });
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

/** The count reads at most this many contacts; past it the answer is "at least" (shown as "4,000+"). */
export const RECIPIENT_COUNT_CAP = TAG_COUNT_CAP;

/** How many would get it: exact, or, when more contacts were not read, at least `count`. */
type RecipientCount = { count: number; more: boolean };

/**
 * Count who a newsletter would reach (no email, asked to stop and bounced left
 * out), reading at most RECIPIENT_COUNT_CAP contacts through the index that
 * already leaves deleted ones out.
 */
async function countRecipients(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  recipientFilter: "all" | "tags" | "manual",
  recipientTags: string[] | undefined,
  recipientContactIds: Id<"contacts">[] | undefined,
): Promise<RecipientCount> {
  if (recipientFilter === "manual" && recipientContactIds) {
    if (recipientContactIds.length > MAX_NAMED_RECIPIENTS) {
      throw new Error("Choose at most 2,000 people by name. Use a tag to reach more.");
    }
    return { count: (await namedRecipients(ctx, organizationId, recipientContactIds)).length, more: false };
  }
  const read = await contactsInOrder(ctx, organizationId, "name").take(RECIPIENT_COUNT_CAP + 1);
  const more = read.length > RECIPIENT_COUNT_CAP;
  const tags = recipientFilter === "tags" ? recipientTags : undefined;
  const count = read
    .slice(0, RECIPIENT_COUNT_CAP)
    .filter((c) => canEmail(c) && (!tags || Boolean(c.tags?.some((t) => tags.includes(t))))).length;
  return { count, more };
}

/**
 * Get recipient count for preview (before sending), for the form as it is now.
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
  returns: v.object({ count: v.number(), more: v.boolean() }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return await countRecipients(ctx, org._id, args.recipientFilter, args.recipientTags, args.recipientContactIds);
  },
});

/**
 * How many the saved newsletter would go to: what Send now actually sends,
 * asked after saving, for the question before it is sent.
 */
export const getSendCount = query({
  args: { id: v.id("newsletters") },
  returns: v.object({ count: v.number(), more: v.boolean() }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) throw new Error("Newsletter not found");
    return await countRecipients(
      ctx, org._id, newsletter.recipientFilter ?? "all", newsletter.recipientTags, newsletter.recipientContactIds,
    );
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
 * Mark newsletter as failed (internal). If some batches had already gone out,
 * it is not "failed": it is closed as sent part-way, with how many went.
 */
export const markFailed = internalMutation({
  args: {
    id: v.id("newsletters"),
    reason: v.optional(
      v.union(
        v.literal("no_recipients"),
        v.literal("not_sent"),
        v.literal("link_not_set_up"),
        v.literal("no_mailing_address"),
        v.literal("too_many_stops"),
        v.literal("too_long"),
        v.literal("email_not_set_up"),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter) return;
    if ((newsletter.stats?.sent ?? 0) > 0) {
      await ctx.db.patch(args.id, { status: "sent" as const, sentAt: Date.now(), stoppedEarly: true });
      return;
    }
    await ctx.db.patch(args.id, { status: "failed" as const, failedReason: args.reason ?? "not_sent" });
  },
});

/** A send still "sending" this long after it began has stopped: an action cannot run past 10 minutes. */
export const STALLED_AFTER_MS = 30 * 60 * 1000;

/**
 * Close newsletters left in "sending" because their send stopped (or, from
 * before Send now started a send, never began): sent part-way when some went
 * out, failed when none did. Run at the start of the 5-minute newsletter job.
 */
export const closeStalledSends = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const sending = await ctx.db
      .query("newsletters")
      .withIndex("by_status", (q) => q.eq("status", "sending"))
      .take(50);
    let closed = 0;
    for (const newsletter of sending) {
      if (newsletter.sendStartedAt !== undefined && now - newsletter.sendStartedAt < STALLED_AFTER_MS) continue;
      if ((newsletter.stats?.sent ?? 0) > 0) {
        await ctx.db.patch(newsletter._id, { status: "sent" as const, sentAt: now, stoppedEarly: true });
      } else {
        await ctx.db.patch(newsletter._id, { status: "failed" as const, failedReason: "not_sent" as const });
      }
      closed++;
    }
    return closed;
  },
});

/**
 * Turn a failed newsletter that sent nothing back into a draft, to edit and
 * send again. Agents and above, own workspace. Refused once anything was sent.
 */
export const reopen = mutation({
  args: { id: v.id("newsletters") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) throw new Error("Newsletter not found");
    if (newsletter.status !== "failed" || (newsletter.stats?.sent ?? 0) > 0) {
      throw new Error("Only a newsletter that sent nothing can be opened again");
    }
    await ctx.db.patch(args.id, {
      status: "draft" as const,
      failedReason: undefined,
      sendStartedAt: undefined,
      stoppedEarly: undefined,
      stats: undefined,
    });
    return null;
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
      sendStartedAt: Date.now(),
      stats: { sent: 0, opens: 0, clicks: 0, bounces: 0 },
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
/** The workspace owner, whose details fill the agent merge fields (as for drips). */
export const getAgentInternal = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", args.organizationId))
      .take(100);
    return users.find((u) => u.role === "owner") ?? users[0] ?? null;
  },
});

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
    sends: v.array(
      v.object({ contactId: v.id("contacts"), toEmail: v.string(), externalId: v.string(), subject: v.optional(v.string()) }),
    ),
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
        subject: send.subject ?? newsletter.subject,
        status: "sent",
        externalId: send.externalId,
        toEmail: send.toEmail.trim().toLowerCase(),
        newsletterId: newsletter._id,
        createdAt,
      });
      recorded++;
    }
    const accepted = Math.min(Math.max(0, Math.floor(args.accepted)), MAX_SENDS_RECORDED);
    if (accepted > 0) {
      await incrementUsage(ctx.db, newsletter.organizationId, "email", accepted);
      // Progress, so the screen can say how many have gone while it sends.
      const stats = newsletter.stats ?? { sent: 0, opens: 0, clicks: 0, bounces: 0 };
      await ctx.db.patch(newsletter._id, { stats: { ...stats, sent: stats.sent + accepted } });
    }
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
  handler: async (ctx, args) => (await sendList(ctx, args)).recipients,
});

/**
 * The send's list (getRecipients), and the contacts it left out because their main address reads stopped while
 * their flag says they get emails: the send carries those (emailOptOut.carryStopsFoundAtSend).
 */
export const getSendList = internalQuery({
  args: {
    organizationId: v.id("organizations"),
    recipientFilter: v.union(v.literal("all"), v.literal("tags"), v.literal("manual")),
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
  },
  handler: async (ctx, args) => await sendList(ctx, args),
});

async function sendList(
  ctx: QueryCtx,
  args: {
    organizationId: Id<"organizations">;
    recipientFilter: "all" | "tags" | "manual";
    recipientTags?: string[];
    recipientContactIds?: Id<"contacts">[];
  },
): Promise<{ recipients: Doc<"contacts">[]; stoppedButOn: Id<"contacts">[] }> {
  // A backstop to the flag: whose main address reads stopped is never sent to, even if its flag says otherwise.
  // One range read of the workspace's stopped addresses, not one read per recipient; past SEND_CHECK_MAX of them
  // the newsletter is refused (ConvexError "too_many_stops"), never sent unchecked.
  const stopped = await stoppedAddresses(ctx, args.organizationId);
  if (!stopped) throw new ConvexError("too_many_stops");
  const stoppedButOn: Id<"contacts">[] = [];
  const notStopped = (list: Doc<"contacts">[]) => {
    const kept = list.filter((c) => {
      if (!stopped.has(c.primaryEmail?.trim().toLowerCase() ?? "")) return true;
      stoppedButOn.push(c._id);
      return false;
    });
    if (kept.length < list.length) {
      logger.warn(`Newsletter recipients: ${list.length - kept.length} left out because their address reads stopped while the contact did not`);
    }
    return kept;
  };

  if (args.recipientFilter === "manual" && args.recipientContactIds) {
    // Checked again at send time: only this newsletter's own workspace, never a deleted or unsubscribed person.
    const recipients = notStopped(await namedRecipients(ctx, args.organizationId, args.recipientContactIds));
    return { recipients, stoppedButOn };
  }

  const allContacts = await ctx.db
    .query("contacts")
    .withIndex("by_organizationId", (q) =>
      q.eq("organizationId", args.organizationId)
    )
    .collect();

  const eligible = notStopped(allContacts.filter(
    (c) => !c.deletedAt && !c.unsubscribed && c.primaryEmail && !bounceFor(c, c.primaryEmail)
  ));

  if (args.recipientFilter === "tags" && args.recipientTags) {
    const recipientTags = args.recipientTags;
    return { recipients: eligible.filter((c) => c.tags?.some((t) => recipientTags.includes(t))), stoppedButOn };
  }

  return { recipients: eligible, stoppedButOn };
}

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
