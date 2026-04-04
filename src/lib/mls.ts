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
    if (params.minPrice !== undefined) results = results.filter((l) => l.price >= params.minPrice!);
    if (params.maxPrice !== undefined) results = results.filter((l) => l.price <= params.maxPrice!);
    if (params.minBeds !== undefined) results = results.filter((l) => l.beds >= params.minBeds!);
    if (params.maxBeds !== undefined) results = results.filter((l) => l.beds <= params.maxBeds!);
    if (params.minBaths !== undefined) results = results.filter((l) => l.baths >= params.minBaths!);
    if (params.maxBaths !== undefined) results = results.filter((l) => l.baths <= params.maxBaths!);
    if (params.minSqft !== undefined) results = results.filter((l) => l.sqft >= params.minSqft!);
    if (params.maxSqft !== undefined) results = results.filter((l) => l.sqft <= params.maxSqft!);
    if (params.propertyTypes?.length) {
      results = results.filter((l) => params.propertyTypes!.includes(l.propertyType));
    }
    if (params.communities?.length) {
      results = results.filter((l) =>
        params.communities!.some((c) => l.communityName.toLowerCase().includes(c.toLowerCase()))
      );
    }
    if (params.zips?.length) {
      results = results.filter((l) => params.zips!.includes(l.zip));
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
      results = results.filter((l) => params.status!.includes(l.mlsStatus));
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
