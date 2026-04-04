/**
 * Mock MLS (RESO Web API) response data.
 * Matches the structure expected from FGCMLS.
 */

export const MOCK_MLS_LISTING_RESPONSE = {
  "@odata.context":
    "https://api.fgcmls.example.com/odata/$metadata#Property",
  value: [
    {
      ListingKey: "FGCMLS-100001",
      StandardStatus: "Active",
      ListPrice: 1250000,
      UnparsedAddress: "1234 Gulf Shore Blvd N #401",
      City: "Naples",
      StateOrProvince: "FL",
      PostalCode: "34102",
      BedroomsTotal: 3,
      BathroomsTotalInteger: 3,
      LivingArea: 2150,
      PropertyType: "Residential",
      PropertySubType: "Condominium",
      PublicRemarks:
        "Stunning Gulf-front condo with panoramic water views from every room.",
      Media: [
        {
          MediaURL: "https://photos.fgcmls.example.com/100001/photo1.jpg",
          Order: 1,
        },
        {
          MediaURL: "https://photos.fgcmls.example.com/100001/photo2.jpg",
          Order: 2,
        },
      ],
      Latitude: 26.1974,
      Longitude: -81.8077,
      YearBuilt: 2005,
      LotSizeArea: 0,
      SubdivisionName: "Park Shore",
      NewConstructionYN: false,
      ModificationTimestamp: new Date().toISOString(),
    },
    {
      ListingKey: "FGCMLS-100002",
      StandardStatus: "Active",
      ListPrice: 2450000,
      UnparsedAddress: "8765 Vanderbilt Dr",
      City: "Naples",
      StateOrProvince: "FL",
      PostalCode: "34108",
      BedroomsTotal: 5,
      BathroomsTotalInteger: 4,
      LivingArea: 3800,
      PropertyType: "Residential",
      PropertySubType: "Single Family Residence",
      PublicRemarks: "Luxurious estate home on a private lot in Pelican Bay.",
      Media: [
        {
          MediaURL: "https://photos.fgcmls.example.com/100002/photo1.jpg",
          Order: 1,
        },
      ],
      Latitude: 26.2328,
      Longitude: -81.8094,
      YearBuilt: 2018,
      LotSizeArea: 0.42,
      SubdivisionName: "Pelican Bay",
      NewConstructionYN: false,
      ModificationTimestamp: new Date().toISOString(),
    },
  ],
  "@odata.nextLink":
    "https://api.fgcmls.example.com/odata/Property?$skip=200",
};

export const MOCK_MLS_EMPTY_RESPONSE = {
  "@odata.context":
    "https://api.fgcmls.example.com/odata/$metadata#Property",
  value: [],
};

/**
 * Convert a RESO listing object to the format used in our Convex schema.
 */
export function resoToConvexListing(reso: (typeof MOCK_MLS_LISTING_RESPONSE.value)[0]) {
  const subtypeMap: Record<string, string> = {
    Condominium: "condo",
    "Single Family Residence": "singleFamily",
    Townhouse: "townhome",
    "Multi-Family": "multiFamily",
    Land: "land",
  };

  return {
    mlsId: reso.ListingKey,
    address: reso.UnparsedAddress,
    city: reso.City,
    state: reso.StateOrProvince,
    zip: reso.PostalCode,
    price: reso.ListPrice,
    beds: reso.BedroomsTotal,
    baths: reso.BathroomsTotalInteger,
    sqft: reso.LivingArea,
    propertyType: (subtypeMap[reso.PropertySubType] ?? "other") as
      | "singleFamily"
      | "condo"
      | "townhome"
      | "multiFamily"
      | "land"
      | "other",
    description: reso.PublicRemarks,
    photoUrls: reso.Media.map((m) => m.MediaURL),
    latitude: reso.Latitude,
    longitude: reso.Longitude,
    mlsStatus: reso.StandardStatus.toLowerCase() as
      | "active"
      | "pending"
      | "sold"
      | "withdrawn",
    yearBuilt: reso.YearBuilt,
    lotSize: reso.LotSizeArea,
    communityName: reso.SubdivisionName,
    isNewConstruction: reso.NewConstructionYN,
    lastSyncedAt: Date.now(),
  };
}
