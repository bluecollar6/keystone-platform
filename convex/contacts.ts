import { internalMutation, query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { carryEmailStop, recordEmailStop } from "./lib/emailOptOut";
import { dropStaleBounces } from "./lib/emailBounce";
import { CONTACT_PAGE_ROWS, TAG_COUNT_CAP, contactMatches, contactNameFields, contactSearchText, householdMatch } from "./lib/contactPaging";
import { contactMatchKeys } from "./lib/contactMatchKeys";
import { cleanHousehold, householdMemberValidator } from "./lib/household";
import { tagsAsChanged } from "./lib/tagChanges";
import { tagsSaved } from "./lib/campaignStart";
import type { TagEffect } from "./lib/campaignText";

const addressValidator = v.optional(
  v.object({
    street: v.string(),
    city: v.string(),
    state: v.string(),
    zip: v.string(),
  }),
);

const sourceValidator = v.optional(
  v.union(
    v.literal("website"),
    v.literal("openHouse"),
    v.literal("referral"),
    v.literal("socialMedia"),
    v.literal("manual"),
    v.literal("other"),
  ),
);

/**
 * Create a new contact.
 */
export const create = mutation({
  args: {
    primaryName: v.string(),
    spouseName: v.optional(v.string()),
    primaryPhone: v.optional(v.string()),
    spousePhone: v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    spouseEmail: v.optional(v.string()),
    /** Household members after the first (lib/household). */
    moreHousehold: v.optional(v.array(householdMemberValidator)),
    mailingAddress: addressValidator,
    secondaryAddress: addressValidator,
    source: sourceValidator,
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const moreHousehold = cleanHousehold(args.moreHousehold ?? []);

    const contactId = await ctx.db.insert("contacts", {
      organizationId: org._id,
      primaryName: args.primaryName,
      ...contactNameFields(args.primaryName),
      ...contactMatchKeys(args),
      spouseName: args.spouseName,
      primaryPhone: args.primaryPhone,
      spousePhone: args.spousePhone,
      primaryEmail: args.primaryEmail?.trim().toLowerCase(),
      spouseEmail: args.spouseEmail,
      ...(moreHousehold.length > 0 ? { moreHousehold } : {}),
      mailingAddress: args.mailingAddress,
      secondaryAddress: args.secondaryAddress,
      source: args.source,
      tags: await tagsAsChanged(ctx, org._id, args.tags),
      notes: args.notes,
      createdAt: Date.now(),
    });
    // An address that already asked to stop stays stopped on the new contact.
    await carryEmailStop(ctx, contactId, identity);
    await tagsSaved(ctx, org, contactId, []);
    return contactId;
  },
});

/**
 * Update an existing contact. Returns what its tags did in the campaigns that start from a tag
 * (lib/campaignStart), or null when they did nothing.
 */
export const update = mutation({
  args: {
    id: v.id("contacts"),
    primaryName: v.optional(v.string()),
    spouseName: v.optional(v.string()),
    primaryPhone: v.optional(v.string()),
    spousePhone: v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    spouseEmail: v.optional(v.string()),
    /** Given, the household members after the first become these; empty, there are none. */
    moreHousehold: v.optional(v.array(householdMemberValidator)),
    mailingAddress: addressValidator,
    secondaryAddress: addressValidator,
    source: sourceValidator,
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    clearFields: v.optional(
      v.array(
        v.union(
          v.literal("spouseName"),
          v.literal("primaryPhone"),
          v.literal("spousePhone"),
          v.literal("primaryEmail"),
          v.literal("spouseEmail"),
          v.literal("mailingAddress"),
          v.literal("secondaryAddress"),
          v.literal("source"),
          v.literal("notes"),
        ),
      ),
    ),
  },
  handler: async (ctx, args): Promise<TagEffect[] | null> => {
    const { org, identity } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }
    if (contact.deletedAt) {
      throw new Error("Cannot update a deleted contact");
    }

    const { id: _id, clearFields, ...updates } = args;
    if (updates.primaryEmail) updates.primaryEmail = updates.primaryEmail.trim().toLowerCase();
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }
    if (updates.primaryName !== undefined) Object.assign(patch, contactNameFields(updates.primaryName));
    if (updates.moreHousehold !== undefined) {
      const more = cleanHousehold(updates.moreHousehold);
      patch.moreHousehold = more.length > 0 ? more : undefined;
    }
    // The contact's own tags stay exactly as stored; only typed ones are cleaned (lib/tagText tagsToStore).
    if (updates.tags !== undefined) patch.tags = await tagsAsChanged(ctx, org._id, updates.tags, contact.tags);

    for (const field of clearFields ?? []) {
      if (updates[field] !== undefined)
        throw new Error("Cannot set and clear the same field");
      patch[field] = undefined;
    }
    // The match keys follow the contact as it will be once saved (updates name only some fields).
    Object.assign(patch, contactMatchKeys({ ...contact, ...patch } as Doc<"contacts">));
    await ctx.db.patch(args.id, patch);
    // An email address given here that already asked to stop stops this contact too.
    // Newly at an address only when the main email itself changed (not re-saved, or only the household email).
    if (updates.primaryEmail || updates.spouseEmail) {
      await carryEmailStop(ctx, args.id, identity, { newAtAddress: (updates.primaryEmail ?? null) !== (contact.primaryEmail?.trim().toLowerCase() || null) && Boolean(updates.primaryEmail) });
    }
    await dropStaleBounces(ctx, args.id); // A changed or cleared email address loses its bounce mark.
    const effects = updates.tags === undefined ? [] : await tagsSaved(ctx, org, args.id, contact.tags ?? []);
    return effects.length > 0 ? effects : null;
  },
});

