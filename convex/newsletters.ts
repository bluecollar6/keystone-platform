import { query, mutation, internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { ConvexError, v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { bounceFor } from "./lib/emailBounce";
import { addressStopped, cleanAddress } from "./lib/emailOptOut";
import { agentDetails, headerName, incrementUsage, oneLine } from "./communications";
import { logger } from "./lib/logger";
import { unknownMergeFields, unknownMergeFieldsMessage } from "./lib/mergeFields";
import { composeProblem, marketingProblem, marketingProblemMessage, marketingProblems, senderAddress } from "./lib/marketingReady";
import { NEWSLETTER_CHANGED_WHILE_SAVING, newsletterNameProblem, newsletterVersion, sendEndedAlert, sentAny, type EndReason } from "./lib/newsletterText";
import { refuseOtherWorkspace } from "./lib/otherWorkspace";
import { tagsAimedNow } from "./lib/tagChanges";
import { TEMPLATE_LIMITS, byteSize, characterCount } from "./lib/templateText";
import { mergeFields, nameStands, substituteVariables } from "./templates";
import { TAG_COUNT_CAP } from "./lib/contactPaging";
import { contactsInOrder } from "./contacts";

/** The most people a newsletter can name one by one; a tag reaches more. */
const MAX_NAMED_RECIPIENTS = 2000;

/**
 * Every refusal here is a ConvexError, so its words reach the agent from a live backend too (a plain Error arrives
 * there as "Server Error"). One that is gone, or never this workspace's, is told the same way.
 */
const NEWSLETTER_GONE = "This newsletter is gone. Reload to see where it stands.";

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

/** Who a newsletter was saved to go to. */
type Choice = Pick<Doc<"newsletters">, "recipientFilter" | "recipientTags" | "recipientContactIds">;

/** Whether a contact is in the group chosen. Only "all" is everyone: no choice saved, or "tags" with none, is nobody. */
const inChoice = (contact: Doc<"contacts">, choice: Choice): boolean =>
  choice.recipientFilter === "all" ||
  (choice.recipientFilter === "tags" && Boolean(contact.tags?.some((tag) => choice.recipientTags?.includes(tag))));

/** What is missing from the choice of who gets it, or null. */
function choiceProblem(choice: Choice): string | null {
  if (!choice.recipientFilter) return "Choose who gets this newsletter first.";
  if (choice.recipientFilter === "tags" && !choice.recipientTags?.length) return "Choose at least one tag first, or choose All contacts.";
  if (choice.recipientFilter === "manual" && !choice.recipientContactIds?.length) return "Choose at least one person first.";
  return null;
}

/** People named one by one, each once: they must be this workspace's own, and must not have asked to stop getting emails. */
async function checkedNames(ctx: QueryCtx, organizationId: Id<"organizations">, named: Id<"contacts">[]) {
  const ids = [...new Set(named)];
  if (ids.length > MAX_NAMED_RECIPIENTS) {
    throw new ConvexError("Choose at most 2,000 people by name. Use a tag to reach more.");
  }
  for (const id of ids) {
    const contact = await ownContact(ctx, organizationId, id);
    // With a code, so the form can say what to do about it. The same words whether gone or never theirs.
    if (!contact) throw new ConvexError({ code: "person_gone", message: "Some of those people are not in your contacts. Reload and choose again." });
    if (contact.unsubscribed) {
      throw new ConvexError({ code: "person_stopped", message: `${contact.primaryName} asked not to get emails, so they cannot be added.` });
    }
  }
  return ids;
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

/** The most newsletters the list shows, newest first (with bodies capped at 50,000 bytes, at most about 5 MB read). */
export const NEWSLETTERS_SHOWN = 100;

/** Words longer than a newsletter keeps are refused when saved. What is missing is only asked for when it is sent. */
function refuseTooLong(words: { name?: string; subject?: string; body?: string }) {
  if (characterCount(words.name ?? "") > TEMPLATE_LIMITS.name) throw new ConvexError(`Keep the name to ${TEMPLATE_LIMITS.name} characters.`);
  if (characterCount(words.subject ?? "") > TEMPLATE_LIMITS.subject) throw new ConvexError(`Keep the subject to ${TEMPLATE_LIMITS.subject} characters.`);
  if (byteSize(words.body ?? "") > TEMPLATE_LIMITS.body) throw new ConvexError("The newsletter is too long. Shorten it.");
}

/**
 * The workspace's newest newsletters, or the newest with one status: without their words, which only the
 * newsletter's own page needs.
 */
export const list = query({
  args: {
    status: v.optional(statusValidator),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const { status } = args;
    const newsletters = status
      ? ctx.db.query("newsletters").withIndex("by_organizationId_and_status", (q) => q.eq("organizationId", org._id).eq("status", status))
      : ctx.db.query("newsletters").withIndex("by_organizationId", (q) => q.eq("organizationId", org._id));
    const newest = await newsletters.order("desc").take(NEWSLETTERS_SHOWN);
    return newest.map(({ body: _body, blocks: _blocks, recipientContactIds: _named, ...shown }) => shown);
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
 * What the newsletter screens show before a send: everything that stops it now, where replies go, and the sender's
 * own details and the footer as the email carries them. The sender is whoever pressed Send, or whoever is looking.
 * Their name comes from where the email takes it (claimPage, when nobody is signed in): Personalize or their team
 * record, never the sign-in. Only the address for replies can be the sign-in's, as schedule keeps it.
 */
export const sender = query({
  args: { id: v.optional(v.id("newsletters")) },
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const newsletter = args.id ? await ctx.db.get(args.id) : null;
    const saved = newsletter?.organizationId === org._id ? newsletter : null;
    const by = saved?.sentBy && saved.status !== "draft" ? saved.sentBy : identity.subject;
    const agent = await agentDetails(ctx, org, by, by === identity.subject ? { email: identity.email } : {});
    const repliesTo = (saved?.status !== "draft" ? saved?.replyTo : undefined) ?? agent.email ?? null;
    const fields = mergeFields({ primaryName: "" }, { ...agent, email: repliesTo ?? undefined }, org);
    return {
      problems: marketingProblems(org),
      repliesTo,
      ...(await nameStands(ctx, org, by, agent.name)),
      agent: {
        agentName: fields["{{agentName}}"],
        agentPhone: fields["{{agentPhone}}"],
        agentEmail: fields["{{agentEmail}}"],
        companyName: fields["{{companyName}}"],
      },
      mailingAddress: org.physicalAddress?.trim() || null,
    };
  },
});

/** The records of one newsletter looked through, and the most people named. */
const RESULTS_READ = 4000;
const RESULTS_NAMED = 50;

/**
 * Who certainly or possibly did not get a newsletter that went out: refused, not confirmed, or sent back by their
 * mail server since. Their names, to fix the address (nothing of someone deleted since); `more` when not everyone could be named or looked through.
 */
export const notReached = query({
  args: { id: v.id("newsletters") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) return null;
    const rows = await ctx.db
      .query("communications")
      .withIndex("by_newsletterId_and_contactId", (q) => q.eq("newsletterId", args.id))
      .take(RESULTS_READ + 1);
    const missed = rows.slice(0, RESULTS_READ).filter((row) => row.status === "failed" || row.status === "unconfirmed" || row.status === "bounced");
    const people = await Promise.all(
      missed.slice(0, RESULTS_NAMED).map(async (row) => {
        const contact = await ownContact(ctx, org._id, row.contactId);
        const why: "refused" | "unconfirmed" | "bounced" =
          row.status === "failed" ? "refused" : row.status === "unconfirmed" ? "unconfirmed" : "bounced";
        return { contactId: contact?._id ?? null, name: contact?.primaryName ?? "Someone no longer in your contacts", email: contact ? (row.toEmail ?? "") : "", why };
      }),
    );
    return { people, more: missed.length > RESULTS_NAMED || rows.length > RESULTS_READ };
  },
});

/**
 * Create a new newsletter (draft), with who it goes to as chosen on the form. Left out, nobody is chosen yet, and it
 * cannot be sent until someone is.
 */
export const create = mutation({
  args: {
    name: v.string(),
    subject: v.string(),
    body: v.optional(v.string()),
    blocks: v.optional(v.array(blockValidator)),
    recipientFilter: recipientFilterValidator,
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
    /** The workspace the form was opened in: refused when another one is signed in to now. */
    workspace: v.optional(v.id("organizations")),
  },
  handler: async (ctx, args) => {
    if (args.workspace !== undefined) refuseOtherWorkspace((await getAuthenticatedOrg(ctx)).org._id, args.workspace);
    const { org } = await getWritableOrg(ctx);
    const nameProblem = newsletterNameProblem(args.name);
    if (nameProblem) throw new ConvexError(nameProblem);
    refuseTooLong(args);

    return await ctx.db.insert("newsletters", {
      organizationId: org._id,
      name: args.name.trim(),
      subject: args.subject.trim(),
      body: args.body ?? "",
      blocks: args.blocks,
      recipientFilter: args.recipientFilter,
      recipientTags: args.recipientTags,
      recipientContactIds: args.recipientContactIds && (await checkedNames(ctx, org._id, args.recipientContactIds)),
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
    /** What the form was showing as saved (newsletterVersion). */
    basedOn: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) {
      throw new ConvexError(NEWSLETTER_GONE);
    }
    if (newsletter.status !== "draft") {
      throw new ConvexError("This newsletter is not a draft any more, so it cannot be changed. Reload to see where it stands.");
    }
    if (args.basedOn !== undefined && args.basedOn !== newsletterVersion(newsletter)) throw new ConvexError(NEWSLETTER_CHANGED_WHILE_SAVING);
    const nameProblem = args.name === undefined ? null : newsletterNameProblem(args.name);
    if (nameProblem) throw new ConvexError(nameProblem);
    refuseTooLong(args);

    const { id: _id, basedOn: _basedOn, ...updates } = { ...args, name: args.name?.trim(), subject: args.subject?.trim() };
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }
    if (args.recipientContactIds !== undefined) {
      patch.recipientContactIds = await checkedNames(ctx, org._id, args.recipientContactIds);
    }

    await ctx.db.patch(args.id, patch);
  },
});

/** A newsletter of this workspace, for someone who may change it. */
async function ownNewsletter(ctx: MutationCtx, id: Id<"newsletters">) {
  const found = await getWritableOrg(ctx);
  const newsletter = await ctx.db.get(id);
  if (!newsletter || newsletter.organizationId !== found.org._id) throw new ConvexError(NEWSLETTER_GONE);
  return { ...found, newsletter };
}

/** Refuses when a marketing email could not go now: the unsubscribe link, the email service, the mailing address. */
function refuseNotReady(org: Doc<"organizations">) {
  const problem = marketingProblem(org);
  if (!problem) return;
  // Only the mailing address is the agent's to fill in.
  if (problem !== "no_mailing_address") logger.error(`Newsletter refused: ${problem}`);
  throw new ConvexError(marketingProblemMessage(problem));
}

/** Marks a newsletter as sending from its first person, and starts it (only if this saves); a scheduled one is counted again first. */
async function startSending(ctx: MutationCtx, id: Id<"newsletters">, { wasScheduled = false } = {}) {
  const now = Date.now();
  await ctx.db.patch(id, {
    status: "sending" as const,
    sendStartedAt: now,
    lastPageAt: now,
    sendAfter: undefined,
    stats: { sent: 0, opens: 0, clicks: 0, bounces: 0 },
    refused: 0,
    unconfirmed: 0,
  });
  if (wasScheduled) await ctx.scheduler.runAfter(0, internal.newsletters.countThenSend, { newsletterId: id });
  else await ctx.scheduler.runAfter(0, internal.newsletterActions.sendNewsletter, { newsletterId: id });
}

/**
 * A scheduled newsletter was counted when it was scheduled, maybe days ago: whoever asked to stop since is no surprise
 * when it ends. Its own step, since a count reads thousands of contacts and many can be due at once; if it fails, startDue sends it.
 */
export const countThenSend = internalMutation({
  args: { newsletterId: v.id("newsletters") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const newsletter = await ctx.db.get(args.newsletterId);
    if (newsletter?.status !== "sending") return null;
    const recipientTags = await tagsAimedNow(ctx, newsletter.organizationId, newsletter.recipientTags);
    const { count } = await countRecipients(ctx, newsletter.organizationId, { ...newsletter, recipientTags });
    await ctx.db.patch(newsletter._id, { recipientCount: count });
    await ctx.scheduler.runAfter(0, internal.newsletterActions.sendNewsletter, { newsletterId: newsletter._id });
    return null;
  },
});

/**
 * Send a draft now, or at `scheduledAt`. Everything that would stop it is refused here, with why.
 */
export const schedule = mutation({
  args: {
    id: v.id("newsletters"),
    scheduledAt: v.optional(v.number()), // If undefined, send now
    /** What was on the screen when it was confirmed (newsletterVersion). */
    basedOn: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org, identity, newsletter } = await ownNewsletter(ctx, args.id);
    if (newsletter.status !== "draft") {
      throw new ConvexError("This newsletter is not a draft any more. Reload to see where it stands.");
    }
    if (args.basedOn !== undefined && args.basedOn !== newsletterVersion(newsletter)) throw new ConvexError(NEWSLETTER_CHANGED_WHILE_SAVING);
    const problem = choiceProblem(newsletter) ?? composeProblem(newsletter.subject, newsletter.body);
    if (problem) throw new ConvexError(problem);
    // A {{field}} nothing can fill is refused, never sent as typed or quietly taken out. The same words as
    // refuseUnknownMergeFields, which templates (live) also uses and is left as it is: here they go as a ConvexError.
    const unknown = unknownMergeFields(newsletter.subject, newsletter.body);
    if (unknown.length > 0) throw new ConvexError(unknownMergeFieldsMessage(unknown));
    refuseNotReady(org);
    if (args.scheduledAt !== undefined && !(args.scheduledAt > Date.now())) throw new ConvexError("Choose a time that has not passed yet.");
    const agent = await agentDetails(ctx, org, identity.subject, identity);
    if (!agent.email) throw new ConvexError("Open Personalize, check your email address and press Save first, so their replies reach you.");
    const { count, more } = await countRecipients(ctx, org._id, newsletter);
    if (count === 0 && !more) throw new ConvexError("No one chosen can get an email right now, so there is nobody to send it to.");

    await ctx.db.patch(args.id, {
      recipientCount: count,
      sentBy: identity.subject,
      replyTo: agent.email,
      ...(args.scheduledAt === undefined ? {} : { status: "scheduled" as const, scheduledAt: args.scheduledAt }),
    });
    if (args.scheduledAt === undefined) await startSending(ctx, args.id);
    // `more`: the count stopped at the most it reads, so there are at least that many.
    return { recipientCount: count, ...(more ? { more: true as const } : {}) };
  },
});

/** Take a scheduled newsletter back before its time: a draft again, so it can be changed, sent or deleted. */
export const unschedule = mutation({
  args: { id: v.id("newsletters") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { newsletter } = await ownNewsletter(ctx, args.id);
    if (newsletter.status !== "scheduled") throw new ConvexError("This newsletter is not waiting to be sent any more. Reload to see where it stands.");
    await ctx.db.patch(args.id, { status: "draft" as const, scheduledAt: undefined });
    return null;
  },
});

/** Stop a newsletter that is sending. The few emails already in hand (one page at most) may still go. */
export const stop = mutation({
  args: { id: v.id("newsletters") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { newsletter } = await ownNewsletter(ctx, args.id);
    if (newsletter.status !== "sending") throw new ConvexError("This newsletter is not sending any more.");
    await endSend(ctx, newsletter, "stopped");
    return null;
  },
});

/**
 * Carry on a newsletter that stopped part-way, with the same words: everyone is gone through again, and whoever got
 * it, or may have got it, is left out (claimPage).
 */
export const carryOn = mutation({
  args: { id: v.id("newsletters") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, newsletter } = await ownNewsletter(ctx, args.id);
    if (newsletter.status !== "sent" || !newsletter.stoppedEarly || !newsletter.stopReason) {
      throw new ConvexError("Only a newsletter that stopped part-way can carry on.");
    }
    refuseNotReady(org);
    await ctx.db.patch(args.id, {
      status: "sending" as const, lastPageAt: Date.now(), sendAfter: undefined, sentAt: undefined, stoppedEarly: undefined, stopReason: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.newsletterActions.sendNewsletter, { newsletterId: args.id });
    return null;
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
      throw new ConvexError(NEWSLETTER_GONE);
    }
    if (newsletter.status !== "draft") {
      throw new ConvexError("Can only delete draft newsletters");
    }
    await ctx.db.delete(args.id);
  },
});

/** The count reads at most this many contacts; past it the answer is "at least" (shown as "4,000+"). */
export const RECIPIENT_COUNT_CAP = TAG_COUNT_CAP;

/**
 * How many would get it: exact, or, when more contacts were not read, at least `count`. `sharing`, when any: how many
 * more were chosen whose address somebody counted already has (one mailbox gets one copy).
 */
/** Why someone chosen does not get it. */
export type LeftOutWhy = "no_email" | "asked_to_stop" | "bounced" | "address_stopped";
/** Who it goes to and who is left out, by name, as far as the count read (the form shows them under the count). */
export type RecipientPeople = {
  /** The first addresses it goes to, each by the names of the people at it: more than one share it, and get one copy. */
  gets: string[][];
  /** Beside `gets`, address by address: how many more share it than are named (only there when any do). */
  getsOthers?: number[];
  /** The first people left out, each with why. */
  left: Array<{ name: string; why: LeftOutWhy }>;
  /** Everyone left out, of those read. */
  leftCount: number;
  /** Everyone in the choice, of those read, whether they get it or not. */
  inChoice: number;
  /** The first person who has an address to themselves: the preview can show the email as they would get it. */
  first?: { name: string; spouseName?: string };
};
type RecipientCount = { count: number; more: boolean; sharing?: number; people?: RecipientPeople };
const recipientCount = v.object({
  count: v.number(),
  more: v.boolean(),
  sharing: v.optional(v.number()),
  people: v.optional(
    v.object({
      gets: v.array(v.array(v.string())),
      getsOthers: v.optional(v.array(v.number())),
      left: v.array(
        v.object({
          name: v.string(),
          why: v.union(v.literal("no_email"), v.literal("asked_to_stop"), v.literal("bounced"), v.literal("address_stopped")),
        }),
      ),
      leftCount: v.number(),
      inChoice: v.number(),
      first: v.optional(v.object({ name: v.string(), spouseName: v.optional(v.string()) })),
    }),
  ),
});

/** The workspace's stopped addresses looked through for a count; a send checks each address itself. */
const STOPS_READ = 4000;
/** How many addresses, and how many people left out, a count names; the form says "and N more" for the rest. */
export const PEOPLE_NAMED = 10;
/** The most names given for one shared address. */
const NAMES_PER_ADDRESS = 5;

/** Why this person would not be sent it, or null when they would: as the send leaves people out (canEmail, then the stops). */
function leftOutWhy(contact: Doc<"contacts">, stopped: Set<string>): LeftOutWhy | null {
  const address = cleanAddress(contact.primaryEmail);
  if (address === undefined) return "no_email";
  if (contact.unsubscribed) return "asked_to_stop";
  if (bounceFor(contact, contact.primaryEmail)) return "bounced";
  return stopped.has(address) ? "address_stopped" : null;
}

/**
 * Count who a newsletter would reach (no email, asked to stop and bounced left out, one for each address, as the send
 * does: nextPeople), reading at most RECIPIENT_COUNT_CAP contacts through the index that already leaves deleted ones
 * out. `named`: with who they are (`people`), from the same reads: no contact is read for it that the count does not.
 */
async function countRecipients(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  choice: Choice,
  named = false,
): Promise<RecipientCount> {
  // Nothing chosen is nobody: no contact is read.
  if (choiceProblem(choice)) return { count: 0, more: false };
  let chosen: Doc<"contacts">[];
  let more = false;
  if (choice.recipientFilter === "manual") {
    const ids = [...new Set(choice.recipientContactIds ?? [])];
    if (ids.length > MAX_NAMED_RECIPIENTS) {
      throw new ConvexError("Choose at most 2,000 people by name. Use a tag to reach more.");
    }
    chosen = [];
    for (const id of ids) {
      const contact = await ownContact(ctx, organizationId, id);
      if (contact) chosen.push(contact);
    }
    chosen.sort((one, other) => one.primaryName.localeCompare(other.primaryName));
  } else {
    const read = await contactsInOrder(ctx, organizationId, "name").take(RECIPIENT_COUNT_CAP + 1);
    more = read.length > RECIPIENT_COUNT_CAP;
    chosen = read.slice(0, RECIPIENT_COUNT_CAP).filter((contact) => inChoice(contact, choice));
  }
  // The stopped addresses are read only when someone chosen could otherwise be sent it.
  const stopped = chosen.some((contact) => canEmail(contact) && cleanAddress(contact.primaryEmail) !== undefined)
    ? new Set(
        (
          await ctx.db
            .query("emailAddressStates")
            .withIndex("by_organizationId_stopped", (q) => q.eq("organizationId", organizationId).eq("stopped", true))
            .take(STOPS_READ)
        ).map((one) => one.address),
      )
    : new Set<string>();
  // One copy for each address, whoever shares it.
  const byAddress = new Map<string, Doc<"contacts">[]>();
  const left: RecipientPeople["left"] = [];
  let leftCount = 0;
  for (const contact of chosen) {
    const why = leftOutWhy(contact, stopped);
    if (why !== null) {
      leftCount += 1;
      if (left.length < PEOPLE_NAMED) left.push({ name: contact.primaryName, why });
      continue;
    }
    const address = cleanAddress(contact.primaryEmail) as string;
    const sharers = byAddress.get(address);
    if (sharers) sharers.push(contact);
    else byAddress.set(address, [contact]);
  }
  const count = byAddress.size;
  const sharing = chosen.length - leftCount - count;
  const counted = { count, ...(sharing > 0 ? { sharing } : {}), more };
  if (!named) return counted;
  const addresses = [...byAddress.values()];
  // Which of a shared address's people gets the copy is the send's choice, so only someone alone at theirs is shown.
  const alone = addresses.find((sharers) => sharers.length === 1)?.[0];
  const shown = addresses.slice(0, PEOPLE_NAMED);
  const others = shown.map((sharers) => Math.max(0, sharers.length - NAMES_PER_ADDRESS));
  return {
    ...counted,
    people: {
      gets: shown.map((sharers) => sharers.slice(0, NAMES_PER_ADDRESS).map((contact) => contact.primaryName)),
      ...(others.some((extra) => extra > 0) ? { getsOthers: others } : {}),
      left,
      leftCount,
      inChoice: chosen.length,
      ...(alone ? { first: { name: alone.primaryName, ...(alone.spouseName ? { spouseName: alone.spouseName } : {}) } } : {}),
    },
  };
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
  returns: recipientCount,
  handler: async (ctx, args) => {
    // Any member of the workspace: the same people who can read these contacts in Contacts (contacts.list).
    const { org } = await getAuthenticatedOrg(ctx);
    return await countRecipients(ctx, org._id, args, true);
  },
});

/**
 * How many the saved newsletter would go to: what Send now actually sends,
 * asked after saving, for the question before it is sent.
 */
export const getSendCount = query({
  args: { id: v.id("newsletters") },
  returns: recipientCount,
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const newsletter = await ctx.db.get(args.id);
    if (!newsletter || newsletter.organizationId !== org._id) throw new ConvexError(NEWSLETTER_GONE);
    return await countRecipients(ctx, org._id, newsletter);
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
    if (!newsletter || newsletter.organizationId !== org._id) throw new ConvexError(NEWSLETTER_GONE);
    if (newsletter.status !== "failed" || sentAny(newsletter)) {
      throw new ConvexError("Only a newsletter that sent nothing can be opened again");
    }
    await ctx.db.patch(args.id, {
      status: "draft" as const,
      failedReason: undefined,
      sendStartedAt: undefined,
      stoppedEarly: undefined,
      stopReason: undefined,
      scheduledAt: undefined,
      refused: undefined,
      unconfirmed: undefined,
      stats: undefined,
      fewerLeft: undefined,
      removedTags: undefined,
    });
    return null;
  },
});

