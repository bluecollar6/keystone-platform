import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { UserIdentity } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { contactNameFields, contactNameKey } from "./lib/contactPaging";
import { contactMatchKeys, contactPhoneKey } from "./lib/contactMatchKeys";
import { tagsAsChanged } from "./lib/tagChanges";
import { OPEN_HOUSE_TAG } from "./lib/tagText";
import { carryEmailStop } from "./lib/emailOptOut";
import { aPhoneStopped } from "./lib/smsConsent";
import { timelineNote } from "./lib/openHouseSignIn";
import {
  OPEN_HOUSE_HELD_STEP,
  OPEN_HOUSE_VISITS_MAX,
  VISITOR_TEXTING,
  agentToday,
  cleanVisitor,
  displayPhone,
  firstWordMatches,
  paperVisitStamp,
  sameName,
  utcDay,
  visitDateLabel,
  visitorProblems,
  type VisitorTexting,
} from "./lib/openHouseVisits";

/**
 * Who came to the open houses at a property: typed in by the agent from the paper sign-in sheet (here), or signed in
 * by the visitor online (openHouseSignIn.ts, which uses the same helpers). Anyone in the workspace may read the list;
 * only members who may edit can add or remove. Adding a visitor from paper never sends anything, never enrols them in
 * a campaign, never records consent and never raises an alert. A visitor who is already a contact keeps every detail
 * as it is, either way: only the visit is added.
 */

export async function propertyIn(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">) {
  const property = await ctx.db.get(propertyId);
  if (!property || property.organizationId !== organizationId) throw new Error("Property not found");
  return property;
}

/** The property's visits, newest open house first; one more than the limit, so a full list is noticed. */
export async function visitsOf(ctx: QueryCtx | MutationCtx, propertyId: Id<"properties">) {
  return await ctx.db
    .query("openHouseVisits")
    .withIndex("by_propertyId_and_visitedOn", (q) => q.eq("propertyId", propertyId))
    .order("desc")
    .take(OPEN_HOUSE_VISITS_MAX + 1);
}

/** The most contacts read for one email or one phone number (a household, an office line): the index range only. */
const HOLDERS_READ = 25;

type Holder = { contact: Doc<"contacts">; holds: "email" | "phone" };

/** The most same-name contacts offered for a name-only line; one more is read, to know there are more. */
export const NAME_CHOICES = 3;

/**
 * The living contacts in the workspace going by this name, for a name-only line: by the name index only (capitals,
 * accents and spacing do not matter; "Nguyen, T." is read as "T. Nguyen" too), and bounded. Never a match on its
 * own: the agent is asked.
 */
async function sameNameContacts(ctx: MutationCtx, organizationId: Id<"organizations">, name: string) {
  const spaced = name.trim().replace(/\s+/g, " ");
  const comma = /^([^,]+),\s*(.+)$/.exec(spaced);
  const keys = [...new Set([spaced, ...(comma ? [`${comma[2]} ${comma[1]}`] : [])].map(contactNameKey))];
  const found: Doc<"contacts">[] = [];
  for (const nameKey of keys) {
    const rows = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_nameKey", (q) =>
        q.eq("organizationId", organizationId).eq("deletedAt", undefined).eq("nameKey", nameKey),
      )
      .take(NAME_CHOICES + 1);
    for (const row of rows) if (!found.some((each) => each._id === row._id)) found.push(row);
  }
  return found.filter((contact) => sameName(contact.primaryName, name));
}

/** How a same-name contact is told apart: their email, else their phone. */
const detailOf = (contact: Doc<"contacts">) =>
  contact.primaryEmail ?? (contact.primaryPhone ? displayPhone(contact.primaryPhone) : null);

/**
 * The living contacts in the workspace holding this main email (newest first), then those holding this main phone
 * that do not already hold the email: by index only, and bounded.
 */
