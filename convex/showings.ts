import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getAuthenticatedPortalClient, getWritableOrg } from "./auth";
import { publicListing } from "./lib/publicListing";

const statusValidator = v.union(
  v.literal("pending"),
  v.literal("confirmed"),
  v.literal("completed"),
  v.literal("canceled")
);

// ─── Portal client mutations ─────────────────────────────────────────────────

/**
 * Request a showing for a listing (portal client).
 */
export const request = mutation({
  args: {
    listingId: v.id("listings"),
    preferredDateTime: v.number(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { contact, org } = await getAuthenticatedPortalClient(ctx);

    // Verify listing exists and belongs to this org
    const listing = await ctx.db.get(args.listingId);
    if (!listing || listing.organizationId !== org._id) {
      throw new Error("Listing not found");
    }

    const showingId = await ctx.db.insert("showingRequests", {
      organizationId: org._id,
      contactId: contact._id,
      listingId: args.listingId,
      preferredDateTime: args.preferredDateTime,
      notes: args.notes,
      status: "pending",
      createdAt: Date.now(),
    });

    // TODO: Send notification email to agent
    // TODO: Send confirmation email to client

    // Create an alert for the agent
    await ctx.db.insert("alerts", {
      organizationId: org._id,
      contactId: contact._id,
      type: "activity",
      message: `Showing request from ${contact.primaryName} for ${listing.address}`,
      isRead: false,
      createdAt: Date.now(),
    });

    return showingId;
  },
});

/**
 * List showings for the authenticated portal client.
 */
export const listByClient = query({
  args: {},
  handler: async (ctx) => {
    const { contact } = await getAuthenticatedPortalClient(ctx);

    const showings = await ctx.db
      .query("showingRequests")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .collect();

    // Never the full MLS record (lib/publicListing).
    const enriched = await Promise.all(
      showings.map(async (s) => {
        const listing = await ctx.db.get(s.listingId);
        return { ...s, listing: listing ? publicListing(listing) : null };
      })
    );

    return enriched.sort((a, b) => b.createdAt - a.createdAt);
  },
});

// ─── Dashboard mutations (agent-side) ────────────────────────────────────────

/**
 * Update showing status (confirm, cancel, complete).
 */
export const updateStatus = mutation({
  args: {
    id: v.id("showingRequests"),
    status: statusValidator,
    agentResponse: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const showing = await ctx.db.get(args.id);
    if (!showing || showing.organizationId !== org._id) {
      throw new Error("Showing request not found");
    }

    await ctx.db.patch(args.id, {
      status: args.status,
      agentResponse: args.agentResponse,
    });

    // TODO: Send status update email to client
  },
});

/**
 * List all showings for the org with optional status filter.
 */
export const listByOrg = query({
  args: {
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let showings = await ctx.db
      .query("showingRequests")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    if (args.status) {
      showings = showings.filter((s) => s.status === args.status);
    }

    // Enrich with contact and listing data
    const enriched = await Promise.all(
      showings.map(async (s) => {
        const [contact, listing] = await Promise.all([
          ctx.db.get(s.contactId),
          ctx.db.get(s.listingId),
        ]);
        return { ...s, contact, listing };
      })
    );

    return enriched.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * List showings for a specific contact (agent view).
 */
export const listByContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const showings = await ctx.db
      .query("showingRequests")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();

    const orgShowings = showings.filter((s) => s.organizationId === org._id);

    const enriched = await Promise.all(
      orgShowings.map(async (s) => {
        const listing = await ctx.db.get(s.listingId);
        return { ...s, listing };
      })
    );

    return enriched.sort((a, b) => b.createdAt - a.createdAt);
  },
});