/**
 * Soft delete a contact.
 */
export const remove = mutation({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    await ctx.db.patch(args.id, { deletedAt: Date.now() });
  },
});

/**
 * Get a single contact by ID.
 */
export const get = query({
  // Any string: a mistyped or stale link is not found, as a missing person is, and the page says so.
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const id = ctx.db.normalizeId("contacts", args.id);
    const contact = id ? await ctx.db.get(id) : null;
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) {
      return null;
    }
    return contact;
  },
});

const contactSort = v.union(
  v.literal("name"),
  v.literal("createdAt"),
  v.literal("lastContactedAt"),
  v.literal("behavioralScore"),
);

/**
 * A workspace's contacts that are not deleted, in one of the list's orders, ready
 * to be read with `.order(descending ? "desc" : "asc")`. The index itself leaves
 * deleted contacts out, so nothing is filtered after reading. People who tie on
 * the date or score come in A to Z order either way: read lowest first, the index
 * ends with the name key; read highest first, it ends with the name key turned
 * around, which read backwards is A to Z again.
 */
export function contactsInOrder(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  sort: "name" | "createdAt" | "lastContactedAt" | "behavioralScore",
  descending = false,
) {
  const contacts = ctx.db.query("contacts");
  switch (sort) {
    case "createdAt":
      return descending
        ? contacts.withIndex("by_organizationId_and_deletedAt_and_createdAt_and_nameDesc", (q) =>
            q.eq("organizationId", organizationId).eq("deletedAt", undefined),
          )
        : contacts.withIndex("by_organizationId_and_deletedAt_and_createdAt_and_nameKey", (q) =>
            q.eq("organizationId", organizationId).eq("deletedAt", undefined),
          );
    case "lastContactedAt":
      return descending
        ? contacts.withIndex("by_organizationId_and_deletedAt_and_lastContactedAt_and_nameDesc", (q) =>
            q.eq("organizationId", organizationId).eq("deletedAt", undefined),
          )
        : contacts.withIndex("by_organizationId_and_deletedAt_and_lastContactedAt_and_nameKey", (q) =>
            q.eq("organizationId", organizationId).eq("deletedAt", undefined),
          );
    case "behavioralScore":
      return descending
        ? contacts.withIndex("by_organizationId_and_deletedAt_and_behavioralScore_and_nameDesc", (q) =>
            q.eq("organizationId", organizationId).eq("deletedAt", undefined),
          )
        : contacts.withIndex("by_organizationId_and_deletedAt_and_behavioralScore_and_nameKey", (q) =>
            q.eq("organizationId", organizationId).eq("deletedAt", undefined),
          );
    default:
      return contacts.withIndex("by_organizationId_and_deletedAt_and_nameKey", (q) =>
        q.eq("organizationId", organizationId).eq("deletedAt", undefined),
      );
  }
}

/** Only what the list draws for each person. */
const contactRow = v.object({
  _id: v.id("contacts"),
  _creationTime: v.number(),
  primaryName: v.string(),
  spouseName: v.optional(v.string()),
  /** The names of the household members after the first, in order; only when there are some. */
  moreHouseholdNames: v.optional(v.array(v.string())),
  /** While searching: the household member the contact was found through, when not by their own fields. */
  matchedHousehold: v.optional(v.string()),
  primaryEmail: v.optional(v.string()),
  primaryPhone: v.optional(v.string()),
  tags: v.optional(v.array(v.string())),
  unsubscribed: v.optional(v.boolean()),
});

