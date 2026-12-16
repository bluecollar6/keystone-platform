import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { hasMinRole } from "./lib/permissions";
import { LOG_LIMITS, countsAsContact, markContacted } from "./lib/lastContacted";

/**
 * Who may take a call back or change it: whoever logged it, or the owner. One from before who logged it was kept, the
 * owner only. The caller has already made sure they may edit at all.
 */
function mayChangeCall(role: string, subject: string, call: Doc<"communications">): boolean {
  return role === "owner" || (call.loggedBy !== undefined && call.loggedBy === subject);
}

/** This workspace's contact, not deleted; null for anything else, another workspace's contact included. */
async function ownContact(ctx: QueryCtx | MutationCtx, orgId: Id<"organizations">, contactId: Id<"contacts">): Promise<Doc<"contacts"> | null> {
  const contact = await ctx.db.get(contactId);
  return contact && contact.organizationId === orgId && !contact.deletedAt ? contact : null;
}

/**
 * Log a phone call manually. A call dated later than now is held to now. When it moves "Last contacted", the date it
 * replaced is kept on the call, for Undo.
 */
export const logCall = mutation({
  args: {
    contactId: v.id("contacts"),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    body: v.optional(v.string()), // Call notes
    callDate: v.optional(v.number()), // Defaults to now
  },
  returns: v.id("communications"),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const contact = await ownContact(ctx, org._id, args.contactId);
    if (!contact) throw new Error("Contact not found");
    const body = args.body?.trim();
    if (body && body.length > LOG_LIMITS.words) throw new Error(`Keep the notes to ${LOG_LIMITS.words} characters.`);
    const now = Date.now();
    const createdAt = Math.min(args.callDate ?? now, now);
    if (!(createdAt >= LOG_LIMITS.earliestCall)) throw new Error("Choose when the call was.");

    const id = await ctx.db.insert("communications", {
      organizationId: org._id,
      contactId: contact._id,
      channel: "call",
      direction: args.direction,
      ...(body ? { body } : {}),
      status: "delivered",
      loggedBy: identity.subject,
      createdAt,
    });
    await markContacted(ctx, org._id, contact._id, createdAt);
    const after = await ctx.db.get(contact._id);
    if (after?.lastContactedAt !== contact.lastContactedAt) {
      await ctx.db.patch(id, { lastContactedBefore: contact.lastContactedAt ?? null });
    }
    return id;
  },
});

/** At most this many messages are looked through for the newest that counts. */
const COUNTED_LOOK_MAX = 500;

/**
 * The newest message that counts as being in touch, later than `after` (null: any) and no later than `upTo`; never
 * `except`, the call whose date is being given back.
 */
async function newestContact(
  ctx: MutationCtx,
  orgId: Id<"organizations">,
  contactId: Id<"contacts">,
  after: number | null,
  upTo: number,
  except: Id<"communications">,
) {
  let looked = 0;
  for await (const message of ctx.db
    .query("communications")
    .withIndex("by_contactId_and_createdAt", (q) => q.eq("contactId", contactId).gt("createdAt", after ?? -Infinity).lte("createdAt", upTo))
    .order("desc")) {
    if (message._id !== except && message.organizationId === orgId && countsAsContact(message)) return message;
    if (++looked >= COUNTED_LOOK_MAX) return null;
  }
  return null;
}

/**
 * Give back the "Last contacted" date a call holds, as if the call were not there: to the date it replaced, or to
 * anything later that counts, unless something since has moved it on. A call kept without the date it replaced (one
 * logged before that was kept, or one that did not move the date) is looked past to the newest real contact before it.
 * Used when a call is taken back and when its time is changed.
 */
async function releaseDate(ctx: MutationCtx, orgId: Id<"organizations">, contact: Doc<"contacts">, call: Doc<"communications">) {
  const before = call.lastContactedBefore;
  if (contact.lastContactedAt === call.createdAt) {
    // Never older than the truth: `before` is only what the call replaced when it was logged. Something else up to
    // the call's time may count by now (the same call logged twice, an email confirmed since).
    const newest = await newestContact(ctx, orgId, contact._id, before ?? null, call.createdAt, call._id);
    await ctx.db.patch(contact._id, { lastContactedAt: newest?.createdAt ?? before ?? undefined });
    // That one holds the date now. When it is a call, taking it back too goes back to what this one replaced; when
    // what this one replaced is not known, that one is left to look past itself in the same way.
    if (newest?.channel === "call" && before !== undefined) {
      const floor = Math.max(newest.lastContactedBefore ?? -Infinity, before ?? -Infinity);
      await ctx.db.patch(newest._id, { lastContactedBefore: Number.isFinite(floor) ? floor : null });
    }
    return;
  }
  if (before === undefined) return;
  // A later call replaced this one's date (the same call logged twice, say): it must not put a date back that came
  // from this call.
  const later = await ctx.db
    .query("communications")
    .withIndex("by_contactId_and_channel_and_createdAt", (q) => q.eq("contactId", contact._id).eq("channel", "call").gt("createdAt", call.createdAt))
    .take(20);
  for (const other of later) {
    if (other._id !== call._id && other.organizationId === orgId && other.lastContactedBefore === call.createdAt) {
      await ctx.db.patch(other._id, { lastContactedBefore: before });
    }
  }
}

