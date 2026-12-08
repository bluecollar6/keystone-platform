import type { UserIdentity } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getOrgUser } from "../auth";

// A contact asking not to get marketing emails, and switching emails back on.
//
// Two records are kept, and every change goes through here:
// - emailAddressDecisions: what was decided about an email ADDRESS in a workspace (stopped, or on again, and by
//   whom). It does not move with contacts, so a stop stays with the address when a contact's email changes, is
//   cleared or the contact is deleted, and a contact that later gets that address is stopped too. "Is this
//   address stopped, and who may lift it" is read from it (readAddress).
// - emailOptOutRecords: each contact's own history (the card's record), with the flag every sender reads
//   (contacts.unsubscribed), which never changes without a row there.

export const EMAIL_NOTE_MAX = 300;
const BY_NAME_MAX = 120;

/** Who a carried-over stop is recorded under when no one is signed in (a website form, an open house sign-in). */
export const SYSTEM_ACTOR = "system";
export const CARRIED_NOTE = "Carried over: this email address had already asked to stop.";
export const SPAM_NOTE = "Marked one of your emails as spam.";
export const SPAM_CARRIED_NOTE = "Carried over: this email address marked one of your emails as spam.";
export const SPAM_SAME_ADDRESS_NOTE = "Another contact with this email address marked one of your emails as spam.";
export const SAME_ADDRESS_STOP_NOTE = "Another contact with this email address asked to stop.";
export const SPAM_RESTART_REFUSAL = "This person marked your email as spam, so marketing emails to them stay off.";
export const LINK_NOTE = "Unsubscribed with the link in an email.";
export const LINK_CARRIED_NOTE = "Carried over: this email address unsubscribed with the link in an email.";
export const LINK_SAME_ADDRESS_NOTE = "Another contact with this email address unsubscribed with the link in an email.";
export const LINK_ADDRESS_NOTE = "This email address unsubscribed with the link in an email.";
export const LEGACY_STOP_NOTE = "Stopped before records were kept.";
export const LINK_RESTART_NOTE = "Asked to get emails again (confirmed from their email).";
export const LINK_AGENT_RESTART_NOTE = "Confirmed from their email that they want emails again, after you asked them.";
export const LINK_SAME_ADDRESS_RESTART_NOTE = "Another contact with this email address asked to get emails again (confirmed from their email).";
export const LINK_RESTART_REFUSAL =
  "This person unsubscribed with the link in an email, so only they can switch emails back on. Use Ask them to confirm.";
/** Bound on the contacts read per address. */
const SAME_ADDRESS_READ = 50;
/** Bound on an address's decisions read, newest first, back to its last switch back on. */
const ADDRESS_ROWS_READ = 25;
/** Bound on a contact's own records read to tell where its emails stand. */
const OWN_ROWS_READ = 25;

type Change = {
  contact: Doc<"contacts">;
  clerkUserId: string;
  byName?: string | null;
  note?: string | null;
};

type Row = Doc<"emailOptOutRecords">;
type AddressRow = Doc<"emailAddressDecisions">;

/** Trimmed and capped; undefined when nothing is left. */
function cleanText(value: string | null | undefined, max: number): string | undefined {
  const text = value?.trim().slice(0, max).trim();
  return text ? text : undefined;
}

/** An email address as decisions are kept under it: trimmed and lower-cased; undefined when there is none. */
export function cleanAddress(email: string | null | undefined): string | undefined {
  const address = email?.trim().toLowerCase();
  return address ? address : undefined;
}

type Source = Row["source"];

/**
 * One row of the contact's history, and its flag. `address` is the address the change was about; by default the
 * contact's main email ("" when it has none).
 */
async function record(
  ctx: MutationCtx,
  change: Change,
  action: "stopped" | "restarted",
  source: Source = "agent",
  address?: string,
): Promise<Id<"emailOptOutRecords">> {
  await ctx.db.patch(change.contact._id, { unsubscribed: action === "stopped" });
  return await ctx.db.insert("emailOptOutRecords", {
    organizationId: change.contact.organizationId,
    contactId: change.contact._id,
    action,
    source,
    clerkUserId: change.clerkUserId,
    byName: cleanText(change.byName, BY_NAME_MAX),
    note: cleanText(change.note, EMAIL_NOTE_MAX),
    address: address ?? cleanAddress(change.contact.primaryEmail) ?? "",
    createdAt: Date.now(),
  });
}

type AddressDecision =
  | { decision: "stopped"; source: NonNullable<AddressRow["source"]> }
  | { decision: "on"; lift: NonNullable<AddressRow["lift"]> };

