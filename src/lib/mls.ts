/**
 * MLS (RESO Web API) client — Phase 5A
 *
 * FGCMLS API access is NOT yet confirmed. This module uses mock data for now.
 * The interface is designed so swapping to the real RESO Web API is a single
 * provider change.
 *
 * TODO: Replace MockMLSProvider with RESOMLSProvider once FGCMLS access is validated.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface MLSListing {
  mlsId: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  propertyType: "singleFamily" | "condo" | "townhome" | "multiFamily" | "land" | "other";
  description: string;
  photoUrls: string[];
  latitude: number;
  longitude: number;
  mlsStatus: "active" | "pending" | "sold" | "withdrawn";
  openHouses: { date: string; startTime: string; endTime: string }[];
  isNewConstruction: boolean;
  yearBuilt: number;
  lotSize: number;
  communityName: string;
}

export interface MLSSearchParams {
  minPrice?: number;
  maxPrice?: number;
  minBeds?: number;
  maxBeds?: number;
  minBaths?: number;
  maxBaths?: number;
  minSqft?: number;
  maxSqft?: number;
  propertyTypes?: string[];
  communities?: string[];
  zips?: string[];
  keywords?: string;
  isNewConstruction?: boolean;
  status?: string[];
  modifiedSince?: string; // ISO date for incremental sync
  top?: number;
  skip?: number;
  orderby?: string;
}

export interface MLSConnection {
  endpoint: string;
  clientId: string;
  clientSecret: string;
  board: string;
}

export interface MLSProvider {
  testConnection(config: MLSConnection): Promise<{ success: boolean; error?: string }>;
  fetchListings(config: MLSConnection, params: MLSSearchParams): Promise<MLSListing[]>;
  fetchListing(config: MLSConnection, mlsId: string): Promise<MLSListing | null>;
}

// ─── Mock Provider ───────────────────────────────────────────────────────────

/**
 * Mock MLS provider that returns sample Southwest Florida listings.
 * Used until FGCMLS API access is confirmed.
 */
class MockMLSProvider implements MLSProvider {
  async testConnection(_config: MLSConnection): Promise<{ success: boolean; error?: string }> {
    // Simulate a successful connection test
    return { success: true };
  }

  async fetchListings(_config: MLSConnection, params: MLSSearchParams): Promise<MLSListing[]> {
    // Dynamic import to avoid bundling in client
    const { MOCK_LISTINGS } = await import("../../convex/mockListings");

    let results = [...MOCK_LISTINGS];

    // Apply filters
    if (params.minPrice !== undefined) { const min = params.minPrice; results = results.filter((l) => l.price >= min); }
    if (params.maxPrice !== undefined) { const max = params.maxPrice; results = results.filter((l) => l.price <= max); }
    if (params.minBeds !== undefined) { const min = params.minBeds; results = results.filter((l) => l.beds >= min); }
    if (params.maxBeds !== undefined) { const max = params.maxBeds; results = results.filter((l) => l.beds <= max); }
    if (params.minBaths !== undefined) { const min = params.minBaths; results = results.filter((l) => l.baths >= min); }
    if (params.maxBaths !== undefined) { const max = params.maxBaths; results = results.filter((l) => l.baths <= max); }
    if (params.minSqft !== undefined) { const min = params.minSqft; results = results.filter((l) => l.sqft >= min); }
    if (params.maxSqft !== undefined) { const max = params.maxSqft; results = results.filter((l) => l.sqft <= max); }
    if (params.propertyTypes?.length) {
      const types = params.propertyTypes;
      results = results.filter((l) => types.includes(l.propertyType));
    }
    if (params.communities?.length) {
      const communities = params.communities;
      results = results.filter((l) =>
        communities.some((c) => l.communityName.toLowerCase().includes(c.toLowerCase()))
      );
    }
    if (params.zips?.length) {
      const zips = params.zips;
      results = results.filter((l) => zips.includes(l.zip));
    }
    if (params.keywords) {
      const kw = params.keywords.toLowerCase();
      results = results.filter(
        (l) =>
          l.description.toLowerCase().includes(kw) ||
          l.address.toLowerCase().includes(kw) ||
          l.communityName.toLowerCase().includes(kw)
      );
    }
    if (params.isNewConstruction !== undefined) {
      results = results.filter((l) => l.isNewConstruction === params.isNewConstruction);
    }
    if (params.status?.length) {
      const status = params.status;
      results = results.filter((l) => status.includes(l.mlsStatus));
    }

    // Pagination
    const skip = params.skip ?? 0;
    const top = params.top ?? 100;
    return results.slice(skip, skip + top);
  }

  async fetchListing(_config: MLSConnection, mlsId: string): Promise<MLSListing | null> {
    const { MOCK_LISTINGS } = await import("../../convex/mockListings");
    return MOCK_LISTINGS.find((l) => l.mlsId === mlsId) ?? null;
  }
}

// ─── RESO Web API Provider (stub) ───────────────────────────────────────────

/**
 * TODO: Implement real RESO Web API provider when FGCMLS access is confirmed.
 *
 * Implementation should:
 * 1. OAuth2 bearer token auth with auto-refresh
 * 2. OData queries: $filter, $select, $orderby, $top, $skip
 * 3. Media resource retrieval (photos)
 * 4. Handle field naming variations per board
 */
// class RESOMLSProvider implements MLSProvider { ... }

// ─── Export ──────────────────────────────────────────────────────────────────

// TODO: Switch to RESOMLSProvider once FGCMLS API access is validated
export const mlsProvider: MLSProvider = new MockMLSProvider();
