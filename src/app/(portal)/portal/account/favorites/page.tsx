"use client";

import { useQuery, useMutation } from "convex/react";
import Link from "next/link";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function FavoritesPage() {
  const favorites = useQuery(api.favorites.listByClient);
  const toggleFavorite = useMutation(api.favorites.toggle);

  const handleRemove = async (listingId: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await toggleFavorite({ listingId: listingId as any });
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);

  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:py-16">
      <h1 className="text-2xl">My Account</h1>

      {/* Navigation */}
      <div className="mt-6 flex gap-7 overflow-x-auto border-b border-border text-sm">
        <Link href="/portal/account" className="shrink-0 pb-3 text-muted-foreground transition-colors hover:text-primary">
          Saved Searches
        </Link>
        <span className="-mb-px shrink-0 border-b-2 border-gold pb-3 font-medium text-primary">Favorites</span>
        <Link href="/portal/account/showings" className="shrink-0 pb-3 text-muted-foreground transition-colors hover:text-primary">
          Showing Requests
        </Link>
      </div>

      <div className="mt-10">
        <h2 className="text-xl">
          Favorite Listings ({favorites?.length ?? 0})
        </h2>

        {favorites === undefined && (
          <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
        )}

        {favorites?.length === 0 && (
          <div className="mt-6 rounded-xl bg-card p-10 text-center shadow-soft ring-1 ring-foreground/[0.07]">
            <p className="font-display text-lg">No favorites yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Click the heart icon on any listing to save it here.
            </p>
            <Link href="/portal/search">
              <Button className="mt-4" size="sm">
                Browse Listings
              </Button>
            </Link>
          </div>
        )}

        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {favorites?.map((fav: any) => {
            const listing = fav.listing;
            if (!listing) return null;

            return (
              <div
                key={fav._id}
                className="overflow-hidden rounded-md bg-card shadow-soft ring-1 ring-foreground/[0.07]"
              >
                <Link href={`/portal/listings/${listing._id}`}>
                  <div className="aspect-[4/3] flex items-center justify-center bg-muted text-sm text-muted-foreground relative">
                    Photo placeholder
                    {listing.mlsStatus !== "active" && (
                      <Badge className="absolute left-3 top-3 rounded-sm bg-warning-container text-warning capitalize">
                        {listing.mlsStatus}
                      </Badge>
                    )}
                  </div>
                  <div className="p-5">
                    <p className="font-display text-2xl tabular-nums text-primary">{formatPrice(listing.price)}</p>
                    <p className="mt-1.5 text-sm font-medium">{listing.address}</p>
                    <p className="text-xs text-muted-foreground">
                      {listing.city}, {listing.state} {listing.zip}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs tabular-nums text-muted-foreground">
                      {listing.beds !== undefined && (
                        <span>{listing.beds} bed{listing.beds !== 1 ? "s" : ""}</span>
                      )}
                      {listing.baths !== undefined && (
                        <span>{listing.baths} bath{listing.baths !== 1 ? "s" : ""}</span>
                      )}
                      {listing.sqft !== undefined && listing.sqft > 0 && (
                        <span>{listing.sqft.toLocaleString()} sqft</span>
                      )}
                    </div>
                  </div>
                </Link>
                <div className="border-t border-border px-5 py-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleRemove(listing._id)}
                    className="w-full text-xs"
                  >
                    Remove from Favorites
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
