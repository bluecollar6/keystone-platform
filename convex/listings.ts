import { query, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getAuthenticatedPortalClient } from "./auth";
import { MOCK_LISTINGS } from "./mockListings";

// ─── Property type validator ─────────────────────────────────────────────────

const propertyTypeValidator = v.optional(
  v.union(
    v.literal("singleFamily"),
    v.literal("condo"),
    v.literal("townhome"),
    v.literal("multiFamily"),
    v.literal("land"),
    v.literal("other")
  )
);

const mlsStatusValidator = v.union(
  v.literal("active"),
  v.literal("pending"),
  v.literal("sold"),
  v.literal("withdrawn")
);

// ─── Dashboard queries (agent-side) ──────────────────────────────────────────

/**
 * List listings for the current org with optional filters.
 */
export const list = query({
  args: {
    status: v.optional(v.string()),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let listings = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    if (args.status) {
      listings = listings.filter((l) => l.mlsStatus === args.status);
    }

    if (args.search) {
      const term = args.search.toLowerCase();
      listings = listings.filter(
        (l) =>
          l.address.toLowerCase().includes(term) ||
          l.mlsId.toLowerCase().includes(term) ||
          (l.communityName?.toLowerCase().includes(term) ?? false)
      );
    }

    listings.sort((a, b) => b.lastSyncedAt - a.lastSyncedAt);
    return listings;
  },
});

/**
 * Get a single listing by ID (dashboard).
 */
export const get = query({
  args: { id: v.id("listings") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const listing = await ctx.db.get(args.id);
    if (!listing || listing.organizationId !== org._id) return null;
    return listing;
  },
});

// ─── Portal queries (client-side) ───────────────────────────────────────────

/**
 * Search listings for the portal. Accessible by portal clients.
 * Uses org context from the portal client's linked contact.
 */
export const portalSearch = query({
  args: {
    organizationId: v.optional(v.id("organizations")),
    minPrice: v.optional(v.number()),
    maxPrice: v.optional(v.number()),
    minBeds: v.optional(v.number()),
    minBaths: v.optional(v.number()),
    minSqft: v.optional(v.number()),
    maxSqft: v.optional(v.number()),
    propertyTypes: v.optional(v.array(v.string())),
    communities: v.optional(v.array(v.string())),
    zips: v.optional(v.array(v.string())),
    keywords: v.optional(v.string()),
    isNewConstruction: v.optional(v.boolean()),
    sort: v.optional(v.string()),
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Portal search can work without auth (public search page)
    // If organizationId is provided, use it; otherwise try to get from portal client
    let orgId = args.organizationId;

    if (!orgId) {
      try {
        const { org } = await getAuthenticatedPortalClient(ctx);
        orgId = org._id;
      } catch {
        // Public search — need an org ID
        return { listings: [], total: 0, page: 0, pageSize: 20 };
      }
    }

    if (!orgId) {
      return { listings: [], total: 0, page: 0, pageSize: 20 };
    }

    let listings = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", orgId))
      .collect();

    // Only show active listings in portal by default
    listings = listings.filter((l) => l.mlsStatus === "active");

    // Apply filters
    if (args.minPrice !== undefined) { const min = args.minPrice; listings = listings.filter((l) => l.price >= min); }
    if (args.maxPrice !== undefined) { const max = args.maxPrice; listings = listings.filter((l) => l.price <= max); }
    if (args.minBeds !== undefined) { const min = args.minBeds; listings = listings.filter((l) => (l.beds ?? 0) >= min); }
    if (args.minBaths !== undefined) { const min = args.minBaths; listings = listings.filter((l) => (l.baths ?? 0) >= min); }
    if (args.minSqft !== undefined) { const min = args.minSqft; listings = listings.filter((l) => (l.sqft ?? 0) >= min); }
    if (args.maxSqft !== undefined) { const max = args.maxSqft; listings = listings.filter((l) => (l.sqft ?? 0) <= max); }

    if (args.propertyTypes?.length) {
      const types = args.propertyTypes;
      listings = listings.filter((l) => l.propertyType && types.includes(l.propertyType));
    }
    if (args.communities?.length) {
      const communities = args.communities;
      listings = listings.filter((l) => {
        const name = l.communityName;
        return name && communities.some((c) => name.toLowerCase().includes(c.toLowerCase()));
      });
    }
    if (args.zips?.length) {
      const zips = args.zips;
      listings = listings.filter((l) => l.zip && zips.includes(l.zip));
    }
    if (args.keywords) {
      const kw = args.keywords.toLowerCase();
      listings = listings.filter(
        (l) =>
          (l.description?.toLowerCase().includes(kw) ?? false) ||
          l.address.toLowerCase().includes(kw) ||
          (l.communityName?.toLowerCase().includes(kw) ?? false)
      );
    }
    if (args.isNewConstruction !== undefined) {
      listings = listings.filter((l) => l.isNewConstruction === args.isNewConstruction);
    }

    // Sort
    const sort = args.sort ?? "newest";
    switch (sort) {
      case "price_asc":
        listings.sort((a, b) => a.price - b.price);
        break;
      case "price_desc":
        listings.sort((a, b) => b.price - a.price);
        break;
      case "sqft":
        listings.sort((a, b) => (b.sqft ?? 0) - (a.sqft ?? 0));
        break;
      case "newest":
      default:
        listings.sort((a, b) => b.lastSyncedAt - a.lastSyncedAt);
        break;
    }

    const total = listings.length;
    const pageSize = args.pageSize ?? 20;
    const page = args.page ?? 0;
    const paginated = listings.slice(page * pageSize, (page + 1) * pageSize);

    return { listings: paginated, total, page, pageSize };
  },
});