const toRow = (contact: Doc<"contacts">, search?: string) => ({
  _id: contact._id,
  _creationTime: contact._creationTime,
  primaryName: contact.primaryName,
  ...(contact.spouseName !== undefined ? { spouseName: contact.spouseName } : {}),
  ...(contact.moreHousehold?.length ? { moreHouseholdNames: contact.moreHousehold.map((member) => member.name) } : {}),
  ...(search && householdMatch(contact, search) !== undefined ? { matchedHousehold: householdMatch(contact, search) } : {}),
  ...(contact.primaryEmail !== undefined ? { primaryEmail: contact.primaryEmail } : {}),
  ...(contact.primaryPhone !== undefined ? { primaryPhone: contact.primaryPhone } : {}),
  ...(contact.tags !== undefined ? { tags: contact.tags } : {}),
  ...(contact.unsubscribed !== undefined ? { unsubscribed: contact.unsubscribed } : {}),
});

/**
 * One page of the contact list, in the chosen order, for the whole workspace.
 * Each page reads at most 500 contacts in index order and returns the ones that
 * match the search and filters, so the browser joins pages that are already in
 * order and never sorts or filters a partial list. A page may come back with
 * fewer rows than asked (even none) while more remain: keep loading until isDone.
 */
export const listPage = query({
  args: {
    paginationOpts: paginationOptsValidator,
    sort: contactSort,
    descending: v.boolean(),
    search: v.optional(v.string()),
    source: sourceValidator,
    tag: v.optional(v.string()),
    unsubscribedOnly: v.optional(v.boolean()),
  },
  returns: paginationResultValidator(contactRow),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    if (args.paginationOpts.numItems > CONTACT_PAGE_ROWS) throw new Error("Ask for fewer contacts at a time");
    // An over-long search is cut, never refused: a refusal here would take down the whole page.
    const search = args.search === undefined ? undefined : contactSearchText(args.search);
    const result = await contactsInOrder(ctx, org._id, args.sort, args.descending)
      .order(args.descending ? "desc" : "asc")
      .paginate(args.paginationOpts);
    const filter = { search, source: args.source, tag: args.tag, unsubscribedOnly: args.unsubscribedOnly };
    return { ...result, page: result.page.filter((contact) => contactMatches(contact, filter)).map((contact) => toRow(contact, search)) };
  },
});

/**
 * Up to 500 contacts by name for the current org (excluding soft-deleted), for
 * the pickers and setup steps. Reads in name order and stops as soon as it has
 * enough matches, or after 4,000 contacts, so it never reads the whole workspace.
 */
export const list = query({
  args: {
    search: v.optional(v.string()),
    tag: v.optional(v.string()),
    source: sourceValidator,
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const wanted = Math.max(0, Math.min(args.limit ?? CONTACT_PAGE_ROWS, CONTACT_PAGE_ROWS));
    const filter = { search: args.search, tag: args.tag, source: args.source };
    const found: Doc<"contacts">[] = [];
    let read = 0;
    if (wanted === 0) return found;
    for await (const contact of contactsInOrder(ctx, org._id, "name")) {
      if (contactMatches(contact, filter)) found.push(contact);
      read++;
      if (found.length >= wanted || read >= TAG_COUNT_CAP) break;
    }
    return found;
  },
});

/**
 * The first 500 contacts by name for a picker (the property page's Seller and the
 * Tasks "Link Contact"), with `more` true when there are others past them, which
 * the picker then offers to search for.
 */
export const pickList = query({
  args: {},
  returns: v.object({
    contacts: v.array(v.object({ _id: v.id("contacts"), primaryName: v.string() })),
    more: v.boolean(),
  }),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const first = await contactsInOrder(ctx, org._id, "name").take(CONTACT_PAGE_ROWS + 1);
    return {
      contacts: first.slice(0, CONTACT_PAGE_ROWS).map((contact) => ({ _id: contact._id, primaryName: contact.primaryName })),
      more: first.length > CONTACT_PAGE_ROWS,
    };
  },
});

/**
 * Today's first-run steps: whether the workspace has any contact, and whether any
 * of them has a tag. Looks for a tag among the first 4,000 by name at most.
 */
export const setupProgress = query({
  args: {},
  returns: v.object({ hasContacts: v.boolean(), hasTagged: v.boolean() }),
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const first = await contactsInOrder(ctx, org._id, "name").first();
    if (!first) return { hasContacts: false, hasTagged: false };
    let read = 0;
    for await (const contact of contactsInOrder(ctx, org._id, "name")) {
      if (contact.tags?.length) return { hasContacts: true, hasTagged: true };
      if (++read >= TAG_COUNT_CAP) break;
    }
    return { hasContacts: true, hasTagged: false };
  },
});

