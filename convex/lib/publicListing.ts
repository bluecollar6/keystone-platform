import type { Doc } from "../_generated/dataModel";

/**
 * A listing as it may be shown on a public page: everything but `rawData`, the full MLS record, which can
 * hold agent-only fields (private remarks, showing and lockbox instructions). Used by every public answer
 * that carries listings (portal search, similar listings, one listing).
 *
 * QUEUED: once the MLS feed is connected, replace this with an allowlist of the public fields, so that a
 * field added to the table later is never sent by default.
 */
export type PublicListing = Omit<Doc<"listings">, "rawData">;

export function publicListing(listing: Doc<"listings">): PublicListing {
  const { rawData: _rawData, ...shown } = listing;
  return shown;
}
