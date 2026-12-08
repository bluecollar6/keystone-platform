import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
import { type Id } from "../_generated/dataModel";

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Insert a listing directly into the DB for testing.
 */
async function insertListing(
  t: ReturnType<typeof createTestConvex>,
  orgId: Id<"organizations">,
  overrides: Partial<{
    mlsId: string;
    address: string;
    price: number;
    beds: number;
    baths: number;
    sqft: number;
    propertyType: "singleFamily" | "condo" | "townhome" | "land";
    mlsStatus: "active" | "pending" | "sold" | "withdrawn";
    communityName: string;
  }> = {}
): Promise<Id<"listings">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("listings", {
      organizationId: orgId,
      mlsId: overrides.mlsId ?? `MLS-${Math.random().toString(36).slice(2, 8)}`,
      address: overrides.address ?? "123 Test St",
      price: overrides.price ?? 500000,
      beds: overrides.beds ?? 3,
      baths: overrides.baths ?? 2,
      sqft: overrides.sqft ?? 2000,
      propertyType: overrides.propertyType ?? "singleFamily",
      mlsStatus: overrides.mlsStatus ?? "active",
      communityName: overrides.communityName,
      lastSyncedAt: Date.now(),
    });
  });
}

/**
 * Insert a portal-linked contact and return its ID.
 * The contact's primaryEmail must match the identity email for portal auth.
 */
async function createPortalContact(
  t: ReturnType<typeof createTestConvex>,
  orgId: Id<"organizations">,
  email: string,
  name?: string
): Promise<Id<"contacts">> {
  // tokenIdentifier in convex-test is "issuer|subject"
  const tokenIdentifier = `https://clerk.test|portal_${email}`;
  return await t.run(async (ctx) => {
    return await ctx.db.insert("contacts", {
      organizationId: orgId,
      primaryName: name ?? "Portal User",
      primaryEmail: email,
      portalLinked: true,
      portalClerkUserId: tokenIdentifier,
      source: "website",
      createdAt: Date.now(),
    });
  });
}

/**
 * Build a portal identity. Portal clients authenticate via Clerk but
 * getAuthenticatedPortalClient matches by email + portalLinked.
 */
function makePortalIdentity(email: string, userId?: string) {
  return {
    subject: userId ?? `portal_${email}`,
    issuer: "https://clerk.test",
    email,
    name: "Portal User",
  };
}

// ─── listings.list ─────────────────────────────────────────────────────────

describe("listings:list", () => {
  it("returns listings for the authenticated org", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_l", subdomain: "listing-org" });
    const asOrg = t.withIdentity(makeIdentity("org_l"));

    await insertListing(t, orgId, { mlsId: "L1", address: "100 Main St" });
    await insertListing(t, orgId, { mlsId: "L2", address: "200 Oak Ave" });

    const listings = await asOrg.query(api.listings.list, {});
    expect(listings).toHaveLength(2);
  });

  it("filters by status", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_ls", subdomain: "listing-status" });
    const asOrg = t.withIdentity(makeIdentity("org_ls"));

    await insertListing(t, orgId, { mlsId: "LS1", mlsStatus: "active" });
    await insertListing(t, orgId, { mlsId: "LS2", mlsStatus: "pending" });
    await insertListing(t, orgId, { mlsId: "LS3", mlsStatus: "sold" });

    const active = await asOrg.query(api.listings.list, { status: "active" });
    expect(active).toHaveLength(1);
    expect(active[0].mlsStatus).toBe("active");
  });

  it("filters by search term (address)", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_lsrch", subdomain: "listing-search" });
    const asOrg = t.withIdentity(makeIdentity("org_lsrch"));

    await insertListing(t, orgId, { mlsId: "LSR1", address: "456 Palm Blvd" });
    await insertListing(t, orgId, { mlsId: "LSR2", address: "789 Elm St" });

    const results = await asOrg.query(api.listings.list, { search: "Palm" });
    expect(results).toHaveLength(1);
    expect(results[0].address).toBe("456 Palm Blvd");
  });
});

// ─── listings.portalSearch with filters ────────────────────────────────────