// ─── Sending ────────────────────────────────────────────────────────────────
//
// claimPage takes the next few people and, in the same step, writes each one's record as "unconfirmed": from then on
// nobody else takes them, and if the sender dies the record is already true (it may have gone). settle then says what
// became of each. So nobody can be sent it twice, and a send that died can simply go on (startDue).

/** People taken at a time. The sender hands them over a few at once (and must have time for them all: RUN_MS there). */
export const PAGE_PEOPLE = 20;
/** Contacts looked through at a time for them, so each step reads little however few are chosen. */
const PAGE_READ = 200;

/** A sender that has taken nobody for this long is dead: an action lives 10 minutes at most. */
export const SENDER_DEAD_MS = 11 * 60 * 1000;
/** A send nothing has moved for this long is closed, not gone on with by itself: the agent may no longer expect it. */
export const SEND_GIVEN_UP_MS = 2 * 60 * 60 * 1000;

/** End a send: everyone reached (no reason), or why not. Part-way it is "sent" and can carry on; with nothing gone it failed. */
async function endSend(ctx: MutationCtx, newsletter: Doc<"newsletters">, reason?: EndReason) {
  const refused = newsletter.refused ?? 0;
  const gone = (newsletter.stats?.sent ?? 0) + (newsletter.unconfirmed ?? 0);
  // Everyone was gone through and the service refused every one of them.
  const why: EndReason | undefined = reason ?? (gone === 0 && refused > 0 ? "refused" : undefined);
  // Fewer may have been left to send to than were counted when it started (they asked to stop, or their tag was
  // removed): the count stays, so the end says so. More can only be when the count stopped at the most it reads.
  const counted = Math.max(newsletter.recipientCount ?? 0, gone + refused);
  const fewerLeft = !why && gone + refused < counted ? true : undefined;
  const over = { sendAfter: undefined, lastPageAt: undefined, fewerLeft };
  let ended: Partial<Doc<"newsletters">>;
  if (gone > 0) {
    ended = { status: "sent", sentAt: Date.now(), ...(why ? { stoppedEarly: true, stopReason: stopReasonOf(why) } : { recipientCount: counted }) };
  } else if (!why) {
    ended = { status: "failed", failedReason: "no_recipients" };
  } else {
    const stopped = stopReasonOf(why);
    ended = stopped === "not_ready" && why !== "not_sent"
      ? { status: "failed", failedReason: why as Doc<"newsletters">["failedReason"] }
      : { status: "failed", failedReason: "not_sent", ...(stopped === "not_ready" ? {} : { stopReason: stopped }) };
  }
  await ctx.db.patch(newsletter._id, { ...over, ...ended });
  // Nobody may be watching. Not for a stop by hand (those in hand are still being settled), nor when everyone counted
  // was gone through, some certainly got it and nobody is in doubt.
  if (why === "stopped" || (!why && (newsletter.stats?.sent ?? 0) > 0 && !newsletter.unconfirmed && gone + refused >= counted)) return;
  await ctx.db.insert("alerts", {
    organizationId: newsletter.organizationId,
    type: "system",
    message: sendEndedAlert(newsletter.name, { ...newsletter, ...over, ...ended }),
    isRead: false,
    createdAt: Date.now(),
  });
}

