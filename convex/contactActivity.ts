import { query, mutation, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getAuthenticatedPortalClient } from "./auth";

const activityTypeValidator = v.union(
  v.literal("listing_view"),
  v.literal("search"),
  v.literal("favorite"),
  v.literal("showing_request"),
  v.literal("page_view"),
  v.literal("email_open"),
  v.literal("email_click"),
  v.literal("open_house_visit"),
  v.literal("qr_scan")
);

// ─── Portal client mutations (activity logging) ─────────────────────────────

/** The kinds a visitor's own browser may report. Scans, sign-ins and opened emails are written by the server alone. */
const portalActivityType = v.union(
  v.literal("listing_view"),
  v.literal("search"),
  v.literal("favorite"),
  v.literal("showing_request"),
  v.literal("page_view"),
);

/** What the search page sends with a search (src/app/(portal)/portal/search). */
const searchCriteria = v.object({
  minPrice: v.optional(v.number()),
  maxPrice: v.optional(v.number()),
  minBeds: v.optional(v.number()),
  minBaths: v.optional(v.number()),
  minSqft: v.optional(v.number()),
  maxSqft: v.optional(v.number()),
  propertyTypes: v.optional(v.array(v.string())),
  keywords: v.optional(v.string()),
  isNewConstruction: v.optional(v.boolean()),
  sort: v.optional(v.string()),
  page: v.optional(v.number()),
  pageSize: v.optional(v.number()),
});

const KEYWORDS_MAX = 200;
const SHORT_MAX = 60;
const TYPES_MAX = 20;

/**
 * Log what a signed-in visitor did on the website, from their browser. Anyone signed in can call this with anything,
 * so only the website's own kinds and typed, short fields are taken, and a home's address and price are read from
 * this workspace's own listing: nothing here lets a visitor write words the agent reads.
 */
export const logPortalActivity = mutation({
  args: {
    activityType: portalActivityType,
    metadata: v.optional(
      v.object({
        listingId: v.optional(v.id("listings")),
        action: v.optional(v.union(v.literal("add"), v.literal("remove"))),
        requestedDate: v.optional(v.string()),
        criteria: v.optional(searchCriteria),
        resultCount: v.optional(v.number()),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const client = await getAuthenticatedPortalClient(ctx).catch(() => null);
    if (!client) return null; // Not signed in: nothing to log, and the page goes on.
    const { contact, org } = client;

    const sent = args.metadata ?? {};
    let metadata: Record<string, unknown> | undefined;
    if (args.activityType === "search") {
      const { criteria, resultCount } = sent;
      if (
        (criteria?.keywords?.length ?? 0) > KEYWORDS_MAX ||
        (criteria?.sort?.length ?? 0) > SHORT_MAX ||
        (criteria?.propertyTypes?.length ?? 0) > TYPES_MAX ||
        criteria?.propertyTypes?.some((type) => type.length > SHORT_MAX)
      ) {
        throw new Error("Search details are too long");
      }
      metadata = { criteria, resultCount };
    } else if (args.activityType !== "page_view") {
      const listing = sent.listingId ? await ctx.db.get(sent.listingId) : null;
      if (!listing || listing.organizationId !== org._id) throw new Error("Listing not found");
      const home = { listingId: listing._id, address: listing.address };
      if (args.activityType === "listing_view") metadata = { ...home, price: listing.price };
      else if (args.activityType === "favorite") metadata = { ...home, action: sent.action ?? "add" };
      else {
        if (sent.requestedDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(sent.requestedDate)) throw new Error("Invalid date");
        metadata = { ...home, requestedDate: sent.requestedDate };
      }
    }

    await ctx.db.insert("contactActivity", {
      organizationId: org._id,
      contactId: contact._id,
      activityType: args.activityType,
      timestamp: Date.now(),
      metadata,
    });
    return null;
  },
});

// ─── Internal mutations (for server-side logging) ────────────────────────────

/**
 * Log activity from server-side (crons, webhooks, etc).
 */
export const logActivity = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    activityType: activityTypeValidator,
    sessionId: v.optional(v.string()),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("contactActivity", {
      organizationId: args.organizationId,
      contactId: args.contactId,
      activityType: args.activityType,
      timestamp: Date.now(),
      sessionId: args.sessionId,
      metadata: args.metadata,
    });
  },
});

// ─── Dashboard queries (agent-side) ──────────────────────────────────────────