/** One decision about an address. `createdAt` is given only by the backfill (the original record's time). */
export async function writeAddress(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  address: string,
  decision: AddressDecision,
  from: { contactId?: Id<"contacts">; recordId?: Id<"emailOptOutRecords">; createdAt?: number } = {},
): Promise<void> {
  await ctx.db.insert("emailAddressDecisions", {
    organizationId,
    address,
    ...decision,
    contactId: from.contactId,
    recordId: from.recordId,
    createdAt: from.createdAt ?? Date.now(),
  });
  await refreshAddressState(ctx, organizationId, address);
}

/**
 * The address's current-state row (one per workspace and address) set from its newest decision, so a send can
 * read the stopped addresses alone (emailAddressStates.by_organizationId_stopped). Read from the decisions, never
 * patched blindly: a backfilled decision with an older time does not overwrite a newer one. Returns whether the
 * row changed.
 */
export async function refreshAddressState(ctx: MutationCtx, organizationId: Id<"organizations">, address: string): Promise<boolean> {
  const newest = await ctx.db
    .query("emailAddressDecisions")
    .withIndex("by_organizationId_address_createdAt", (q) => q.eq("organizationId", organizationId).eq("address", address))
    .order("desc")
    .first();
  const current = await ctx.db
    .query("emailAddressStates")
    .withIndex("by_organizationId_address", (q) => q.eq("organizationId", organizationId).eq("address", address))
    .unique();
  if (!newest) {
    if (current) await ctx.db.delete(current._id);
    return Boolean(current);
  }
  const next = { stopped: newest.decision === "stopped", source: newest.source, lift: newest.lift, at: newest.createdAt };
  if (current && current.stopped === next.stopped && current.source === next.source && current.lift === next.lift && current.at === next.at) {
    return false;
  }
  if (current) await ctx.db.replace(current._id, { organizationId, address, ...next });
  else await ctx.db.insert("emailAddressStates", { organizationId, address, ...next });
  return true;
}

/** Where an address stands in a workspace, read from its own decisions. */
export type AddressRead = {
  address: string;
  /** Its newest decision is a stop. */
  stopped: boolean;
  /** The person's own act holds it: a spam complaint (wins), or the unsubscribe link. Only they can lift that. */
  personHold: "spam" | "link" | null;
  /** A stop the person did not make stands too: an agent's, or one carried from history. */
  agentHold: boolean;
  /** The complaint and the first link stop standing (for the card's dates and wording), and every link stop standing. */
  spamRow: AddressRow | null;
  linkRow: AddressRow | null;
  links: AddressRow[];
  /** When its newest decision was made; 0 when none was ever made. */
  newestAt: number;
};

/** Where an address stands: its decisions, newest first, back to its last switch back on (bounded). */
export async function readAddress(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  email: string | null | undefined,
): Promise<AddressRead | null> {
  const address = cleanAddress(email);
  if (!address) return null;
  const rows = await ctx.db
    .query("emailAddressDecisions")
    .withIndex("by_organizationId_address_createdAt", (q) => q.eq("organizationId", organizationId).eq("address", address))
    .order("desc")
    .take(ADDRESS_ROWS_READ);
  let spamRow: AddressRow | null = null;
  let linkRow: AddressRow | null = null;
  const links: AddressRow[] = [];
  let agentHold = false;
  for (const row of rows) {
    if (row.decision === "on") break;
    if (row.source === "spam_complaint") spamRow ??= row;
    else if (row.source === "link") {
      linkRow = row; // the oldest standing press: when they unsubscribed
      links.push(row);
    } else agentHold = true;
  }
  return {
    address,
    stopped: rows[0]?.decision === "stopped",
    personHold: spamRow ? "spam" : linkRow ? "link" : null,
    agentHold,
    spamRow,
    linkRow,
    links,
    newestAt: rows[0]?.createdAt ?? 0,
  };
}

/**
 * Where a contact's marketing emails stand, and who can change that. A stop concerns one address: the contact's
 * MAIN email (marketing email only ever goes there). Its household email never stops or lifts it; one-to-one
 * email refuses to copy in a household address that reads stopped (communicationActions.sendEmail).
 */
export type Standing = {
  /** Its main address, as decided (null when it has none). */
  main: AddressRead | null;
  /**
   * Its own stops, standing since its last switch back on, that no current address speaks for: made at an
   * address it has since left, with no address, or before records named one. They hold the contact itself.
   */
  left: { spam: Row | null; link: Row | null; other: boolean };
  /** Its own complaint (not a copy) stands: "you reported" is true of this person. */
  ownSpam: Row | null;
  /** "spam" or "link": the person's own act holds the stop, so an agent cannot switch emails back on. */
  lock: "spam" | "link" | null;
  /** A stop the person did not make stands too: an agent's (at its main address, or left behind). */
  otherStop: boolean;
  /** Its own stops standing since its last switch back on, newest first. */
  stops: Row[];
  /** Its newest record: a confirmation link is bound to it, so any change since makes the link spent. */
  newest: Row | null;
};

