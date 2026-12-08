import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getAuthenticatedPortalClient } from "./auth";
import { publicListing } from "./lib/publicListing";

// ─── Portal client mutations ─────────────────────────────────────────────────

/**
 * Toggle favorite on a listing. Returns the new favorite status.
 */
export const toggle = mutation({
  args: { listingId: v.id("listings") },
  handler: async (ctx, args) => {
    const { contact, org } = await getAuthenticatedPortalClient(ctx);

    // Verify listing exists and belongs to this org
    const listing = await ctx.db.get(args.listingId);
    if (!listing || listing.organizationId !== org._id) {
      throw new Error("Listing not found");
    }

    // Check if already favorited
    const existing = await ctx.db
      .query("favorites")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .collect();

    const favorite = existing.find((f) => f.listingId === args.listingId);

    if (favorite) {
      await ctx.db.delete(favorite._id);
      return { favorited: false };
    }

    await ctx.db.insert("favorites", {
      organizationId: org._id,
      contactId: contact._id,
      listingId: args.listingId,
      createdAt: Date.now(),
    });

    return { favorited: true };
  },
});

/**
 * List all favorites for the authenticated portal client, with listing data.
 */
export const listByClient = query({
  args: {},
  handler: async (ctx) => {
    const { contact } = await getAuthenticatedPortalClient(ctx);

    const favorites = await ctx.db
      .query("favorites")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .collect();

    // Enrich with listing data: never the full MLS record (lib/publicListing).
    const enriched = await Promise.all(
      favorites.map(async (fav) => {
        const listing = await ctx.db.get(fav.listingId);
        return { ...fav, listing: listing ? publicListing(listing) : null };
      })
    );

    return enriched
      .filter((f) => f.listing !== null)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Check if a listing is favorited by the current portal client.
 */
export const isFavorited = query({
  args: { listingId: v.id("listings") },
  handler: async (ctx, args) => {
    try {
      const { contact } = await getAuthenticatedPortalClient(ctx);

      const favorites = await ctx.db
        .query("favorites")
        .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
        .collect();

      return favorites.some((f) => f.listingId === args.listingId);
    } catch {
      // Not authenticated — not favorited
      return false;
    }
  },
});

// ─── Dashboard queries (agent-side) ──────────────────────────────────────────

/**
 * List favorites for a specific contact (agent view).
 */
export const listByContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const favorites = await ctx.db
      .query("favorites")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();

    const orgFavorites = favorites.filter((f) => f.organizationId === org._id);

    const enriched = await Promise.all(
      orgFavorites.map(async (fav) => {
        const listing = await ctx.db.get(fav.listingId);
        return { ...fav, listing };
      })
    );

    return enriched.filter((f) => f.listing !== null);
  },
});