/**
 * Take back a call logged by mistake: the call goes, and "Last contacted" goes back as releaseDate says. Only a logged
 * call, and only by whoever logged it or the owner, for as long as it is kept; false when it cannot be.
 */
export const undoCall = mutation({
  args: { id: v.id("communications") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const { org, identity, role } = await getWritableOrg(ctx);
    const call = await ctx.db.get(args.id);
    if (!call || call.organizationId !== org._id || call.channel !== "call") return false;
    if (!mayChangeCall(role, identity.subject, call)) return false;
    const contact = await ownContact(ctx, org._id, call.contactId);
    if (!contact) return false;

    await ctx.db.delete(call._id);
    await releaseDate(ctx, org._id, contact, call);
    return true;
  },
});

/**
 * Change a logged call: who called, when, and its notes, by whoever may take it back. A changed time is as if the call
 * were taken back and logged again at it, so "Last contacted" stays true. The same checks as logging; false when it
 * cannot be changed.
 */
export const editCall = mutation({
  args: {
    id: v.id("communications"),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    callDate: v.number(),
    body: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const { org, identity, role } = await getWritableOrg(ctx);
    const call = await ctx.db.get(args.id);
    if (!call || call.organizationId !== org._id || call.channel !== "call") return false;
    if (!mayChangeCall(role, identity.subject, call)) return false;
    const contact = await ownContact(ctx, org._id, call.contactId);
    if (!contact) return false;
    const body = args.body.trim();
    if (body.length > LOG_LIMITS.words) throw new Error(`Keep the notes to ${LOG_LIMITS.words} characters.`);
    const createdAt = Math.min(args.callDate, Date.now());
    if (!(createdAt >= LOG_LIMITS.earliestCall)) throw new Error("Choose when the call was.");

    if (createdAt === call.createdAt) {
      await ctx.db.patch(call._id, { direction: args.direction, body: body || undefined });
      return true;
    }
    await releaseDate(ctx, org._id, contact, call);
    await ctx.db.patch(call._id, { direction: args.direction, body: body || undefined, createdAt, lastContactedBefore: undefined });
    const released = (await ctx.db.get(contact._id))!;
    await markContacted(ctx, org._id, contact._id, createdAt);
    const after = await ctx.db.get(contact._id);
    if (after?.lastContactedAt !== released.lastContactedAt) {
      await ctx.db.patch(call._id, { lastContactedBefore: released.lastContactedAt ?? null });
    }
    return true;
  },
});

/**
 * Add a note to a contact.
 */
export const addNote = mutation({
  args: {
    contactId: v.id("contacts"),
    body: v.string(),
  },
  returns: v.id("communications"),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ownContact(ctx, org._id, args.contactId);
    if (!contact) throw new Error("Contact not found");
    const body = args.body.trim();
    if (!body) throw new Error("Write the note first.");
    if (body.length > LOG_LIMITS.words) throw new Error(`Keep the note to ${LOG_LIMITS.words} characters.`);

    return await ctx.db.insert("communications", {
      organizationId: org._id,
      contactId: contact._id,
      channel: "note",
      direction: "outbound",
      body,
      createdAt: Date.now(),
    });
  },
});

// ─── Reading ────────────────────────────────────────────────────────

const channel = v.union(v.literal("email"), v.literal("sms"), v.literal("call"), v.literal("note"));
/** Shown at first, and the most the Timeline ever asks for. */
const ROWS_AT_FIRST = 20;
const ROWS_MAX = 100;
/** A search looks through this many of the newest. */
const SEARCHED_MAX = 200;
/** Stop reading here whatever the count: whole emails are read to show a line of each, and one query reads 16 MiB at most. */
const READ_MAX_CHARACTERS = 4_000_000;
const PREVIEW = 140;
/** How the website's contact form marks a message it keeps as a note (portalData.submitContactForm). */
const INQUIRY = /^\[Website inquiry\]:\s*/;