/** Where the contact's emails stand: its main address's decisions, and its own stops that address does not cover. */
export async function standing(ctx: QueryCtx, contact: Doc<"contacts">): Promise<Standing> {
  const main = await readAddress(ctx, contact.organizationId, contact.primaryEmail);
  const rows = await ctx.db
    .query("emailOptOutRecords")
    .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
    .order("desc")
    .take(OWN_ROWS_READ);
  const stops: Row[] = [];
  for (const row of rows) {
    if (row.action === "restarted") break;
    stops.push(row);
  }
  const left: Standing["left"] = { spam: null, link: null, other: Boolean(contact.unsubscribed) && rows.length === 0 };
  let ownSpam: Row | null = null;
  for (const row of stops) {
    if (row.source === "spam_complaint" && row.note === SPAM_NOTE) ownSpam ??= row;
    // A stop about its main address now is that address's decision; read there, it lifts with it.
    if (row.address && row.address === main?.address) continue;
    if (row.source === "spam_complaint") left.spam ??= row;
    else if (row.source === "link") left.link ??= row;
    else left.other = true;
  }
  const spam = main?.personHold === "spam" || Boolean(left.spam);
  const link = main?.personHold === "link" || Boolean(left.link);
  return {
    main,
    left,
    ownSpam,
    lock: spam ? "spam" : link ? "link" : null,
    otherStop: Boolean(main?.agentHold) || left.other,
    stops,
    newest: rows[0] ?? null,
  };
}

/**
 * Whether the person may switch emails back on themselves ("Email me again", from their main address): the
 * person's link holds the stop (at that address, or left on the contact) and nothing else does.
 */
export function personMayRestart(contact: Doc<"contacts">, state: Standing): boolean {
  return (
    Boolean(contact.unsubscribed) &&
    !contact.deletedAt &&
    state.lock === "link" &&
    !state.otherStop &&
    (state.main?.personHold === "link" || Boolean(state.left.link))
  );
}

/**
 * Whether the agent may ask the person to confirm ("Ask them to confirm", sent to the main address): the
 * person's link holds the stop (at that address, or left on the contact) and no complaint does. Their press
 * lifts an agent's stop standing with it: the agent asking is the agent lifting their own stop.
 */
export function agentMayAsk(contact: Doc<"contacts">, state: Standing): boolean {
  return (
    Boolean(contact.unsubscribed) &&
    !contact.deletedAt &&
    Boolean(state.main) &&
    state.lock === "link" &&
    (state.main?.personHold === "link" || Boolean(state.left.link))
  );
}

/** Whether an email address reads stopped in this workspace (one-to-one email refuses to copy it in). */
export async function addressStopped(ctx: QueryCtx, organizationId: Id<"organizations">, email: string | null | undefined): Promise<boolean> {
  return Boolean((await readAddress(ctx, organizationId, email))?.stopped);
}

/** Bound on the stopped addresses read to check a whole send at once; past it the send is refused, never sent unchecked. */
export const SEND_CHECK_MAX = 10_000;

/**
 * The addresses in this workspace that read stopped, for a send-time check of many recipients at once: one
 * range read of the stopped addresses' current-state rows only (switched-on addresses and the history are not
 * read). Null when there are more than SEND_CHECK_MAX of them.
 */
export async function stoppedAddresses(ctx: QueryCtx, organizationId: Id<"organizations">): Promise<Set<string> | null> {
  const rows = await ctx.db
    .query("emailAddressStates")
    .withIndex("by_organizationId_stopped", (q) => q.eq("organizationId", organizationId).eq("stopped", true))
    .take(SEND_CHECK_MAX + 1);
  if (rows.length > SEND_CHECK_MAX) return null;
  return new Set(rows.map((row) => row.address));
}

/**
 * Whether marketing emails to this contact stay off because of the person's own act, and which: "spam" (a
 * complaint) or "link" (the unsubscribe link). Null when an agent may switch emails back on.
 */
export async function personLock(ctx: QueryCtx, contact: Doc<"contacts">): Promise<"spam" | "link" | null> {
  return (await standing(ctx, contact)).lock;
}

/** Whether a spam complaint holds this contact. */
export async function spamLocked(ctx: QueryCtx, contact: Doc<"contacts">): Promise<boolean> {
  return (await personLock(ctx, contact)) === "spam";
}

/** The contact's newest record, or null when none was ever kept. */
export async function newestRecord(ctx: QueryCtx, contactId: Id<"contacts">) {
  return await ctx.db
    .query("emailOptOutRecords")
    .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
    .order("desc")
    .first();
}

