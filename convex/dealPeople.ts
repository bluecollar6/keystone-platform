import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { findDeal, ownedDeal } from "./lib/dealRecords";
import {
  cleanPersonCompany,
  cleanPersonEmail,
  cleanPersonName,
  cleanPersonPhone,
  cleanPersonRoleWords,
  DEAL_MESSAGES,
  PEOPLE_MAX,
  personRoleText,
  type PersonRole,
} from "./lib/deals";
import { addToTimeline } from "./transactions";

/**
 * The other people on a deal: co-buyer, lender, title company, the other side's agent… Kept by deal in its own
 * workspace, changed only by someone who can edit, and told in the deal's timeline by name and role, never by phone
 * number or email address. Nothing is ever sent to them from here.
 */

const role = v.union(
  v.literal("co_buyer"),
  v.literal("co_seller"),
  v.literal("lender"),
  v.literal("title"),
  v.literal("other_agent"),
  v.literal("attorney"),
  v.literal("inspector"),
  v.literal("other"),
);

const shownPerson = v.object({
  _id: v.id("transactionPeople"),
  role,
  roleWords: v.optional(v.string()),
  name: v.string(),
  company: v.optional(v.string()),
  phone: v.optional(v.string()),
  email: v.optional(v.string()),
  // Only while that contact is still in the workspace's contacts.
  contactId: v.optional(v.id("contacts")),
});

/** The deal's people, in the order they were added. Read by index, at most PEOPLE_MAX. */
async function peopleOf(ctx: QueryCtx | MutationCtx, deal: Doc<"transactions">) {
  const rows = await ctx.db
    .query("transactionPeople")
    .withIndex("by_transactionId", (q) => q.eq("transactionId", deal._id))
    .take(PEOPLE_MAX);
  return rows.filter((row) => row.organizationId === deal.organizationId).sort((a, b) => a.order - b.order);
}

/** The workspace's own person, on a deal that is still there; with that deal. */
async function ownedPerson(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"transactionPeople">) {
  const person = await ctx.db.get(id);
  const deal = person && person.organizationId === organizationId ? await findDeal(ctx, organizationId, person.transactionId) : null;
  if (!person || !deal) throw new ConvexError(DEAL_MESSAGES.personNotFound);
  return { person, deal };
}

/** "Other" needs their own words; any other role keeps none. */
function roleWordsFor(to: PersonRole, words: string | undefined): string | undefined {
  return to === "other" ? cleanPersonRoleWords(words ?? "") : undefined;
}

/** How a person is named in the timeline: "Jo Smith (Lender)", or "Jo Smith, Gulf Shore Lending (Lender)". */
const told = (person: { name: string; company?: string; role: PersonRole; roleWords?: string }) =>
  `${person.name}${person.company ? `, ${person.company}` : ""} (${personRoleText(person)})`;

export const list = query({
  args: { transactionId: v.id("transactions") },
  returns: v.array(shownPerson),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const deal = await findDeal(ctx, org._id, args.transactionId);
    if (!deal) return [];
    return await Promise.all(
      (await peopleOf(ctx, deal)).map(async (row) => {
        // A contact deleted or merged away since: the person stays, with no link to follow.
        const contact = row.contactId === undefined ? null : await ctx.db.get(row.contactId);
        const linked = contact !== null && contact.organizationId === org._id && contact.deletedAt === undefined;
        return {
          _id: row._id,
          role: row.role,
          ...(row.roleWords === undefined ? {} : { roleWords: row.roleWords }),
          name: row.name,
          ...(row.company === undefined ? {} : { company: row.company }),
          ...(row.phone === undefined ? {} : { phone: row.phone }),
          ...(row.email === undefined ? {} : { email: row.email }),
          ...(linked && row.contactId !== undefined ? { contactId: row.contactId } : {}),
        };
      }),
    );
  },
});

/**
 * Add a person to a deal. Picked from the contacts (`contactId`, the workspace's own and not deleted), the contact's
 * name, phone and email fill whatever was left empty, once; a contact's phone or email that would not be taken here is
 * left out rather than refused.
 */
export const add = mutation({
  args: {
    transactionId: v.id("transactions"),
    role,
    roleWords: v.optional(v.string()),
    name: v.optional(v.string()),
    company: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    contactId: v.optional(v.id("contacts")),
  },
  returns: v.id("transactionPeople"),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const deal = await ownedDeal(ctx, org._id, args.transactionId);
    let from: Doc<"contacts"> | null = null;
    if (args.contactId !== undefined) {
      from = await ctx.db.get(args.contactId);
      if (!from || from.organizationId !== org._id) throw new ConvexError("Contact not found");
      if (from.deletedAt !== undefined) throw new ConvexError(DEAL_MESSAGES.contactGone);
    }
    const quiet = (clean: (text: string) => string | undefined, text: string | undefined) => {
      try {
        return text === undefined ? undefined : clean(text);
      } catch {
        return undefined;
      }
    };
    const typed = (text: string | undefined) => (text !== undefined && text.trim() ? text : undefined);
    // A contact's name kept on two lines comes on one; one typed so is refused.
    const name = cleanPersonName(typed(args.name) ?? from?.primaryName.replace(/\s+/g, " ") ?? "");
    const phone = typed(args.phone) !== undefined ? cleanPersonPhone(args.phone ?? "") : quiet(cleanPersonPhone, from?.primaryPhone);
    const email = typed(args.email) !== undefined ? cleanPersonEmail(args.email ?? "") : quiet(cleanPersonEmail, from?.primaryEmail);
    const roleWords = roleWordsFor(args.role, args.roleWords);
    const company = args.company === undefined ? undefined : cleanPersonCompany(args.company);

    const people = await peopleOf(ctx, deal);
    if (people.length >= PEOPLE_MAX) throw new ConvexError(DEAL_MESSAGES.peopleFull);
    const id = await ctx.db.insert("transactionPeople", {
      organizationId: org._id,
      transactionId: deal._id,
      role: args.role,
      roleWords,
      name,
      company,
      phone,
      email,
      contactId: from?._id,
      order: people.reduce((most, one) => Math.max(most, one.order + 1), 0),
      createdAt: Date.now(),
    });
    await addToTimeline(ctx, deal, "person_added", `Added ${told({ name, company, role: args.role, roleWords })}`);
    return id;
  },
});