/** An email's words, without its markup. */
function wordsOf(html: string): string {
  return html
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** A message's own words on one line: an email without its markup, a website inquiry without its mark. */
function plainWords(row: Doc<"communications">): string {
  const body = row.body ?? "";
  const words = row.channel === "email" ? wordsOf(body) : row.channel === "note" && row.direction === "inbound" ? body.replace(INQUIRY, "") : body;
  return words.replace(/\s+/g, " ").trim();
}

/** The newest messages on a contact, all or one kind, up to `most` (and never more than a query may read). */
async function newest(ctx: QueryCtx, orgId: Id<"organizations">, contactId: Id<"contacts">, kind: Doc<"communications">["channel"] | undefined, most: number) {
  const inOrder =
    kind === undefined
      ? ctx.db.query("communications").withIndex("by_contactId_and_createdAt", (q) => q.eq("contactId", contactId))
      : ctx.db.query("communications").withIndex("by_contactId_and_channel_and_createdAt", (q) => q.eq("contactId", contactId).eq("channel", kind));
  const rows: Doc<"communications">[] = [];
  let characters = 0;
  for await (const row of inOrder.order("desc")) {
    if (rows.length >= most || characters >= READ_MAX_CHARACTERS) return { rows, more: true };
    characters += row.body?.length ?? 0;
    if (row.organizationId === orgId) rows.push(row);
  }
  return { rows, more: false };
}

/**
 * The contact's Timeline: calls, notes, emails and texts, newest first, each with a line of its words. The full text
 * is read when a row is opened (`message`). `search` looks through the newest 200. Nothing for a deleted contact or
 * another workspace's.
 */
export const timeline = query({
  args: {
    contactId: v.id("contacts"),
    channel: v.optional(channel),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  returns: v.object({
    rows: v.array(
      v.object({
        _id: v.id("communications"),
        kind: v.union(channel, v.literal("inquiry"), v.literal("newsletter")),
        inbound: v.boolean(),
        /** The address an email went to, when it was kept. */
        to: v.union(v.string(), v.null()),
        subject: v.union(v.string(), v.null()),
        preview: v.string(),
        /** There is more to read than the line shown. */
        opens: v.boolean(),
        /** What became of an email or text sent; null for everything else. */
        status: v.union(v.string(), v.null()),
        at: v.number(),
        /** This viewer may take this call back or change it (undoCall's and editCall's rule); false for anything else. */
        mayChange: v.boolean(),
      }),
    ),
    more: v.boolean(),
    /** How many of the newest a search looked through, and whether there are older ones it did not. */
    searched: v.union(v.object({ count: v.number(), older: v.boolean() }), v.null()),
  }),
  handler: async (ctx, args) => {
    const { org, identity } = await getAuthenticatedOrg(ctx);
    const contact = await ownContact(ctx, org._id, args.contactId);
    if (!contact) return { rows: [], more: false, searched: null };
    // Who may take a call back or change it, as undoCall and editCall decide it: someone who may edit, and it is theirs
    // or they are the owner.
    const member = await getOrgUser(ctx, org._id, identity.subject);
    const role = org.ownerId === identity.subject ? "owner" : member?.role;
    const mayChange = (row: Doc<"communications">) =>
      row.channel === "call" && role !== undefined && hasMinRole(role, "agent") && mayChangeCall(role, identity.subject, row);

    const asked = Math.floor(args.limit ?? ROWS_AT_FIRST);
    const limit = Number.isFinite(asked) ? Math.min(ROWS_MAX, Math.max(1, asked)) : ROWS_AT_FIRST;
    const term = args.search?.trim().replace(/\s+/g, " ").slice(0, 100).toLowerCase() ?? "";
    const read = await newest(ctx, org._id, contact._id, args.channel, term ? SEARCHED_MAX : limit);
    const found = term
      ? read.rows.filter((row) => `${row.subject ?? ""}\n${plainWords(row)}`.toLowerCase().includes(term))
      : read.rows;
    return {
      rows: found.slice(0, limit).map((row) => {
        const words = plainWords(row);
        const sent = row.direction === "outbound" && (row.channel === "email" || row.channel === "sms");
        return {
          _id: row._id,
          kind: row.newsletterId ? ("newsletter" as const) : row.channel === "note" && row.direction === "inbound" ? ("inquiry" as const) : row.channel,
          inbound: row.direction === "inbound",
          to: sent ? (row.toEmail ?? null) : null,
          subject: row.subject?.trim() || null,
          preview: words.length > PREVIEW ? `${words.slice(0, PREVIEW).trimEnd()}…` : words,
          opens: words.length > PREVIEW || (row.channel === "email" && words.length > 0) || /\n/.test(row.body?.trim() ?? ""),
          status: sent ? (row.status ?? null) : null,
          at: row.createdAt,
          mayChange: mayChange(row),
        };
      }),
      more: term ? found.length > limit : read.more,
      searched: term ? { count: read.rows.length, older: read.more } : null,
    };
  },
});

/** One message in full, when its row is opened. `html` is an email's markup, which the screen must clean before showing. */
export const message = query({
  args: { id: v.id("communications") },
  returns: v.union(v.object({ text: v.string(), html: v.boolean() }), v.null()),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const row = await ctx.db.get(args.id);
    if (!row || row.organizationId !== org._id || !(await ownContact(ctx, org._id, row.contactId))) return null;
    const body = row.body ?? "";
    const inquiry = row.channel === "note" && row.direction === "inbound";
    return { text: inquiry ? body.replace(INQUIRY, "") : body, html: row.channel === "email" };
  },
});

/** The contact page's "Recent notes": the newest three, in full. */
export const recentNotes = query({
  args: { contactId: v.id("contacts") },
  returns: v.array(v.object({ _id: v.id("communications"), body: v.string(), createdAt: v.number() })),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ownContact(ctx, org._id, args.contactId);
    if (!contact) return [];
    const { rows } = await newest(ctx, org._id, contact._id, "note", 3);
    return rows.map((row) => ({ _id: row._id, body: row.body ?? "", createdAt: row.createdAt }));
  },
});