describe("listings:portalSearch", () => {
  it("filters by price range, beds, and baths", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_ps", subdomain: "portal-search" });

    await insertListing(t, orgId, { mlsId: "PS1", price: 300000, beds: 2, baths: 1, mlsStatus: "active" });
    await insertListing(t, orgId, { mlsId: "PS2", price: 600000, beds: 4, baths: 3, mlsStatus: "active" });
    await insertListing(t, orgId, { mlsId: "PS3", price: 900000, beds: 5, baths: 4, mlsStatus: "active" });

    // Internal now (the public way in is POST /public/search); the workspace is passed directly
    const results = await t.query(internal.listings.portalSearch, {
      organizationId: orgId,
      minPrice: 500000,
      maxPrice: 700000,
    });
    expect(results.listings).toHaveLength(1);
    expect(results.listings[0].price).toBe(600000);

    const byBeds = await t.query(internal.listings.portalSearch, {
      organizationId: orgId,
      minBeds: 4,
    });
    expect(byBeds.listings).toHaveLength(2);

    const byBaths = await t.query(internal.listings.portalSearch, {
      organizationId: orgId,
      minBaths: 3,
    });
    expect(byBaths.listings).toHaveLength(2);
  });

  it("filters by property type", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_pt", subdomain: "portal-type" });

    await insertListing(t, orgId, { mlsId: "PT1", propertyType: "condo", mlsStatus: "active" });
    await insertListing(t, orgId, { mlsId: "PT2", propertyType: "land", mlsStatus: "active" });
    await insertListing(t, orgId, { mlsId: "PT3", propertyType: "singleFamily", mlsStatus: "active" });

    const results = await t.query(internal.listings.portalSearch, {
      organizationId: orgId,
      propertyTypes: ["condo", "land"],
    });
    expect(results.listings).toHaveLength(2);
  });

  it("excludes non-active listings from portal search", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_pna", subdomain: "portal-nonactive" });

    await insertListing(t, orgId, { mlsId: "PNA1", mlsStatus: "active" });
    await insertListing(t, orgId, { mlsId: "PNA2", mlsStatus: "pending" });
    await insertListing(t, orgId, { mlsId: "PNA3", mlsStatus: "sold" });

    const results = await t.query(internal.listings.portalSearch, {
      organizationId: orgId,
    });
    expect(results.listings).toHaveLength(1);
    expect(results.listings[0].mlsStatus).toBe("active");
  });
});

// ─── listings.get ──────────────────────────────────────────────────────────

describe("listings:get", () => {
  it("returns a single listing by ID for the org", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_lg", subdomain: "listing-get" });
    const asOrg = t.withIdentity(makeIdentity("org_lg"));

    const listingId = await insertListing(t, orgId, {
      mlsId: "LG1",
      address: "555 Beach Rd",
      price: 750000,
    });

    const listing = await asOrg.query(api.listings.get, { id: listingId });
    expect(listing).not.toBeNull();
    expect(listing!.address).toBe("555 Beach Rd");
    expect(listing!.price).toBe(750000);
  });

  it("returns null for a listing from another org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_lga", subdomain: "get-org-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_lgb", subdomain: "get-org-b" });
    const asOrgA = t.withIdentity(makeIdentity("org_lga"));

    const listingId = await insertListing(t, orgBId, { mlsId: "LGB1" });
    const result = await asOrgA.query(api.listings.get, { id: listingId });
    expect(result).toBeNull();
  });
});

// ─── favorites.toggle and listByContact ────────────────────────────────────

describe("favorites:toggle and listByContact", () => {
  it("adds and then removes a favorite via toggle", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_fav", subdomain: "fav-org" });
    const contactId = await createPortalContact(t, orgId, "favuser@example.com");
    const listingId = await insertListing(t, orgId, { mlsId: "FAV1" });

    const asPortal = t.withIdentity(makePortalIdentity("favuser@example.com"));

    // Toggle on
    const result1 = await asPortal.mutation(api.favorites.toggle, {
      listingId,
    });
    expect(result1.favorited).toBe(true);

    // Toggle off
    const result2 = await asPortal.mutation(api.favorites.toggle, {
      listingId,
    });
    expect(result2.favorited).toBe(false);
  });

  it("listByContact returns favorites for a contact (agent view)", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_flc", subdomain: "fav-list" });
    const contactId = await createPortalContact(t, orgId, "favlist@example.com");
    const listing1 = await insertListing(t, orgId, { mlsId: "FLC1" });
    const listing2 = await insertListing(t, orgId, { mlsId: "FLC2" });

    const asPortal = t.withIdentity(makePortalIdentity("favlist@example.com"));
    await asPortal.mutation(api.favorites.toggle, { listingId: listing1 });
    await asPortal.mutation(api.favorites.toggle, { listingId: listing2 });

    const asOrg = t.withIdentity(makeIdentity("org_flc"));
    const favorites = await asOrg.query(api.favorites.listByContact, {
      contactId,
    });
    expect(favorites).toHaveLength(2);
  });
});