/**
 * The old unsubscribe switch, kept for older callers but now stop-only: it
 * records a stop like emailOptOut.stop. It never switches emails back on;
 * that needs a written reason, through emailOptOut.restart ("They asked to get
 * emails again" on the contact's page). Nothing in the app calls it.
 */
export const toggleUnsubscribe = mutation({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) {
      throw new Error("Contact not found");
    }
    if (contact.unsubscribed) {
      throw new Error("Use “They asked to get emails again” on the contact's page, with a reason.");
    }
    const member = await getOrgUser(ctx, org._id, identity.subject);
    await recordEmailStop(ctx, { contact, clerkUserId: identity.subject, byName: member?.name ?? identity.name ?? null });
    return { unsubscribed: true };
  },
});

/**
 * Update tags on a contact (replaces all tags). Returns what they did in campaigns, as update does.
 */
export const updateTags = mutation({
  args: {
    id: v.id("contacts"),
    tags: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<TagEffect[] | null> => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }
    await ctx.db.patch(args.id, { tags: await tagsAsChanged(ctx, org._id, args.tags, contact.tags) });
    const effects = await tagsSaved(ctx, org, args.id, contact.tags ?? []);
    return effects.length > 0 ? effects : null;
  },
});

/**
 * Get insights after a contact import.
 * Returns: birthdays this week, contacts not reached in 90+ days, top scored contact.
 * Looks through at most 4,000 contacts; `complete` is false when there were more,
 * and the numbers then cover only those 4,000.
 */
export const getImportInsights = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const read = await contactsInOrder(ctx, org._id, "name").take(TAG_COUNT_CAP + 1);
    const complete = read.length <= TAG_COUNT_CAP;
    const activeContacts = read.slice(0, TAG_COUNT_CAP);
    const now = Date.now();
    const ninetyDaysAgo = now - 90 * 24 * 60 * 60 * 1000;

    // Contacts not contacted in 90+ days
    const notContactedIn90Days = activeContacts.filter(
      (c) => !c.lastContactedAt || c.lastContactedAt < ninetyDaysAgo,
    ).length;

    // Top behavioral score
    const topScored = activeContacts
      .filter((c) => c.behavioralScore !== undefined && c.behavioralScore > 0)
      .sort((a, b) => (b.behavioralScore ?? 0) - (a.behavioralScore ?? 0))[0];

    return {
      birthdaysThisWeek: 0, // TODO: Add birthday field to contacts schema
      notContactedIn90Days,
      topScoredContact: topScored
        ? { name: topScored.primaryName, score: topScored.behavioralScore ?? 0 }
        : null,
      complete,
    };
  },
});

/** Operator backfill. Pass the returned cursor until isDone is true. */
export const normalizeLegacyEmails = internalMutation({
  args: { cursor: v.union(v.null(), v.string()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("contacts").paginate({ cursor, numItems: 100 });
    let updated = 0;
    for (const contact of page.page) {
      const email = contact.primaryEmail?.trim().toLowerCase();
      if (email !== contact.primaryEmail) {
        await ctx.db.patch(contact._id, { primaryEmail: email || undefined });
        // Its main email changed: a stop kept for that address now reaches it (recorded under the system).
        // Only a stop already on the address: the same mailbox re-spelled is not a contact newly at it.
        if (email) await carryEmailStop(ctx, contact._id, null, { newAtAddress: false });
        updated++;
      }
    }
    return { cursor: page.continueCursor, isDone: page.isDone, updated };
  },
});

/**
 * One-time backfill of nameKey and nameDesc, which order the contact
 * list by name and keep ties in name order, and of the match keys (phoneKey,
 * spousePhoneKey, mailingKey) a newcomer is matched by. Run once after deploy with
 * `{ cursor: null }`; it goes on by itself, 200 contacts at a time, until every
 * contact has them all. Safe to run again: it changes only what is missing or out of
 * date. Until it finishes, older contacts sort at the top of the name order;
 * none are hidden.
 */
export const backfillNameKeys = internalMutation({
  args: { cursor: v.union(v.null(), v.string()) },
  returns: v.object({ updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("contacts").paginate({ cursor, numItems: 200 });
    let updated = 0;
    for (const contact of page.page) {
      const fields = { ...contactNameFields(contact.primaryName), ...contactMatchKeys(contact) };
      if (
        contact.nameKey !== fields.nameKey ||
        contact.nameDesc !== fields.nameDesc ||
        contact.phoneKey !== fields.phoneKey ||
        contact.spousePhoneKey !== fields.spousePhoneKey ||
        contact.mailingKey !== fields.mailingKey
      ) {
        await ctx.db.patch(contact._id, fields);
        updated++;
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.contacts.backfillNameKeys, { cursor: page.continueCursor });
    }
    return { updated, isDone: page.isDone };
  },
});