const STOPS = ["stopped", "busy", "not_set_up", "refused", "no_answer", "interrupted"] as const;
/** The reason kept on a send that stopped part-way: what every marketing email needs is one reason there. */
const stopReasonOf = (why: EndReason): NonNullable<Doc<"newsletters">["stopReason"]> => STOPS.find((one) => one === why) ?? "not_ready";

/**
 * The next people a newsletter goes to, from the place `after` (a contact's creation time, or a place in the list of
 * names), at most PAGE_PEOPLE. Who may get it is checked here, just before they are sent it: a stop, a bounce or a
 * deletion since Send was pressed counts. Someone who already has a record of this newsletter is left out, unless the
 * service refused their email; so is whoever shares an address with someone before them, as one mailbox gets one copy.
 * `done`: there is nobody after these.
 */
export async function nextPeople(
  ctx: QueryCtx,
  newsletter: Pick<Doc<"newsletters">, "organizationId" | "sendStartedAt"> & Choice & { _id?: Id<"newsletters"> },
  after: number,
) {
  const { organizationId } = newsletter;
  let read: { contact: Doc<"contacts"> | null; place: number }[] = [];
  if (choiceProblem(newsletter)) {
    // No choice saved, or one with nothing in it, is nobody, never everyone.
  } else if (newsletter.recipientFilter === "manual") {
    const ids = (newsletter.recipientContactIds ?? []).slice(after, after + PAGE_READ);
    read = await Promise.all(ids.map(async (id, at) => ({ contact: await ownContact(ctx, organizationId, id), place: after + at + 1 })));
  } else {
    // Creation times have fractions of a millisecond: up to the end of the one it started in.
    const until = (newsletter.sendStartedAt ?? Date.now()) + 1;
    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId).gt("_creationTime", after).lt("_creationTime", until))
      .take(PAGE_READ);
    read = contacts.map((contact) => ({ contact, place: contact._creationTime }));
  }

  const people: { contact: Doc<"contacts">; address: string; refusedBefore?: Id<"communications"> }[] = [];
  const stoppedButOn: Id<"contacts">[] = [];
  let sendAfter = after;
  let lookedAt = 0;
  for (const { contact, place } of read) {
    if (people.length >= PAGE_PEOPLE) break;
    lookedAt++;
    sendAfter = place;
    const address = contact?.primaryEmail?.trim();
    const mailbox = cleanAddress(address);
    if (!contact || contact.deletedAt || !address || !mailbox || !canEmail(contact)) continue;
    if (newsletter.recipientFilter !== "manual" && !inChoice(contact, newsletter)) continue;
    // Named twice in an older newsletter, or the mailbox of someone just taken: once is enough.
    if (people.some((one) => one.contact._id === contact._id || cleanAddress(one.address) === mailbox)) continue;
    // A backstop to the flag: whose main address reads stopped is never sent to, even if its flag says otherwise.
    if (await addressStopped(ctx, organizationId, address)) {
      stoppedButOn.push(contact._id);
      continue;
    }
    const earlier = newsletter._id
      ? await ctx.db
          .query("communications")
          .withIndex("by_newsletterId_and_contactId", (q) => q.eq("newsletterId", newsletter._id).eq("contactId", contact._id))
          .first()
      : null;
    if (earlier && earlier.status !== "failed") continue;
    // Somebody else with this address had its copy, or is the one it is tried for.
    const atMailbox = newsletter._id
      ? await ctx.db
          .query("communications")
          .withIndex("by_newsletterId_and_toEmail", (q) => q.eq("newsletterId", newsletter._id).eq("toEmail", mailbox))
          .take(2)
      : [];
    if (atMailbox.some((row) => row.contactId !== contact._id)) continue;
    people.push({ contact, address, ...(earlier ? { refusedBefore: earlier._id } : {}) });
  }
  return { people, stoppedButOn, sendAfter, done: lookedAt === read.length && read.length < PAGE_READ };
}