// ─── showings.request and updateStatus ─────────────────────────────────────

describe("showings:request and updateStatus", () => {
  it("creates a showing request", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_sh", subdomain: "show-org" });
    const contactId = await createPortalContact(t, orgId, "showuser@example.com");
    const listingId = await insertListing(t, orgId, { mlsId: "SH1" });

    const asPortal = t.withIdentity(makePortalIdentity("showuser@example.com"));

    const showingId = await asPortal.mutation(api.showings.request, {
      listingId,
      preferredDateTime: Date.now() + 86400000,
      notes: "Morning preferred",
    });
    expect(showingId).toBeDefined();

    // Verify via agent-side list
    const asOrg = t.withIdentity(makeIdentity("org_sh"));
    const showings = await asOrg.query(api.showings.listByOrg, {});
    expect(showings).toHaveLength(1);
    expect(showings[0].status).toBe("pending");
    expect(showings[0].notes).toBe("Morning preferred");
  });

  it("transitions status correctly (pending -> confirmed -> completed)", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_shs", subdomain: "show-status" });
    const contactId = await createPortalContact(t, orgId, "status@example.com");
    const listingId = await insertListing(t, orgId, { mlsId: "SHS1" });

    const asPortal = t.withIdentity(makePortalIdentity("status@example.com"));
    const showingId = await asPortal.mutation(api.showings.request, {
      listingId,
      preferredDateTime: Date.now() + 86400000,
    });

    const asOrg = t.withIdentity(makeIdentity("org_shs"));

    await asOrg.mutation(api.showings.updateStatus, {
      id: showingId,
      status: "confirmed",
      agentResponse: "See you at 2pm",
    });

    let showings = await asOrg.query(api.showings.listByOrg, {});
    expect(showings[0].status).toBe("confirmed");
    expect(showings[0].agentResponse).toBe("See you at 2pm");

    await asOrg.mutation(api.showings.updateStatus, {
      id: showingId,
      status: "completed",
    });

    showings = await asOrg.query(api.showings.listByOrg, {});
    expect(showings[0].status).toBe("completed");
  });
});

// ─── contactActivity ───────────────────────────────────────────────────────

describe("contactActivity:log and listByContact", () => {
  it("logs activity via internal mutation and retrieves it", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_ca", subdomain: "activity-org" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Active User",
      primaryEmail: "active@example.com",
    });

    // Use internal mutation to log activity (server-side style)
    await t.run(async (ctx) => {
      await ctx.db.insert("contactActivity", {
        organizationId: orgId,
        contactId,
        activityType: "listing_view",
        timestamp: Date.now(),
        metadata: { listingId: "test-listing" },
      });
      await ctx.db.insert("contactActivity", {
        organizationId: orgId,
        contactId,
        activityType: "search",
        timestamp: Date.now(),
      });
    });

    const asOrg = t.withIdentity(makeIdentity("org_ca"));
    const activities = await asOrg.query(api.contactActivity.listByContact, {
      contactId,
    });
    expect(activities).toHaveLength(2);
  });

  it("returns activities in descending order", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_cao", subdomain: "activity-order" });
    const contactId = await createTestContact(t, orgId, {
      primaryName: "Order User",
      primaryEmail: "order@example.com",
    });

    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("contactActivity", {
        organizationId: orgId,
        contactId,
        activityType: "page_view",
        timestamp: now - 10000,
      });
      await ctx.db.insert("contactActivity", {
        organizationId: orgId,
        contactId,
        activityType: "favorite",
        timestamp: now,
      });
    });

    const asOrg = t.withIdentity(makeIdentity("org_cao"));
    const activities = await asOrg.query(api.contactActivity.listByContact, {
      contactId,
    });
    expect(activities).toHaveLength(2);
    // Desc order: newest first
    expect(activities[0].activityType).toBe("favorite");
    expect(activities[1].activityType).toBe("page_view");
  });
});

// ─── searches CRUD ─────────────────────────────────────────────────────────