/** The contacts in this workspace whose main email is this address (bounded), deleted ones included. */
async function contactsAt(ctx: QueryCtx, organizationId: Id<"organizations">, address: string) {
  return await ctx.db
    .query("contacts")
    .withIndex("by_organizationId_email", (q) => q.eq("organizationId", organizationId).eq("primaryEmail", address))
    .take(SAME_ADDRESS_READ);
}

/**
 * A contact with the flag set and no record at all (set before records were kept) first gets a stop row for
 * that, and its address an agent's stop, so it counts as a stop the person did not make.
 */
async function recordLegacyStop(ctx: MutationCtx, contact: Doc<"contacts">): Promise<void> {
  if (!contact.unsubscribed || (await newestRecord(ctx, contact._id))) return;
  const address = cleanAddress(contact.primaryEmail);
  const recordId = await record(ctx, { contact, clerkUserId: SYSTEM_ACTOR, byName: null, note: LEGACY_STOP_NOTE }, "stopped", "agent");
  if (address) {
    const createdAt = contact._creationTime;
    await writeAddress(ctx, contact.organizationId, address, { decision: "stopped", source: "agent" }, { contactId: contact._id, recordId, createdAt });
  }
}

/** Bound on each contact's records brought up to date when an address is read for a carry. */
const CATCH_UP_ROWS = 10;

/**
 * Decisions made before addresses were kept, for the other contacts at this address: a flag with no record
 * gets its stop row, and their newest records without an address are backfilled (see backfillRecord). So a
 * carry is right before the backfill has run, and for seed data that sets the flag alone.
 */
async function bringUpToDate(ctx: MutationCtx, organizationId: Id<"organizations">, address: string, except: Id<"contacts">) {
  for (const other of await contactsAt(ctx, organizationId, address)) {
    if (other._id === except) continue;
    await recordLegacyStop(ctx, other);
    const rows = await ctx.db
      .query("emailOptOutRecords")
      .withIndex("by_contactId", (q) => q.eq("contactId", other._id))
      .order("desc")
      .take(CATCH_UP_ROWS);
    // The main address only: the batch backfill (which first checks every email is normalised) does the
    // both-addresses work; here a holder stored as "Couple@Example.com" would be missed.
    for (const row of rows.reverse()) await backfillRecord(ctx, row, { mainOnly: true });
  }
}

/**
 * An agent records that the contact asked not to get marketing emails: the contact's row, its main address's
 * decision (none when it has no email: one is written when it gets one, see carryEmailStop), and every other
 * contact in this workspace at that address that still gets emails stops too, each with its own row.
 */
export async function recordEmailStop(ctx: MutationCtx, change: Change): Promise<void> {
  const { contact } = change;
  const recordId = await record(ctx, change, "stopped");
  const address = cleanAddress(contact.primaryEmail);
  if (!address) return;
  await writeAddress(ctx, contact.organizationId, address, { decision: "stopped", source: "agent" }, { contactId: contact._id, recordId });
  for (const other of await contactsAt(ctx, contact.organizationId, address)) {
    if (other._id === contact._id || other.deletedAt || other.unsubscribed) continue;
    await record(ctx, { ...change, contact: other, note: SAME_ADDRESS_STOP_NOTE }, "stopped", "agent", address);
  }
}

/**
 * An agent switches marketing emails back on for this contact, with a reason (the caller has checked that no
 * person's act holds it). Its main address, if it reads stopped, is switched on as an agent's lift; other
 * contacts at that address keep their own state.
 */
export async function recordEmailRestart(ctx: MutationCtx, change: Change): Promise<void> {
  const { contact } = change;
  const recordId = await record(ctx, change, "restarted");
  const main = (await standing(ctx, contact)).main;
  if (main?.stopped) {
    await writeAddress(ctx, contact.organizationId, main.address, { decision: "on", lift: "agent" }, { contactId: contact._id, recordId });
  }
}

/**
 * Call once right after a contact is inserted, or after an existing one is given a main email (create, edit,
 * import, website form, open house, the legacy email backfill). If its main address reads stopped, a contact
 * still getting emails is stopped too (a household email never stops it), with a record that carries the stop's kind (a complaint as a complaint, a link stop as
 * a link stop), so it is locked against a switch back on in the same way. A stopped contact is never re-stopped
 * (a complaint is never written over). A contact an agent stopped while it had no email gives its new main
 * address that stop. `identity` is the signed-in user who made the change, recorded with their name; a public
 * form passes null and the row is recorded under SYSTEM_ACTOR, with no name. It is stopped too when its address
 * reads on (another contact there was switched back on for themselves) while another current contact holding it
 * still has a stop of their own for it (ownStopAt), with that stop's kind, unless the contact's own switch back on
 * for this address is newer than that stop. That rule is only for a contact newly at the address (`newAtAddress`,
 * the default: created, or its main email changed); the email normaliser, a re-save of the same email and the
 * send-time carry pass false, as the mailbox did not change. Returns whether it was stopped.
 */