/** One person a page took, with what their email needs. */
type Taken = { rowId: Id<"communications">; contactId: Id<"contacts">; address: string; subject: string; fields: Record<string, string> };
export type Page =
  | { is: "over"; stoppedButOn: Id<"contacts">[] }
  | {
      is: "page";
      people: Taken[];
      /** Nobody before them was sent this newsletter. */
      first: boolean;
      from: string;
      replyTo: string;
      body: string;
      org: Pick<Doc<"organizations">, "name" | "subdomain" | "physicalAddress">;
      /** Left out because their address reads stopped while their contact says they get emails. */
      stoppedButOn: Id<"contacts">[];
    };

/** Take the next people to send a newsletter to (nextPeople), or end it when there are none left. */
export const claimPage = internalMutation({
  args: { newsletterId: v.id("newsletters") },
  handler: async (ctx, args): Promise<Page> => {
    const stoppedButOn: Id<"contacts">[] = [];
    const newsletter = await ctx.db.get(args.newsletterId);
    // Stopped, over, or never started: a stray run sends nothing.
    if (!newsletter || newsletter.status !== "sending") return { is: "over", stoppedButOn };
    const org = await ctx.db.get(newsletter.organizationId);
    if (!org) return { is: "over", stoppedButOn };
    // Checked when Send was pressed; checked again, as it may have been scheduled long before.
    const unknown = unknownMergeFields(newsletter.subject, newsletter.body);
    const problem: EndReason | null = marketingProblem(org) ?? (unknown.length > 0 ? "not_sent" : null);
    if (problem) {
      logger.error(`Newsletter ${newsletter._id} was not sent: ${unknown.length > 0 ? `it uses ${unknown.join(", ")}` : problem}`);
      await endSend(ctx, newsletter, problem);
      return { is: "over", stoppedButOn };
    }
    // Whoever pressed Send signs it; one from before that was kept is the owner's.
    const agent = await agentDetails(ctx, org, newsletter.sentBy ?? org.ownerId);
    const replyTo = newsletter.replyTo ?? agent.email;
    if (!replyTo) {
      logger.error(`Newsletter ${newsletter._id} was not sent: there is no address for replies`);
      await endSend(ctx, newsletter, "not_sent");
      return { is: "over", stoppedButOn };
    }

    const recipientTags = await tagsAimedNow(ctx, org._id, newsletter.recipientTags);
    const next = await nextPeople(ctx, { ...newsletter, recipientTags }, newsletter.sendAfter ?? 0);
    stoppedButOn.push(...next.stoppedButOn);
    // Those the service refused before are tried again, so they are no longer counted as refused.
    const refused = Math.max(0, (newsletter.refused ?? 0) - next.people.filter((one) => one.refusedBefore).length);
    if (next.people.length === 0 && next.done) {
      await endSend(ctx, newsletter);
      return { is: "over", stoppedButOn };
    }
    const people: Taken[] = [];
    for (const { contact, address, refusedBefore } of next.people) {
      if (refusedBefore) await ctx.db.delete(refusedBefore);
      const fields = mergeFields(contact, { ...agent, email: replyTo }, org);
      const subject = oneLine(substituteVariables(newsletter.subject, fields, "text"));
      // No body (it is on the newsletter), and it never moves "Last contacted" (lib/lastContacted).
      const rowId = await ctx.db.insert("communications", {
        organizationId: org._id,
        contactId: contact._id,
        channel: "email",
        direction: "outbound",
        subject,
        status: "unconfirmed",
        toEmail: address.toLowerCase(),
        newsletterId: newsletter._id,
        createdAt: Date.now(),
      });
      people.push({ rowId, contactId: contact._id, address, subject, fields });
    }
    const unconfirmed = newsletter.unconfirmed ?? 0;
    await ctx.db.patch(newsletter._id, { sendAfter: next.sendAfter, lastPageAt: Date.now(), refused, unconfirmed: unconfirmed + people.length });
    return {
      is: "page",
      people,
      first: (newsletter.stats?.sent ?? 0) + unconfirmed === 0,
      from: `${headerName(org.name)} <${senderAddress(org)}>`,
      replyTo,
      body: newsletter.body,
      org: { name: org.name, subdomain: org.subdomain, physicalAddress: org.physicalAddress },
      stoppedButOn,
    };
  },
});