export async function holdersOf(ctx: MutationCtx, organizationId: Id<"organizations">, email?: string, phone?: string) {
  const holders: Holder[] = [];
  /** Whether a read stopped at its limit: there may be more holders than were read. */
  let more = false;
  if (email) {
    const withEmail = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_email", (q) => q.eq("organizationId", organizationId).eq("primaryEmail", email))
      .order("desc")
      .take(HOLDERS_READ);
    if (withEmail.length === HOLDERS_READ) more = true;
    for (const contact of withEmail) if (!contact.deletedAt) holders.push({ contact, holds: "email" });
  }
  const phoneKey = contactPhoneKey(phone);
  if (phoneKey) {
    const withPhone = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_phoneKey", (q) =>
        q.eq("organizationId", organizationId).eq("deletedAt", undefined).eq("phoneKey", phoneKey),
      )
      .order("desc")
      .take(HOLDERS_READ);
    if (withPhone.length === HOLDERS_READ) more = true;
    for (const contact of withPhone) {
      // The stored key may be cut short: the whole number is compared.
      if (contactPhoneKey(contact.primaryPhone) !== phoneKey) continue;
      if (holders.some((holder) => holder.contact._id === contact._id)) continue;
      holders.push({ contact, holds: "phone" });
    }
  }
  return { holders, more };
}

/** The holders by likelihood: those whose first or last word is the name's first word, then the rest as read. */
export function likelierFirst(holders: Holder[], name: string): Holder[] {
  const likelier = holders.filter((holder) => firstWordMatches(name, holder.contact.primaryName));
  return [...likelier, ...holders.filter((holder) => !likelier.includes(holder))];
}

/** The holder going by this very name, accents included ("Jose" holding José's email is asked about). */
export const holderNamed = (holders: Holder[], name: string) =>
  holders.find((holder) => sameName(holder.contact.primaryName, name, { marks: true }))?.contact ?? null;

/** A new contact for a visitor nobody in the contacts is. `identity`: the agent adding them; null online. */
export async function addVisitorContact(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  visitor: { name: string; email?: string; phone?: string; notes?: string },
  identity: UserIdentity | null,
): Promise<Id<"contacts">> {
  const contactId = await ctx.db.insert("contacts", {
    organizationId,
    primaryName: visitor.name,
    ...contactNameFields(visitor.name),
    ...contactMatchKeys({ primaryName: visitor.name, primaryPhone: visitor.phone }),
    primaryEmail: visitor.email,
    primaryPhone: visitor.phone,
    source: "openHouse",
    tags: await tagsAsChanged(ctx, organizationId, [OPEN_HOUSE_TAG], [], false),
    ...(visitor.notes ? { notes: visitor.notes } : {}),
    createdAt: Date.now(),
  });
  // An address that already asked to stop marketing emails stays stopped (also at an address shared with another
  // contact who stopped it: a new contact is new at the address).
  await carryEmailStop(ctx, contactId, identity);
  return contactId;
}

/**
 * On a Live property (the only stage whose checklist has the step), the first visitor put on the list once the open
 * house has happened ticks "First open house held". `visits`: the list before this visitor. While such a visitor is on
 * the list, later ones never tick it again, so an untick is not overruled; with every one of them removed, the next
 * one ticks it. One put on the list before the day came ticked nothing, so the day's own first visitor still does.
 * The day has come once it has everywhere (seven in the morning in Florida in winter, eight in summer): one clock
 * for this visitor and the earlier ones, so one who ticked it always counts as having done so.
 * Never unticked here. True when this visitor ticked it.
 */
export async function tickFirstHeld(
  ctx: MutationCtx,
  property: Doc<"properties">,
  visits: Doc<"openHouseVisits">[],
  visitedOn: string,
  now: number,
): Promise<boolean> {
  const held = (day: string, at: number) => day !== "" && day <= agentToday(undefined, at);
  if (property.stage !== "live" || !held(visitedOn, now)) return false;
  if (visits.some((visit) => held(visit.visitedOn, visit.createdAt))) return false;
  const ticked = new Set(property.completedSteps ?? []);
  if (ticked.has(OPEN_HOUSE_HELD_STEP)) return false;
  await ctx.db.patch(property._id, { completedSteps: [...ticked, OPEN_HOUSE_HELD_STEP] });
  return true;
}

/**
 * Whether this contact agreed to texts, in the same order of reasons as smsBlockReason (convex/lib/smsConsent.ts).
 * Never "agreed" when a phone of theirs asked to stop, wherever in the workspace it did. Whether the workspace can
 * text at all is said once for the whole list (textingSetUp).
 */
