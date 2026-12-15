import type { ReactNode } from "react";
import { fetchQuery } from "convex/nextjs";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { pageMetadata, siteForRequest } from "@/lib/portal-site";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
/** As the listing's page shows it: whole dollars. */
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/**
 * A listing by its address, with what its page shows (price, beds, baths, the full address). Only one this site's own
 * workspace shows the public: anything else, an odd id included, is not found.
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { org }] = await Promise.all([params, siteForRequest()]);
  const listing = org
    ? await fetchQuery(api.listings.portalGet, { id: id as Id<"listings">, organizationId: org._id }).catch(() => null)
    : null;
  if (!listing) return pageMetadata("Listing not found", { hidden: true });
  const place = [listing.address, listing.city].filter(Boolean).join(", ");
  const where = [place, [listing.state, listing.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const description = [
    typeof listing.price === "number" ? dollars.format(listing.price) : null,
    typeof listing.beds === "number" ? plural(listing.beds, "bed") : null,
    typeof listing.baths === "number" ? plural(listing.baths, "bath") : null,
    where,
  ]
    .filter(Boolean)
    .join(" · ");
  return pageMetadata(place || "Listing", { description: description || undefined });
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
