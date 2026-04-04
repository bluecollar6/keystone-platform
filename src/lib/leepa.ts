/**
 * Lee County Property Appraiser (LEEPA) Integration
 *
 * Provides property data enrichment from the Lee County Property Appraiser.
 * Currently uses mock data. Will be replaced with real GIS/web scraping
 * when access is confirmed.
 *
 * Architecture supports extending to other counties by implementing
 * the PropertyAppraiserClient interface.
 */

export interface PropertyRecord {
  parcelId: string;
  ownerName?: string;
  mailingAddress?: string;
  propertyAddress: string;
  subdivision?: string;
  assessedValue?: number;
  marketValue?: number;
  yearBuilt?: number;
  landUse?: string;
  acreage?: number;
}

export interface PropertyAppraiserClient {
  lookupByAddress(address: string): Promise<PropertyRecord | null>;
  lookupByParcelId(parcelId: string): Promise<PropertyRecord | null>;
  lookupBySubdivision(subdivision: string): Promise<PropertyRecord[]>;
}

// ─── Mock Data ──────────────────────────────────────────────────────

const MOCK_SUBDIVISIONS: Record<string, PropertyRecord[]> = {
  "Gulf Harbour": [
    {
      parcelId: "25-44-24-C1-00100.0010",
      ownerName: "Johnson, Robert & Mary",
      mailingAddress: "11500 Gulf Harbour Dr, Fort Myers, FL 33908",
      propertyAddress: "11500 Gulf Harbour Dr, Fort Myers, FL 33908",
      subdivision: "Gulf Harbour",
      assessedValue: 485000,
      marketValue: 625000,
      yearBuilt: 2001,
      landUse: "Single Family",
      acreage: 0.23,
    },
    {
      parcelId: "25-44-24-C1-00100.0020",
      ownerName: "Williams, David",
      mailingAddress: "123 N Michigan Ave, Chicago, IL 60601",
      propertyAddress: "11520 Gulf Harbour Dr, Fort Myers, FL 33908",
      subdivision: "Gulf Harbour",
      assessedValue: 510000,
      marketValue: 690000,
      yearBuilt: 2003,
      landUse: "Single Family",
      acreage: 0.25,
    },
    {
      parcelId: "25-44-24-C1-00100.0030",
      ownerName: "Martinez, Carlos & Elena",
      mailingAddress: "11540 Gulf Harbour Dr, Fort Myers, FL 33908",
      propertyAddress: "11540 Gulf Harbour Dr, Fort Myers, FL 33908",
      subdivision: "Gulf Harbour",
      assessedValue: 520000,
      marketValue: 710000,
      yearBuilt: 2005,
      landUse: "Single Family",
      acreage: 0.21,
    },
  ],
  "Paseo": [
    {
      parcelId: "12-46-25-P1-00200.0010",
      ownerName: "Thompson, Sarah",
      mailingAddress: "11051 Paseo Dr, Fort Myers, FL 33912",
      propertyAddress: "11051 Paseo Dr, Fort Myers, FL 33912",
      subdivision: "Paseo",
      assessedValue: 320000,
      marketValue: 415000,
      yearBuilt: 2015,
      landUse: "Single Family",
      acreage: 0.15,
    },
    {
      parcelId: "12-46-25-P1-00200.0020",
      ownerName: "Anderson, James & Patricia",
      mailingAddress: "11071 Paseo Dr, Fort Myers, FL 33912",
      propertyAddress: "11071 Paseo Dr, Fort Myers, FL 33912",
      subdivision: "Paseo",
      assessedValue: 345000,
      marketValue: 435000,
      yearBuilt: 2016,
      landUse: "Single Family",
      acreage: 0.14,
    },
  ],
  "Coconut Point": [
    {
      parcelId: "30-46-25-CP-00300.0010",
      ownerName: "Chen, Wei & Lin",
      mailingAddress: "23161 Fashion Dr, Estero, FL 33928",
      propertyAddress: "23161 Fashion Dr, Estero, FL 33928",
      subdivision: "Coconut Point",
      assessedValue: 380000,
      marketValue: 480000,
      yearBuilt: 2008,
      landUse: "Condo",
      acreage: 0.0,
    },
  ],
};

const MOCK_ADDRESSES: Record<string, PropertyRecord> = {};
for (const records of Object.values(MOCK_SUBDIVISIONS)) {
  for (const record of records) {
    MOCK_ADDRESSES[record.propertyAddress.toLowerCase()] = record;
  }
}

// ─── LEEPA Client (Mock Implementation) ─────────────────────────────

class LEEPAClient implements PropertyAppraiserClient {
  /**
   * Look up a property by address.
   * TODO: Replace with real LEEPA GIS API or web scraping.
   */
  async lookupByAddress(address: string): Promise<PropertyRecord | null> {
    // Simulate network delay
    await delay(300);

    const normalized = address.toLowerCase().trim();
    return MOCK_ADDRESSES[normalized] ?? null;
  }

  /**
   * Look up a property by parcel ID.
   * TODO: Replace with real LEEPA parcel lookup.
   */
  async lookupByParcelId(parcelId: string): Promise<PropertyRecord | null> {
    await delay(200);

    for (const records of Object.values(MOCK_SUBDIVISIONS)) {
      const found = records.find((r) => r.parcelId === parcelId);
      if (found) return found;
    }
    return null;
  }

  /**
   * Look up all properties in a subdivision.
   * TODO: Replace with real LEEPA subdivision/community query.
   */
  async lookupBySubdivision(subdivision: string): Promise<PropertyRecord[]> {
    await delay(500);

    // Case-insensitive match
    const key = Object.keys(MOCK_SUBDIVISIONS).find(
      (k) => k.toLowerCase() === subdivision.toLowerCase()
    );

    return key ? MOCK_SUBDIVISIONS[key] : [];
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Get the LEEPA client instance.
 * Architecture supports swapping implementations for different counties.
 */
export function getPropertyAppraiserClient(
  _county = "lee"
): PropertyAppraiserClient {
  // TODO: Support multiple counties
  return new LEEPAClient();
}

/**
 * Available mock subdivisions (for development UI).
 */
export function getAvailableSubdivisions(): string[] {
  return Object.keys(MOCK_SUBDIVISIONS);
}

/**
 * Convert property records to CSV for mail merge.
 */
export function propertyRecordsToCsv(records: PropertyRecord[]): string {
  const headers = [
    "Parcel ID",
    "Owner Name",
    "Mailing Address",
    "Property Address",
    "Subdivision",
    "Assessed Value",
    "Market Value",
    "Year Built",
    "Land Use",
    "Acreage",
  ];

  const rows = records.map((r) => [
    r.parcelId,
    r.ownerName ?? "",
    r.mailingAddress ?? "",
    r.propertyAddress,
    r.subdivision ?? "",
    r.assessedValue?.toString() ?? "",
    r.marketValue?.toString() ?? "",
    r.yearBuilt?.toString() ?? "",
    r.landUse ?? "",
    r.acreage?.toString() ?? "",
  ]);

  const escapeCsv = (value: string) => {
    if (value.includes(",") || value.includes('"') || value.includes("\n")) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  };

  return [
    headers.map(escapeCsv).join(","),
    ...rows.map((row) => row.map(escapeCsv).join(",")),
  ].join("\n");
}