async function texting(ctx: QueryCtx, contact: Doc<"contacts">): Promise<VisitorTexting> {
  if (contact.smsConsent === "revoked" || (await aPhoneStopped(ctx, contact))) return "askedNot";
  if (contact.unsubscribed) return "marketingStopped";
  if (contact.smsConsent !== "granted") return "notAgreed";
  return "agreed";
}

const visitor = v.object({
  _id: v.id("openHouseVisits"),
  visitedOn: v.string(),
  /** Null once the contact has been removed. */
  contactId: v.union(v.id("contacts"), v.null()),
  name: v.string(),
  /** The name written on the sheet, when the contact goes by another one; null otherwise. */
  sheetName: v.union(v.string(), v.null()),
  email: v.union(v.string(), v.null()),
  phone: v.union(v.string(), v.null()),
  /** The sheet's email or phone, while it still differs from the contact's; null once the contact holds it. */
  sheetEmail: v.union(v.string(), v.null()),
  sheetPhone: v.union(v.string(), v.null()),
  texting: v.union(...VISITOR_TEXTING.map((state) => v.literal(state))),
  /** Set when they signed in online: what they answered, and the boxes they ticked that did not count. */
  online: v.union(
    v.null(),
    v.object({
      timeline: v.union(v.string(), v.null()),
      preApproved: v.boolean(),
      emailTicked: v.boolean(),
      smsTicked: v.boolean(),
      /** The contact shown holds the email or phone typed, but the name typed is another: the agent says who it was. */
      askWho: v.boolean(),
    }),
  ),
});

/** The sheet's email, when the contact does not hold it. */
export function differentEmail(email: string | undefined, contact: Doc<"contacts">): string | null {
  return email && email !== contact.primaryEmail?.trim().toLowerCase() ? email : null;
}

/** The sheet's phone, when the contact does not hold that number (compared on the whole number). */
export function differentPhone(phone: string | undefined, contact: Doc<"contacts">): string | null {
  return phone && contactPhoneKey(phone) !== contactPhoneKey(contact.primaryPhone) ? phone : null;
}