/** What became of one email: "unsure" leaves its record as it is, and "not_tried" (it certainly did not go) removes it. */
export const settled = v.object({
  rowId: v.id("communications"),
  is: v.union(v.literal("sent"), v.literal("refused"), v.literal("unsure"), v.literal("not_tried")),
  externalId: v.optional(v.string()),
});

/** Record what became of people a page took, count the ones that went toward the month, and keep the newsletter's tally. */
export const settle = internalMutation({
  args: { newsletterId: v.id("newsletters"), results: v.array(settled) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const newsletter = await ctx.db.get(args.newsletterId);
    if (!newsletter) return null;
    const tally = { sent: 0, refused: 0, not_tried: 0 };
    for (const result of args.results) {
      const row = await ctx.db.get(result.rowId);
      if (result.is === "unsure" || !row || row.newsletterId !== newsletter._id || row.status !== "unconfirmed") continue;
      tally[result.is]++;
      if (result.is === "not_tried") await ctx.db.delete(row._id);
      else if (result.is === "refused") await ctx.db.patch(row._id, { status: "failed" });
      else await ctx.db.patch(row._id, { status: "sent", externalId: result.externalId });
    }
    if (tally.sent > 0) await incrementUsage(ctx.db, newsletter.organizationId, "email", tally.sent);
    const stats = newsletter.stats ?? { sent: 0, opens: 0, clicks: 0, bounces: 0 };
    // People put back may be behind where the sending has got to, or it may have ended since (stopped and carried on
    // while these were in hand): it goes through everyone again, or can carry on. Nobody is sent it twice (claimPage).
    const putBack =
      tally.not_tried === 0
        ? {}
        : newsletter.status === "sending"
          ? { sendAfter: undefined }
          : newsletter.status === "sent" && !newsletter.stopReason
            ? { stoppedEarly: true, stopReason: "interrupted" as const }
            : {};
    await ctx.db.patch(newsletter._id, {
      ...putBack,
      stats: { ...stats, sent: stats.sent + tally.sent },
      refused: (newsletter.refused ?? 0) + tally.refused,
      unconfirmed: Math.max(0, (newsletter.unconfirmed ?? 0) - tally.sent - tally.refused - tally.not_tried),
    });
    return null;
  },
});