/**
 * The kinds the contact page's Activity shows. Opened emails and clicked links are left out (each email's own status
 * on the Timeline says it), and so are visits typed in from a paper sign-in sheet (the page's Open houses list says
 * them, from the real list of visitors).
 */
const SHOWN_KINDS = ["listing_view", "favorite", "showing_request", "search", "page_view", "qr_scan", "open_house_visit"] as const;
type ShownKind = (typeof SHOWN_KINDS)[number];

/** Shown at first, and the most the page ever asks for. */
const ACTIVITY_AT_FIRST = 20;
const ACTIVITY_MAX = 100;

/**
 * One event in words, never a visitor's own. `address` is the home as this workspace's own listing has it, and without
 * it the sentence says "a home". An open house's is the one kept at the sign-in, which the server took from the sign-in
 * link's own listing (http.ts, /public/open-house); no browser can write that kind (logPortalActivity).
 */
function activityWords(kind: ShownKind, address: string | null, removed: boolean): string {
  const home = address ?? "a home";
  switch (kind) {
    case "listing_view":
      return `Looked at ${home}`;
    case "favorite":
      return removed ? `Removed ${home} from saved homes` : `Saved ${home}`;
    case "showing_request":
      return `Asked to see ${home}`;
    case "search":
      return "Searched homes on your website";
    case "page_view":
      return "Opened a page on your website";
    case "qr_scan":
      // Anyone can scan it: the code is linked to this person, the scan is not known to be theirs.
      return "The QR code linked to this person was scanned";
    case "open_house_visit":
      return address ? `Signed in online at your open house at ${address}` : "Signed in online at your open house";
  }
}

/** One thing the visitor's browser or a form sent with an event, when it is text. */
const textIn = (metadata: unknown, key: string): string | null => {
  const value = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/**
 * What a contact did on the website and at QR codes and online sign-ins, newest first by when it happened, as
 * finished sentences. The stored details (a session id, whatever a browser sent) never leave the server. Nothing for
 * a deleted contact or another workspace's. `limit` is how many to show, from 1 to 100.
 */
export const listByContact = query({
  args: {
    contactId: v.id("contacts"),
    limit: v.optional(v.number()),
  },
  returns: v.object({
    items: v.array(v.object({ _id: v.id("contactActivity"), at: v.number(), text: v.string() })),
    /** There are older ones than these. */
    more: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) return { items: [], more: false };

    const asked = Math.floor(args.limit ?? ACTIVITY_AT_FIRST);
    const limit = Number.isFinite(asked) ? Math.min(ACTIVITY_MAX, Math.max(1, asked)) : ACTIVITY_AT_FIRST;
    // The newest of each kind, then the newest of those: a much-opened email can never crowd the rest out.
    const perKind = await Promise.all(
      SHOWN_KINDS.map(async (kind) =>
        (
          await ctx.db
            .query("contactActivity")
            .withIndex("by_contactId_and_activityType_and_timestamp", (q) => q.eq("contactId", contact._id).eq("activityType", kind))
            .order("desc")
            .take(limit + 1)
        ).map((row) => ({ kind, row })),
      ),
    );
    const newest = perKind
      .flat()
      .filter(({ row }) => row.organizationId === org._id)
      .sort((a, b) => b.row.timestamp - a.row.timestamp || b.row._creationTime - a.row._creationTime);

    const items = [];
    for (const { kind, row } of newest.slice(0, limit)) {
      let address: string | null = null;
      if (kind === "open_house_visit") address = textIn(row.metadata, "propertyAddress")?.slice(0, 120) ?? null;
      else {
        const listingId = ctx.db.normalizeId("listings", textIn(row.metadata, "listingId") ?? "");
        const listing = listingId ? await ctx.db.get(listingId) : null;
        if (listing && listing.organizationId === org._id) address = listing.address;
      }
      items.push({
        _id: row._id,
        at: row.timestamp,
        text: activityWords(kind, address, textIn(row.metadata, "action") === "remove"),
      });
    }
    return { items, more: newest.length > limit };
  },
});

/**
 * Get activity for a contact within a time window (for scoring).
 */
export const getRecentByContact = internalQuery({
  args: {
    contactId: v.id("contacts"),
    since: v.number(),
  },
  handler: async (ctx, args) => {
    const activities = await ctx.db
      .query("contactActivity")
      .withIndex("by_contactId_timestamp", (q) =>
        q.eq("contactId", args.contactId).gte("timestamp", args.since)
      )
      .collect();

    return activities;
  },
});