export const list = query({
  args: { propertyId: v.id("properties") },
  returns: v.object({
    visitors: v.array(visitor),
    full: v.boolean(),
    /** Whether the workspace can send texts at all (texting set up and approved by the carriers). */
    textingSetUp: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const visits = (await visitsOf(ctx, args.propertyId)).filter((visit) => visit.organizationId === org._id);
    const visitors = await Promise.all(
      visits.slice(0, OPEN_HOUSE_VISITS_MAX).map(async (visit) => {
        const contact = await ctx.db.get(visit.contactId);
        if (!contact || contact.deletedAt || contact.organizationId !== org._id) {
          // Removed means removed: not even the name on the sheet is shown.
          return {
            _id: visit._id,
            visitedOn: visit.visitedOn,
            contactId: null,
            name: "Removed contact",
            sheetName: null,
            email: null,
            phone: null,
            sheetEmail: null,
            sheetPhone: null,
            texting: "removed" as const,
            online: null,
          };
        }
        const askWho = visit.askWho === true;
        return {
          _id: visit._id,
          visitedOn: visit.visitedOn,
          contactId: contact._id,
          name: contact.primaryName,
          sheetName: !askWho && sameName(visit.sheetName, contact.primaryName) ? null : visit.sheetName,
          email: contact.primaryEmail ?? null,
          phone: contact.primaryPhone ?? null,
          sheetEmail: differentEmail(visit.sheetEmail, contact),
          sheetPhone: differentPhone(visit.sheetPhone, contact),
          // The contact's agreement is not this visitor's until the agent says they are the same person.
          texting: askWho ? ("notAgreed" as const) : await texting(ctx, contact),
          online:
            visit.source === "online"
              ? {
                  timeline: visit.timeline ?? null,
                  preApproved: visit.preApproved === true,
                  emailTicked: visit.emailTicked === true,
                  smsTicked: visit.smsTicked === true,
                  askWho,
                }
              : null,
        };
      }),
    );
    return { visitors, full: visits.length >= OPEN_HOUSE_VISITS_MAX, textingSetUp: org.twilio10dlcStatus === "approved" };
  },
});

/** The most of a contact's open house visits shown on their page; one more is read, to know there are more. */
export const CONTACT_VISITS_SHOWN = 20;

/**
 * The open houses this contact came to, newest first, for the contact's main page (A14): the house and the day.
 * Read by the contact's own index, at most CONTACT_VISITS_SHOWN + 1. Nothing for a removed contact. A visit taken
 * off a house's list, or on a house that was deleted (its visits go with it), is not here; an archived house's are.
 */
export const forContact = query({
  args: { contactId: v.id("contacts") },
  returns: v.object({
    visits: v.array(
      v.object({
        _id: v.id("openHouseVisits"),
        propertyId: v.id("properties"),
        address: v.string(),
        archived: v.boolean(),
        visitedOn: v.string(),
        /** "Saturday, December 12, 2026" */
        day: v.string(),
      }),
    ),
    more: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) return { visits: [], more: false };
    const read = await ctx.db
      .query("openHouseVisits")
      .withIndex("by_contactId_and_visitedOn", (q) => q.eq("contactId", contact._id))
      .order("desc")
      .take(CONTACT_VISITS_SHOWN + 1);
    const visits = [];
    for (const visit of read.slice(0, CONTACT_VISITS_SHOWN)) {
      // Signed in under another name: not theirs until the agent says so.
      if (visit.organizationId !== org._id || visit.askWho) continue;
      const property = await ctx.db.get(visit.propertyId);
      if (!property || property.organizationId !== org._id) continue;
      visits.push({
        _id: visit._id,
        propertyId: property._id,
        address: property.address,
        archived: property.archivedAt !== undefined,
        visitedOn: visit.visitedOn,
        day: visitDateLabel(visit.visitedOn),
      });
    }
    return { visits, more: read.length > CONTACT_VISITS_SHOWN };
  },
});

/** Whether anyone is on the property's list: for the stage card's link, which shows anywhere once there are visits. */
export const hasVisits = query({
  args: { propertyId: v.id("properties") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    const first = await ctx.db
      .query("openHouseVisits")
      .withIndex("by_propertyId_and_visitedOn", (q) => q.eq("propertyId", args.propertyId))
      .first();
    return first !== null;
  },
});

export const addFromPaper = mutation({
  args: {
    propertyId: v.id("properties"),
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    visitedOn: v.string(),
    /**
     * The agent's answer when the name on the sheet is not the name of the contact holding the email or phone:
     * a new contact, or the same person as that contact. Without it, such a visitor is not added: the question
     * comes back instead.
     */
    choice: v.optional(
      v.union(v.object({ kind: v.literal("new") }), v.object({ kind: v.literal("same"), contactId: v.id("contacts") })),
    ),
    /**
     * The agent said the sheet has no email or phone they can read: the visitor is added with the name only.
     * Without it, one of the two is asked for.
     */
    nameOnly: v.optional(v.boolean()),
    /** The agent's today, still sent by the screen. Not used: whether the day has come is told by one clock (tickFirstHeld). */
    today: v.optional(v.string()),
  },
  returns: v.union(
    v.object({
      contactId: v.id("contacts"),
      name: v.string(),
      /** Adding them ticked "First open house held" on the property's checklist. */
      heldTicked: v.optional(v.boolean()),
      /** "new": a contact was made; "matched": an existing contact got the visit; "already": they were on the list. */
      outcome: v.union(v.literal("new"), v.literal("matched"), v.literal("already")),
      /** What the sheet says that the matched contact does not (never written to the contact). */
      sheetEmail: v.union(v.string(), v.null()),
      sheetPhone: v.union(v.string(), v.null()),
    }),
    v.object({
      /** Nothing was written: the agent is asked who this is. */
      outcome: v.literal("ask"),
      sheetName: v.string(),
      /**
       * Every contact read holding the email or the phone (up to 25): those whose first or last word is the
       * sheet's first word first, then the email's holders newest first, then the phone's.
       */
      candidates: v.array(
        v.object({
          contactId: v.id("contacts"),
          name: v.string(),
          /** For a name-only line: the contact's email or phone, so same-name people can be told apart; null for none. */
          detail: v.optional(v.union(v.string(), v.null())),
        }),
      ),
      /**
       * What they hold that the sheet has: the email, the phone number, or some one and some the other; "name" for a
       * name-only line whose name is a contact's (up to NAME_CHOICES of them, never matched without the agent).
       */
      holds: v.union(v.literal("email"), v.literal("phone"), v.literal("both"), v.literal("name")),
      /** More contacts may hold them than were read. */
      more: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    const form = { name: args.name, email: args.email, phone: args.phone, date: args.visitedOn };
    // The server's clock is not the agent's time zone: a day past today is allowed.
    const problem = Object.values(visitorProblems(form, utcDay(Date.now() + 86_400_000), { nameOnly: args.nameOnly === true }))[0];
    if (problem) throw new Error(problem);
    const clean = cleanVisitor(form);

    // Who this is: a contact holding the email or phone with the same name, or the contact the agent said; a
    // holder by another name is never assumed (a couple or a family share an email or a phone).
    const { holders, more } = await holdersOf(ctx, org._id, clean.email, clean.phone);
    let matched: Doc<"contacts"> | null = null;
    const nameOnly = !clean.email && !clean.phone;
    if (nameOnly && args.choice?.kind === "same") {
      // A name-only line said to be a contact of that name: still one going by it.
      const chosen = args.choice.contactId;
      matched = (await sameNameContacts(ctx, org._id, clean.name)).find((contact) => contact._id === chosen) ?? null;
      if (!matched) throw new Error("That contact no longer goes by this name. Add the visitor again.");
    } else if (args.choice?.kind === "same") {
      const chosen = args.choice.contactId;
      matched = holders.find((holder) => holder.contact._id === chosen)?.contact ?? null;
      if (!matched) throw new Error("That contact no longer has this email or phone number. Add the visitor again.");
    } else if (args.choice?.kind !== "new") {
      matched = holderNamed(holders, clean.name);
      if (!matched && holders.length > 0) {
        const ordered = likelierFirst(holders, clean.name);
        const holds = new Set(holders.map((holder) => holder.holds));
        return {
          outcome: "ask" as const,
          sheetName: clean.name,
          candidates: ordered.slice(0, HOLDERS_READ).map((holder) => ({ contactId: holder.contact._id, name: holder.contact.primaryName })),
          holds: holds.size > 1 ? ("both" as const) : [...holds][0],
          more: more || ordered.length > HOLDERS_READ,
        };
      }
    }

    const visits = await visitsOf(ctx, args.propertyId);
    // Typed twice from the same sheet: one visit per person per open house (said even when the list is full). An
    // online sign-in under another name is not known to be theirs.
    if (matched && visits.some((visit) => visit.contactId === matched._id && visit.visitedOn === clean.visitedOn && !visit.askWho)) {
      return { contactId: matched._id, name: matched.primaryName, outcome: "already" as const, sheetEmail: null, sheetPhone: null };
    }
    // A name only, typed twice for the same open house: the visitor already on the list under that name, whose
    // contact still has no email or phone, is the same line of the sheet (nothing else could tell them apart).
    if (nameOnly && !matched) {
      for (const visit of visits) {
        if (visit.visitedOn !== clean.visitedOn || !sameName(visit.sheetName, clean.name)) continue;
        const contact = await ctx.db.get(visit.contactId);
        if (contact && !contact.deletedAt && contact.organizationId === org._id && !contact.primaryEmail && !contact.primaryPhone) {
          return { contactId: contact._id, name: contact.primaryName, outcome: "already" as const, sheetEmail: null, sheetPhone: null };
        }
      }
      // A name that is a contact's: never matched on the name alone, and never a duplicate made silently. Asked.
      if (!args.choice) {
        const named = await sameNameContacts(ctx, org._id, clean.name);
        if (named.length > 0) {
          return {
            outcome: "ask" as const,
            sheetName: clean.name,
            candidates: named.slice(0, NAME_CHOICES).map((contact) => ({ contactId: contact._id, name: contact.primaryName, detail: detailOf(contact) })),
            holds: "name" as const,
            more: named.length > NAME_CHOICES,
          };
        }
      }
    }
    if (visits.length >= OPEN_HOUSE_VISITS_MAX) {
      throw new Error(`A property holds up to ${OPEN_HOUSE_VISITS_MAX} visitors. Remove one to add another.`);
    }

    const now = Date.now();
    const contactId = matched?._id ?? (await addVisitorContact(ctx, org._id, clean, identity));

    // The sheet's email or phone, when it differs from the contact's: kept on the visit and shown under the visitor
    // until the contact holds it. Never written to the contact.
    const sheetEmail = matched ? differentEmail(clean.email, matched) : null;
    const sheetPhone = matched ? differentPhone(clean.phone, matched) : null;
    await ctx.db.insert("openHouseVisits", {
      organizationId: org._id,
      propertyId: property._id,
      contactId,
      visitedOn: clean.visitedOn,
      sheetName: clean.name,
      ...(sheetEmail ? { sheetEmail } : {}),
      ...(sheetPhone ? { sheetPhone } : {}),
      enteredBy: identity.subject,
      createdAt: now,
    });
    // For the dashboard's recent activity, dated the open house day (the contact page says the visit from its Open houses
    // list, not its Activity). Its own kind, which scoring gives no weight, and dated outside the scoring job's
    // look-back: a typed-in sheet never changes a score and never raises an alert.
    await ctx.db.insert("contactActivity", {
      organizationId: org._id,
      contactId,
      activityType: "open_house_paper_sign_in",
      timestamp: paperVisitStamp(clean.visitedOn, now),
      metadata: {
        address: property.address,
        propertyAddress: property.address,
        visitedOn: visitDateLabel(clean.visitedOn),
        via: "paper",
      },
    });

    const heldTicked = await tickFirstHeld(ctx, property, visits, clean.visitedOn, now);
    const tick = heldTicked ? { heldTicked: true } : {};

    if (!matched) return { contactId, name: clean.name, outcome: "new" as const, sheetEmail: null, sheetPhone: null, ...tick };
    return { contactId, name: matched.primaryName, outcome: "matched" as const, sheetEmail, sheetPhone, ...tick };
  },
});

/**
 * The agent's answer about someone who signed in online with a contact's email or phone under another name: the same
 * person as that contact, or someone new, who then gets a contact of their own with what they typed. Either way the
 * boxes they ticked do not count, and no contact already there is changed. Says whose visit it now is.
 */
export const sayWho = mutation({
  args: { id: v.id("openHouseVisits"), answer: v.union(v.literal("same"), v.literal("new")) },
  returns: v.object({ contactId: v.id("contacts"), name: v.string() }),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const visit = await ctx.db.get(args.id);
    if (!visit || visit.organizationId !== org._id) throw new Error("This visitor is no longer on the list.");
    if (!visit.askWho) throw new Error("This visitor was already sorted out.");

    let contact: Doc<"contacts"> | null = null;
    if (args.answer === "same") {
      contact = await ctx.db.get(visit.contactId);
      if (!contact || contact.deletedAt || contact.organizationId !== org._id) throw new Error("That contact was removed.");
    } else {
      // Added under their own name since they signed in: theirs, not a second contact.
      contact = holderNamed((await holdersOf(ctx, org._id, visit.sheetEmail, visit.sheetPhone)).holders, visit.sheetName);
    }
    const found = contact;
    // One visit per person per open house: theirs is on the list already, so this one goes.
    if (found && (await visitsOf(ctx, visit.propertyId)).some((other) => other.contactId === found._id && other.visitedOn === visit.visitedOn && !other.askWho)) {
      await ctx.db.delete(visit._id);
      return { contactId: found._id, name: found.primaryName };
    }
    const contactId =
      found?._id ??
      (await addVisitorContact(
        ctx,
        org._id,
        { name: visit.sheetName, email: visit.sheetEmail, phone: visit.sheetPhone, notes: timelineNote(visit.timeline, visit.preApproved) },
        identity,
      ));
    await ctx.db.patch(visit._id, {
      contactId,
      askWho: undefined,
      sheetEmail: (found && differentEmail(visit.sheetEmail, found)) ?? undefined,
      sheetPhone: (found && differentPhone(visit.sheetPhone, found)) ?? undefined,
    });
    return { contactId, name: found?.primaryName ?? visit.sheetName };
  },
});

/** Takes a visit off the list. The contact stays in the contacts. */
export const remove = mutation({
  args: { id: v.id("openHouseVisits") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const visit = await ctx.db.get(args.id);
    if (!visit || visit.organizationId !== org._id) throw new Error("This visitor is no longer on the list.");
    await ctx.db.delete(visit._id);
    return null;
  },
});