/**
 * Change a person. `expected` is what the person saw: one changed by someone else since is refused, and nothing is
 * changed. An empty company, phone or email clears it. `expected.company` is left out by a screen from before the company
 * was kept, and is then not compared.
 */
export const change = mutation({
  args: {
    personId: v.id("transactionPeople"),
    expected: v.object({
      role,
      roleWords: v.union(v.string(), v.null()),
      name: v.string(),
      company: v.optional(v.union(v.string(), v.null())),
      phone: v.union(v.string(), v.null()),
      email: v.union(v.string(), v.null()),
    }),
    role: v.optional(role),
    roleWords: v.optional(v.string()),
    name: v.optional(v.string()),
    company: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { person, deal } = await ownedPerson(ctx, org._id, args.personId);
    const was = args.expected;
    if (
      was.role !== person.role ||
      was.roleWords !== (person.roleWords ?? null) ||
      was.name !== person.name ||
      (was.company !== undefined && was.company !== (person.company ?? null)) ||
      was.phone !== (person.phone ?? null) ||
      was.email !== (person.email ?? null)
    ) {
      throw new ConvexError(DEAL_MESSAGES.personCrossed);
    }
    const to = args.role ?? person.role;
    const next = {
      role: to,
      roleWords: args.role === undefined && args.roleWords === undefined ? person.roleWords : roleWordsFor(to, args.roleWords ?? person.roleWords),
      name: args.name === undefined ? person.name : cleanPersonName(args.name),
      company: args.company === undefined ? person.company : cleanPersonCompany(args.company),
      phone: args.phone === undefined ? person.phone : cleanPersonPhone(args.phone),
      email: args.email === undefined ? person.email : cleanPersonEmail(args.email),
    };
    const changed = [
      ...(next.role !== person.role || next.roleWords !== person.roleWords ? ["what they are"] : []),
      ...(next.name !== person.name ? ["name"] : []),
      ...(next.company !== person.company ? ["company"] : []),
      ...(next.phone !== person.phone ? ["phone"] : []),
      ...(next.email !== person.email ? ["email"] : []),
    ];
    if (changed.length === 0) return null;
    await ctx.db.patch(person._id, next);
    // Named as they were, but with the company they have now: the one a changed company line is about.
    await addToTimeline(ctx, deal, "person_changed", `Changed ${told({ ...person, company: next.company })}: ${changed.join(", ")}`);
    return null;
  },
});

export const remove = mutation({
  args: { personId: v.id("transactionPeople") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { person, deal } = await ownedPerson(ctx, org._id, args.personId);
    await ctx.db.delete(person._id);
    await addToTimeline(ctx, deal, "person_removed", `Removed ${told(person)}`);
    return null;
  },
});

/** The most deals a contact's page lists them on as someone other than the client, and the most lines read for them. */
const ALSO_ON_SHOWN = 25;
const ALSO_ON_READ = 200;

/**
 * The deals a contact was picked onto as someone other than the client (lender, co-buyer…), the newest pick first,
 * each once with what they are there. Not deals they are the client on (those are transactions.forContact), not one
 * being deleted, and nothing of another workspace or for a contact deleted. `more`: there may be others not listed.
 */
export const forContact = query({
  args: { contactId: v.id("contacts") },
  returns: v.object({
    rows: v.array(
      v.object({
        dealId: v.id("transactions"),
        propertyAddress: v.string(),
        status: v.union(v.literal("active"), v.literal("pending"), v.literal("closed"), v.literal("canceled")),
        roles: v.array(v.string()),
      }),
    ),
    more: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt !== undefined) return { rows: [], more: false };
    const found = new Map<Id<"transactions">, { deal: Doc<"transactions">; people: Doc<"transactionPeople">[] }>();
    const skipped = new Set<Id<"transactions">>();
    let read = 0;
    let more = false;
    for await (const person of ctx.db
      .query("transactionPeople")
      .withIndex("by_organizationId_and_contactId", (q) => q.eq("organizationId", org._id).eq("contactId", contact._id))
      .order("desc")) {
      if (++read > ALSO_ON_READ) {
        more = true;
        break;
      }
      const known = found.get(person.transactionId);
      if (known) {
        known.people.push(person);
        continue;
      }
      if (skipped.has(person.transactionId)) continue;
      const deal = await findDeal(ctx, org._id, person.transactionId);
      if (!deal || deal.contactId === contact._id) {
        skipped.add(person.transactionId);
        continue;
      }
      if (found.size === ALSO_ON_SHOWN) {
        more = true;
        break;
      }
      found.set(deal._id, { deal, people: [person] });
    }
    const rows = [...found.values()].map(({ deal, people }) => ({
      dealId: deal._id,
      propertyAddress: deal.propertyAddress,
      status: deal.status,
      // In the order they were added; each once.
      roles: [...new Set(people.sort((a, b) => a._creationTime - b._creationTime).map((person) => personRoleText(person)))],
    }));
    return { rows, more };
  },
});