export async function carryEmailStop(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
  identity: UserIdentity | null,
  options: { newAtAddress?: boolean } = { newAtAddress: true },
): Promise<boolean> {
  const contact = await ctx.db.get(contactId);
  if (!contact) return false;
  const mainAddress = cleanAddress(contact.primaryEmail);
  if (mainAddress) await bringUpToDate(ctx, contact.organizationId, mainAddress, contact._id);
  const state = await standing(ctx, contact);
  if (contact.unsubscribed) {
    // An agent's stop made while it had no email belongs to the address it now has.
    const noAddress = state.stops.find((row) => row.source === "agent" && row.address === "");
    if (noAddress && state.main && !state.main.stopped) {
      await writeAddress(ctx, contact.organizationId, state.main.address, { decision: "stopped", source: "agent" }, {
        contactId: contact._id,
        recordId: noAddress._id,
      });
    }
    return false;
  }
  const main = state.main;
  if (!main) return false;
  // The address reads on (someone else at it was switched back on for themselves), but another contact holding
  // it still has a stop of their own for it: a contact newly at the address starts stopped too, unless this
  // contact's own switch back on came after that stop (its own lift holds for it).
  // Only for a contact newly at this address: a re-spelled or re-saved email is the same mailbox.
  const holder = main.stopped || !options.newAtAddress ? null : await ownStopAt(ctx, contact, main.address);
  if (!main.stopped && !holder) return false;
  if (holder && (await ownLiftAfter(ctx, contact._id, main.address, holder._creationTime))) return false;
  const member = identity ? await getOrgUser(ctx, contact.organizationId, identity.subject) : null;
  const actor = identity
    ? { clerkUserId: identity.subject, byName: member?.name ?? identity.name ?? null }
    : { clerkUserId: SYSTEM_ACTOR, byName: null };
  const kind = holder ? (holder.source === "spam_complaint" ? "spam" : holder.source === "link" ? "link" : null) : main.personHold;
  if (kind === "spam") {
    await record(ctx, { contact, ...actor, note: SPAM_CARRIED_NOTE }, "stopped", "spam_complaint", main.address);
  } else if (kind === "link") {
    await record(ctx, { contact, ...actor, note: LINK_CARRIED_NOTE }, "stopped", "link", main.address);
  } else {
    await record(ctx, { contact, ...actor, note: CARRIED_NOTE }, "stopped", "carried", main.address);
  }
  return true;
}

/** Whether the contact has its own switch back on filed for this address, made after `after` (a _creationTime). */
async function ownLiftAfter(ctx: QueryCtx, contactId: Id<"contacts">, address: string, after: number): Promise<boolean> {
  const rows = await ctx.db
    .query("emailOptOutRecords")
    .withIndex("by_contactId", (q) => q.eq("contactId", contactId).gt("_creationTime", after))
    .take(OWN_ROWS_READ);
  return rows.some((row) => row.action === "restarted" && row.address === address);
}

/**
 * Another current contact (not deleted, still stopped) holding this address as their main email whose own
 * request to stop it stands (an agent's, the link or a complaint: not a copy or carry), the newest such; null when
 * none. Bounded: SAME_ADDRESS_READ contacts, OWN_ROWS_READ records each.
 */
async function ownStopAt(ctx: QueryCtx, contact: Doc<"contacts">, address: string): Promise<Row | null> {
  let found: Row | null = null;
  for (const other of await contactsAt(ctx, contact.organizationId, address)) {
    if (other._id === contact._id || other.deletedAt || !other.unsubscribed) continue;
    const rows = await ctx.db
      .query("emailOptOutRecords")
      .withIndex("by_contactId", (q) => q.eq("contactId", other._id))
      .order("desc")
      .take(OWN_ROWS_READ);
    for (const row of rows) {
      if (row.action === "restarted") break;
      if (row.address === address && isOwnRequest(row) && (!found || row._creationTime > found._creationTime)) found = row;
    }
  }
  return found;
}

/**
 * The email service reported that the person a message went to marked it as spam. The contact comes from our
 * own record of that message, never from an address in the report, so it is always the workspace that sent it.
 * The address is the one the message went to. Their marketing emails stop, recorded as a spam complaint, so
 * that no agent can switch them back on; the address gets the complaint too (once while it stands), and every
 * other contact in the workspace at that address that still gets emails is stopped, each with its own row. A
 * repeat while the contact's own complaint is its newest record writes nothing for it.
 */