/** The sender met something that stops everyone: end the send, unless it ended meanwhile. */
export const giveUp = internalMutation({
  args: {
    newsletterId: v.id("newsletters"),
    reason: v.union(v.literal("busy"), v.literal("not_set_up"), v.literal("refused"), v.literal("no_answer"), v.literal("too_long")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const newsletter = await ctx.db.get(args.newsletterId);
    if (newsletter?.status === "sending") await endSend(ctx, newsletter, args.reason);
    return null;
  },
});

/** Newsletters one run starts or goes on with. */
const RUN_MAX = 50;

/**
 * Every 5 minutes: start the scheduled newsletters whose time has come, and go on with any whose sender died (it goes
 * on from where it got to; whoever was in hand stays "unconfirmed"). One that nothing has moved for two hours is ended.
 */
export const startDue = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const due = await ctx.db
      .query("newsletters")
      .withIndex("by_status_and_scheduledAt", (q) => q.eq("status", "scheduled").gt("scheduledAt", 0).lte("scheduledAt", now))
      .take(RUN_MAX);
    for (const newsletter of due) await startSending(ctx, newsletter._id, { wasScheduled: true });

    const sending = await ctx.db
      .query("newsletters")
      .withIndex("by_status", (q) => q.eq("status", "sending"))
      .take(RUN_MAX);
    for (const newsletter of sending) {
      const still = now - (newsletter.lastPageAt ?? newsletter.sendStartedAt ?? 0);
      if (still < SENDER_DEAD_MS) continue;
      if (still > SEND_GIVEN_UP_MS) {
        logger.error(`Newsletter ${newsletter._id} was ended: nothing moved it for two hours`);
        await endSend(ctx, newsletter, "interrupted");
        continue;
      }
      logger.error(`Newsletter ${newsletter._id}: its sender stopped; going on from where it got to`);
      await ctx.scheduler.runAfter(0, internal.newsletterActions.sendNewsletter, { newsletterId: newsletter._id });
    }
    return null;
  },
});