/**
 * Get a single listing for portal display (public).
 */
export const portalGet = query({
  args: { id: v.id("listings"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get(args.id);
    if (!listing || listing.organizationId !== args.organizationId) return null;
    return listing;
  },
});

/**
 * Get similar listings based on a listing's attributes.
 */
export const getSimilar = query({
  args: { id: v.id("listings"), limit: v.optional(v.number()), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get(args.id);
    if (!listing || listing.organizationId !== args.organizationId) return [];

    const allListings = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", listing.organizationId))
      .collect();

    const similar = allListings
      .filter((l) => l._id !== listing._id && l.mlsStatus === "active")
      .map((l) => {
        let score = 0;
        // Same property type
        if (l.propertyType === listing.propertyType) score += 3;
        // Similar price (within 30%)
        const priceDiff = Math.abs(l.price - listing.price) / listing.price;
        if (priceDiff < 0.3) score += 2;
        // Same community
        if (l.communityName && l.communityName === listing.communityName) score += 2;
        // Same city
        if (l.city === listing.city) score += 1;
        // Similar beds
        if (l.beds && listing.beds && Math.abs(l.beds - listing.beds) <= 1) score += 1;
        return { listing: l, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, args.limit ?? 4)
      .map((s) => s.listing);

    return similar;
  },
});

/**
 * Get distinct community names for filter dropdowns.
 */
export const getCommunities = query({
  args: { organizationId: v.optional(v.id("organizations")) },
  handler: async (ctx, args) => {
    let orgId = args.organizationId;
    if (!orgId) {
      try {
        const { org } = await getAuthenticatedPortalClient(ctx);
        orgId = org._id;
      } catch {
        return [];
      }
    }

    if (!orgId) {
      return [];
    }

    const listings = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", orgId))
      .collect();

    const communities = [...new Set(listings.map((l) => l.communityName).filter(Boolean))] as string[];
    return communities.sort();
  },
});

// ─── Sync mutations (called by cron / actions) ──────────────────────────────

/**
 * Seed mock listings for an organization.
 * Called during initial sync when using mock MLS data.
 */
export const seedMockListings = internalMutation({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    // Check if org already has listings
    const existing = await ctx.db
      .query("listings")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", args.organizationId))
      .first();

    if (existing) return { seeded: 0, message: "Listings already exist for this org" };

    const now = Date.now();
    let count = 0;

    for (const mock of MOCK_LISTINGS) {
      await ctx.db.insert("listings", {
        organizationId: args.organizationId,
        mlsId: mock.mlsId,
        address: mock.address,
        city: mock.city,
        state: mock.state,
        zip: mock.zip,
        price: mock.price,
        beds: mock.beds,
        baths: mock.baths,
        sqft: mock.sqft,
        propertyType: mock.propertyType,
        description: mock.description,
        photoUrls: mock.photoUrls,
        latitude: mock.latitude,
        longitude: mock.longitude,
        mlsStatus: mock.mlsStatus,
        openHouses: mock.openHouses,
        isNewConstruction: mock.isNewConstruction,
        yearBuilt: mock.yearBuilt,
        lotSize: mock.lotSize,
        communityName: mock.communityName,
        rawData: mock,
        lastSyncedAt: now,
      });
      count++;
    }

    return { seeded: count, message: `Seeded ${count} mock listings` };
  },
});

/**
 * Upsert a listing during sync.
 */
export const upsertListing = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    mlsId: v.string(),
    address: v.string(),
    city: v.optional(v.string()),
    state: v.optional(v.string()),
    zip: v.optional(v.string()),
    price: v.number(),
    beds: v.optional(v.number()),
    baths: v.optional(v.number()),
    sqft: v.optional(v.number()),
    propertyType: propertyTypeValidator,
    description: v.optional(v.string()),
    photoUrls: v.optional(v.array(v.string())),
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    mlsStatus: mlsStatusValidator,
    openHouses: v.optional(
      v.array(v.object({ date: v.string(), startTime: v.string(), endTime: v.string() }))
    ),
    isNewConstruction: v.optional(v.boolean()),
    yearBuilt: v.optional(v.number()),
    lotSize: v.optional(v.number()),
    communityName: v.optional(v.string()),
    rawData: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("listings")
      .withIndex("by_organizationId_mlsId", (q) => q.eq("organizationId", args.organizationId).eq("mlsId", args.mlsId))
      .first();

    if (existing) {
      const { mlsId: _mlsId, organizationId: _orgId, ...updates } = args;
      await ctx.db.patch(existing._id, { ...updates, lastSyncedAt: Date.now() });
      return existing._id;
    }

    return await ctx.db.insert("listings", {
      ...args,
      lastSyncedAt: Date.now(),
    });
  },
});