export async function recordSpamComplaint(ctx: MutationCtx, message: Doc<"communications">): Promise<boolean> {
  if (message.channel !== "email" || message.direction !== "outbound") return false;
  const contact = await ctx.db.get(message.contactId);
  if (!contact || contact.organizationId !== message.organizationId) return false;
  const address = cleanAddress(message.toEmail) ?? cleanAddress(contact.primaryEmail);
  const newest = await newestRecord(ctx, contact._id);
  const already = contact.unsubscribed && newest?.action === "stopped" && newest.source === "spam_complaint";
  let recordId: Id<"emailOptOutRecords"> | undefined;
  if (!already) {
    recordId = await record(ctx, { contact, clerkUserId: SYSTEM_ACTOR, byName: null, note: SPAM_NOTE }, "stopped", "spam_complaint", address ?? "");
  }
  if (address) {
    if ((await readAddress(ctx, contact.organizationId, address))?.personHold !== "spam") {
      await writeAddress(ctx, contact.organizationId, address, { decision: "stopped", source: "spam_complaint" }, { contactId: contact._id, recordId });
    }
    for (const other of await contactsAt(ctx, contact.organizationId, address)) {
      if (other._id === contact._id || other.deletedAt || other.unsubscribed) continue;
      const note = SPAM_SAME_ADDRESS_NOTE;
      await record(ctx, { contact: other, clerkUserId: SYSTEM_ACTOR, byName: null, note }, "stopped", "spam_complaint", address);
    }
  }
  return !already;
}

/** A row that is someone's own request to stop: an agent's record, the person's own spam complaint, or their own use of the link. */
export function isOwnRequest(row: Row): boolean {
  return (
    row.action === "stopped" &&
    // An agent's stop copied to the other contacts at the address is theirs only by the address.
    ((row.source === "agent" && row.note !== SAME_ADDRESS_STOP_NOTE) ||
      (row.source === "spam_complaint" && row.note === SPAM_NOTE) ||
      (row.source === "link" && (row.note === LINK_NOTE || row.note === LINK_ADDRESS_NOTE)))
  );
}

/**
 * The person used the unsubscribe link in one of our emails, sent to `address` (the caller found it: the named
 * contact's main email, or the one an earlier email to it went to). The address is stopped by the link (once
 * while that stands; never over a complaint), whether or not any contact holds it now. When the named contact
 * still has it, it gets a link row on top of whatever stop it has (unless a complaint holds it or its newest row
 * is already this); every other contact at the address still getting emails is stopped with its own row. When
 * the named contact no longer has it, the named contact is not touched. Returns how many contacts were stopped.
 */
export async function recordLinkStop(
  ctx: MutationCtx,
  named: Doc<"contacts">,
  address: string,
): Promise<number> {
  const clean = cleanAddress(address);
  if (!clean) return 0;
  const organizationId = named.organizationId;
  const atAddress = (await contactsAt(ctx, organizationId, clean)).filter((contact) => !contact.deletedAt);
  // The named contact is recorded even when deleted (a stop is never lost); the others only when not deleted.
  const namedHere = cleanAddress(named.primaryEmail) === clean ? named : null;
  if (namedHere?.deletedAt) await recordLegacyStop(ctx, namedHere);
  for (const contact of atAddress) await recordLegacyStop(ctx, contact);
  const before = await readAddress(ctx, organizationId, clean);
  let stopped = 0;
  let recordId: Id<"emailOptOutRecords"> | undefined;
  if (namedHere) {
    const fresh = (await ctx.db.get(namedHere._id)) ?? namedHere;
    const state = await standing(ctx, fresh);
    const newest = state.newest;
    const repeat = fresh.unsubscribed && newest?.action === "stopped" && newest.source === "link" && newest.address === clean;
    if (!(fresh.unsubscribed && state.lock === "spam") && !repeat) {
      recordId = await record(ctx, { contact: fresh, clerkUserId: SYSTEM_ACTOR, byName: null, note: LINK_NOTE }, "stopped", "link", clean);
      stopped++;
    }
  }
  if (!before?.personHold) {
    await writeAddress(ctx, organizationId, clean, { decision: "stopped", source: "link" }, {
      contactId: namedHere ? named._id : undefined,
      recordId,
    });
  }
  const note = namedHere ? LINK_SAME_ADDRESS_NOTE : LINK_ADDRESS_NOTE;
  for (const contact of atAddress) {
    if (contact._id === named._id) continue;
    const fresh = await ctx.db.get(contact._id);
    if (!fresh || fresh.unsubscribed) continue;
    await record(ctx, { contact: fresh, clerkUserId: SYSTEM_ACTOR, byName: null, note }, "stopped", "link", clean);
    stopped++;
  }
  return stopped;
}

/** Notes of the rows the link's fan-out writes on other contacts: copies of a link stop, not their own requests. */
const LINK_COPY_NOTES = new Set([LINK_SAME_ADDRESS_NOTE, LINK_ADDRESS_NOTE, LINK_CARRIED_NOTE]);