describe("searches:create, update, remove", () => {
  it("creates a saved search", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_ss", subdomain: "search-org" });
    const contactId = await createPortalContact(t, orgId, "searcher@example.com");

    const asPortal = t.withIdentity(makePortalIdentity("searcher@example.com"));

    const searchId = await asPortal.mutation(api.searches.create, {
      name: "Naples Condos",
      criteria: { minPrice: 200000, maxPrice: 500000, propertyTypes: ["condo"] },
      alertFrequency: "daily",
    });
    expect(searchId).toBeDefined();

    const searches = await asPortal.query(api.searches.listByClient, {});
    expect(searches).toHaveLength(1);
    expect(searches[0].name).toBe("Naples Condos");
    expect(searches[0].criteria.propertyTypes).toEqual(["condo"]);
  });

  it("updates a saved search", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_su", subdomain: "search-update" });
    await createPortalContact(t, orgId, "updater@example.com");

    const asPortal = t.withIdentity(makePortalIdentity("updater@example.com"));

    const searchId = await asPortal.mutation(api.searches.create, {
      name: "Old Search",
      criteria: { minPrice: 100000 },
      alertFrequency: "weekly",
    });

    await asPortal.mutation(api.searches.update, {
      id: searchId,
      name: "Updated Search",
      alertFrequency: "instant",
    });

    const searches = await asPortal.query(api.searches.listByClient, {});
    expect(searches[0].name).toBe("Updated Search");
    expect(searches[0].alertFrequency).toBe("instant");
  });

  it("removes a saved search", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_sr", subdomain: "search-remove" });
    await createPortalContact(t, orgId, "remover@example.com");

    const asPortal = t.withIdentity(makePortalIdentity("remover@example.com"));

    const searchId = await asPortal.mutation(api.searches.create, {
      name: "To Delete",
      criteria: {},
      alertFrequency: "daily",
    });

    await asPortal.mutation(api.searches.remove, { id: searchId });

    const searches = await asPortal.query(api.searches.listByClient, {});
    expect(searches).toHaveLength(0);
  });
});

// ─── Multi-tenant isolation ────────────────────────────────────────────────

describe("phase5:multi-tenant isolation", () => {
  it("Org A cannot see Org B's listings", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, { clerkOrgId: "org_ia", subdomain: "iso-list-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_ib", subdomain: "iso-list-b" });

    await insertListing(t, orgAId, { mlsId: "IA1", address: "Org A Listing" });
    await insertListing(t, orgBId, { mlsId: "IB1", address: "Org B Listing" });

    const asOrgA = t.withIdentity(makeIdentity("org_ia"));
    const asOrgB = t.withIdentity(makeIdentity("org_ib"));

    const aListings = await asOrgA.query(api.listings.list, {});
    expect(aListings).toHaveLength(1);
    expect(aListings[0].address).toBe("Org A Listing");

    const bListings = await asOrgB.query(api.listings.list, {});
    expect(bListings).toHaveLength(1);
    expect(bListings[0].address).toBe("Org B Listing");
  });

  it("Org A cannot get Org B's listing by ID", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_iga", subdomain: "iso-get-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_igb", subdomain: "iso-get-b" });

    const listingId = await insertListing(t, orgBId, { mlsId: "IGB1" });

    const asOrgA = t.withIdentity(makeIdentity("org_iga"));
    const result = await asOrgA.query(api.listings.get, { id: listingId });
    expect(result).toBeNull();
  });

  it("Org A agent cannot see Org B's showings", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, { clerkOrgId: "org_isa", subdomain: "iso-show-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_isb", subdomain: "iso-show-b" });

    const contactB = await createPortalContact(t, orgBId, "showb@example.com");
    const listingB = await insertListing(t, orgBId, { mlsId: "ISB1" });

    const asPortalB = t.withIdentity(makePortalIdentity("showb@example.com"));
    await asPortalB.mutation(api.showings.request, {
      listingId: listingB,
      preferredDateTime: Date.now() + 86400000,
    });

    const asOrgA = t.withIdentity(makeIdentity("org_isa"));
    const showings = await asOrgA.query(api.showings.listByOrg, {});
    expect(showings).toHaveLength(0);
  });

  it("Org A agent cannot see Org B's favorites via listByContact", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, { clerkOrgId: "org_ifa", subdomain: "iso-fav-a" });
    const orgBId = await createTestOrg(t, { clerkOrgId: "org_ifb", subdomain: "iso-fav-b" });

    const contactB = await createPortalContact(t, orgBId, "favb@example.com");
    const listingB = await insertListing(t, orgBId, { mlsId: "IFB1" });

    // Portal user in Org B adds a favorite
    const asPortalB = t.withIdentity(makePortalIdentity("favb@example.com"));
    await asPortalB.mutation(api.favorites.toggle, { listingId: listingB });

    // Org A agent tries to see Org B contact's favorites
    const asOrgA = t.withIdentity(makeIdentity("org_ifa"));
    const favorites = await asOrgA.query(api.favorites.listByContact, {
      contactId: contactB,
    });
    expect(favorites).toHaveLength(0);
  });
});
