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

/**
 * Log a portal activity from the client side.
 * Called asynchronously so it doesn't slow down page loads.
 */
export const logPortalActivity = mutation({
  args: {
    activityType: activityTypeValidator,
    sessionId: v.optional(v.string()),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    try {
      const { contact, org } = await getAuthenticatedPortalClient(ctx);

      await ctx.db.insert("contactActivity", {
        organizationId: org._id,
        contactId: contact._id,
        activityType: args.activityType,
        timestamp: Date.now(),
        sessionId: args.sessionId,
        metadata: args.metadata,
      });
    } catch {
      // Silently fail if not authenticated — don't block the UI
    }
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
 * One event in words. `address` is the home as this workspace's own listing has it, never the text a visitor's
 * browser sent; without it the sentence says "a home".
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
      return "Scanned one of your QR codes";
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
