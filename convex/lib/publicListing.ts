import type { Doc } from "../_generated/dataModel";

/**
 * The fields of a listing the public pages print, and no others. A field added to the table later stays private until
 * it is added here. Left out on purpose: `rawData`, the full MLS record, which can hold agent-only fields (private
 * remarks, showing and lockbox instructions), the map position, the workspace and the sync time.
 */
const SHOWN = [
  "_id", "mlsId", "mlsStatus", "address", "city", "state", "zip", "price", "beds", "baths", "sqft", "propertyType",
  "description", "photoUrls", "openHouses", "isNewConstruction", "yearBuilt", "lotSize", "communityName",
] as const satisfies readonly (keyof Doc<"listings">)[];

export type PublicListing = Pick<Doc<"listings">, (typeof SHOWN)[number]>;

/**
 * A listing as it may be shown on a public page. Used by every answer that carries listings to visitors and clients:
 * portal search, similar listings, one listing, saved homes and showing requests.
 */
export function publicListing(listing: Doc<"listings">): PublicListing {
  return Object.fromEntries(SHOWN.filter((key) => listing[key] !== undefined).map((key) => [key, listing[key]])) as PublicListing;
}