/**
 * The person confirmed from the contact's main address that they want emails again (the caller has checked the
 * link is for this contact, this address and its newest record, and that its kind may lift what stands). The
 * address is switched on (a person's own lift, or one the agent asked for) and so is the contact. Another
 * contact at the address is switched on only when every stop standing on it is a copy of a link stop at this
 * address (written by the fan-out of the stop being lifted) and nothing else holds it now: a contact with its
 * own stop (an agent's recorded request, a complaint) stays stopped. Returns how many contacts were switched on.
 */
export async function recordLinkRestart(ctx: MutationCtx, contact: Doc<"contacts">, kind: "person" | "agent"): Promise<number> {
  const address = cleanAddress(contact.primaryEmail);
  if (!address) return 0;
  const note = kind === "agent" ? LINK_AGENT_RESTART_NOTE : LINK_RESTART_NOTE;
  const recordId = await record(ctx, { contact, clerkUserId: SYSTEM_ACTOR, byName: null, note }, "restarted", "link", address);
  await writeAddress(ctx, contact.organizationId, address, { decision: "on", lift: kind === "agent" ? "agent_asked" : "person" }, {
    contactId: contact._id,
    recordId,
  });
  let restarted = 1;
  for (const other of await contactsAt(ctx, contact.organizationId, address)) {
    if (other._id === contact._id || other.deletedAt || !other.unsubscribed) continue;
    const state = await standing(ctx, other);
    const onlyCopies =
      state.stops.length > 0 &&
      state.stops.every((row) => row.source === "link" && row.address === address && LINK_COPY_NOTES.has(row.note ?? ""));
    if (!onlyCopies || state.lock || state.otherStop) continue;
    const change = { contact: other, clerkUserId: SYSTEM_ACTOR, byName: null, note: LINK_SAME_ADDRESS_RESTART_NOTE };
    await record(ctx, change, "restarted", "link", address);
    restarted++;
  }
  return restarted;
}

/** Bound on the records read per other contact when looking for the request a carried stop came from. */
const ORIGINAL_ROWS_READ = 25;

/**
 * The request a stop that was not this contact's own came from: the newest
 * own request to stop (an agent's record or a spam complaint), made before
 * `before` (a _creationTime), by another contact in this workspace, deleted
 * ones included, whose main email is one of this contact's addresses. The
 * same bounded lookup the carry uses: SAME_ADDRESS_READ contacts per address,
 * ORIGINAL_ROWS_READ records each. Null when none is found.
 */
export async function originalRequest(
  ctx: QueryCtx,
  contact: Doc<"contacts">,
  before: number,
): Promise<Row | null> {
  let best: Row | null = null;
  const seen = new Set<Id<"contacts">>();
  for (const email of [contact.primaryEmail]) {
    const address = cleanAddress(email);
    if (!address) continue;
    for (const other of await contactsAt(ctx, contact.organizationId, address)) {
      if (other._id === contact._id || seen.has(other._id)) continue;
      seen.add(other._id);
      const rows = await ctx.db
        .query("emailOptOutRecords")
        .withIndex("by_contactId", (q) => q.eq("contactId", other._id))
        .order("desc")
        .take(ORIGINAL_ROWS_READ);
      // Newest first: the first own request made before the stop is this contact's newest.
      const found = rows.find(
        (row) => row.organizationId === contact.organizationId && row._creationTime <= before && isOwnRequest(row),
      );
      if (found && (!best || found._creationTime > best._creationTime)) best = found;
    }
  }
  return best;
}

/**
 * The other contacts in this workspace, not deleted, whose main email is this
 * contact's main email (bounded: SAME_ADDRESS_READ). None when it has no main email.
 */
export async function sameAddressContacts(ctx: QueryCtx, contact: Doc<"contacts">): Promise<Doc<"contacts">[]> {
  const address = cleanAddress(contact.primaryEmail);
  if (!address) return [];
  const same = await contactsAt(ctx, contact.organizationId, address);
  return same.filter((other) => other._id !== contact._id && !other.deletedAt);
}

/** Bound on the records (then the contacts) one backfill batch handles. */
export const BACKFILL_BATCH = 100;

/** Bound on a contact's emails read to find which address an older record was about. */
const SENT_ROWS_READ = 100;

/** Bound on a contact's records read to find the stop a switch back on lifted. */
const LIFTED_ROWS_READ = 100;

/**
 * Which addresses an older stop (from before addresses were kept) was about. `address` goes on the record;
 * `addresses` each get the decision.
 * - A spam complaint: the address of that contact's complained-about email nearest the record's time; "" (no
 *   address: the row then holds only its own contact) only when no such email is found.
 * - Any other stop: the newest email sent to the contact at or before it is compared with the contact's main
 *   email now. No such email: its main email (what the carry has always read). The same address: that one. They
 *   differ: the main email, and the address the email went to as well unless another contact (not deleted) has
 *   that as their main email now: then their own records decide that address (a couple sharing one address
 *   where one of them later moved away and asked to stop: the other keeps getting emails). An agent's stop under
 *   a wrong address can be lifted with a reason, while a missing one would never be noticed. The record names the
 *   main email.
 */
async function stopAddresses(ctx: QueryCtx, row: Row): Promise<{ address: string; addresses: string[] }> {
  const sent = await ctx.db
    .query("communications")
    .withIndex("by_contactId", (q) => q.eq("contactId", row.contactId))
    .order("desc")
    .take(SENT_ROWS_READ);
  const emails = sent.filter(
    (message) =>
      message.organizationId === row.organizationId && message.channel === "email" && message.direction === "outbound" && cleanAddress(message.toEmail),
  );
  if (row.source === "spam_complaint") {
    const complained = emails
      .filter((message) => message.status === "complained")
      .sort((a, b) => Math.abs(a.createdAt - row.createdAt) - Math.abs(b.createdAt - row.createdAt))[0];
    const address = cleanAddress(complained?.toEmail) ?? "";
    return { address, addresses: address ? [address] : [] };
  }
  const contact = await ctx.db.get(row.contactId);
  const main = contact?.organizationId === row.organizationId ? cleanAddress(contact.primaryEmail) : undefined;
  let then = cleanAddress(emails.find((message) => message.createdAt <= row.createdAt)?.toEmail); // newest first
  if (then && then !== main) {
    const holders = await contactsAt(ctx, row.organizationId, then);
    if (holders.some((other) => other._id !== row.contactId && !other.deletedAt)) then = undefined;
  }
  const addresses = [...new Set([main, then].filter((address): address is string => Boolean(address)))];
  return { address: main ?? then ?? "", addresses };
}

/**
 * Which addresses an older record was about (see stopAddresses). A switch back on follows the stop it lifted (the
 * contact's newest stop before it), so a stop and its lift always land under the same addresses: when that stop
 * already names its address (backfilled earlier, or recorded live), the addresses it was filed under are reused
 * (its own address and its decisions'), never worked out again from an email that may have changed since.
 */
async function recordAddresses(ctx: QueryCtx, row: Row): Promise<{ address: string; addresses: string[] }> {
  if (row.action === "stopped") return await stopAddresses(ctx, row);
  const earlier = await ctx.db
    .query("emailOptOutRecords")
    .withIndex("by_contactId", (q) => q.eq("contactId", row.contactId).lt("_creationTime", row._creationTime))
    .order("desc")
    .take(LIFTED_ROWS_READ);
  const lifted = earlier.find((other) => other.action === "stopped");
  if (!lifted) return await stopAddresses(ctx, row);
  if (lifted.address === undefined) return await stopAddresses(ctx, lifted);
  const filed = await ctx.db
    .query("emailAddressDecisions")
    .withIndex("by_recordId", (q) => q.eq("recordId", lifted._id))
    .take(LIFTED_ROWS_READ);
  const addresses = [...new Set([lifted.address, ...filed.map((decision) => decision.address)].filter(Boolean))];
  return { address: lifted.address, addresses };
}

/**
 * Backfill, one record: the address it was about (recordAddresses) is written on the record, and each address
 * it was about gets the matching decision at the record's own time. A record that already names its address is
 * done and skipped.
 */
export async function backfillRecord(ctx: MutationCtx, row: Row, options: { mainOnly?: boolean } = {}): Promise<boolean> {
  if (row.address !== undefined) return false;
  const found = await recordAddresses(ctx, row);
  const address = found.address;
  // A lift always lands under every address its stop was filed under, so the lazy path cannot leave an address the
  // batch stopped still stopped; mainOnly limits only a stop.
  const addresses = options.mainOnly && row.action === "stopped" ? (address ? [address] : []) : found.addresses;
  await ctx.db.patch(row._id, { address });
  const decision: AddressDecision =
    row.action === "stopped"
      ? { decision: "stopped", source: row.source }
      : {
          decision: "on",
          lift: row.source !== "link" ? "agent" : row.note === LINK_AGENT_RESTART_NOTE ? "agent_asked" : "person",
        };
  for (const each of addresses) {
    await writeAddress(ctx, row.organizationId, each, decision, { contactId: row.contactId, recordId: row._id, createdAt: row.createdAt });
  }
  return true;
}

/** Backfill, one contact: the flag set with no record at all gets its stop row and its address's decision. */
export async function backfillLegacyContact(ctx: MutationCtx, contact: Doc<"contacts">): Promise<boolean> {
  if (!contact.unsubscribed || (await newestRecord(ctx, contact._id))) return false;
  await recordLegacyStop(ctx, contact);
  return true;
}
