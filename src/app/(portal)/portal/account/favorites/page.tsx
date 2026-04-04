"use client";

import { useQuery, useMutation } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function FavoritesPage() {
  const favorites = useQuery(api.favorites.listByClient);
  const toggleFavorite = useMutation(api.favorites.toggle);

  const handleRemove = async (listingId: string) => {
    await toggleFavorite({ listingId: listingId as any });
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="text-2xl font-bold">My Account</h1>

      {/* Navigation */}
      <div className="mt-4 flex gap-4 border-b pb-2 text-sm">
        <a href="/portal/account" className="pb-2 text-muted-foreground hover:underline">
          Saved Searches
        </a>
        <span className="border-b-2 border-black pb-2 font-medium">Favorites</span>
        <a href="/portal/account/showings" className="pb-2 text-muted-foreground hover:underline">
          Showing Requests
        </a>
      </div>

      <div className="mt-6">
        <h2 className="text-lg font-semibold">
          Favorite Listings ({favorites?.length ?? 0})
        </h2>

        {favorites === undefined && (
          <p className="mt-4 text-muted-foreground">Loading...</p>
        )}

        {favorites?.length === 0 && (
          <div className="mt-4 rounded-lg border p-8 text-center">
            <p className="text-muted-foreground">No favorites yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Click the heart icon on any listing to save it here.
            </p>
            <a href="/portal/search">
              <Button className="mt-4" size="sm">
                Browse Listings
              </Button>
            </a>
          </div>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {favorites?.map((fav: any) => {
            const listing = fav.listing;
            if (!listing) return null;

            return (
              <div
                key={fav._id}
                className="overflow-hidden rounded-lg border"
              >
                <a href={`/portal/listings/${listing._id}`}>
                  <div className="aspect-[4/3] flex items-center justify-center bg-gradient-to-br from-blue-100 to-blue-50 text-sm text-muted-foreground relative">
                    Photo placeholder
                    {listing.mlsStatus !== "active" && (
                      <span className="absolute left-2 top-2 rounded bg-orange-600 px-2 py-0.5 text-xs font-medium text-white capitalize">
                        {listing.mlsStatus}
                      </span>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="text-lg font-bold">{formatPrice(listing.price)}</p>
                    <p className="mt-0.5 text-sm">{listing.address}</p>
                    <p className="text-xs text-muted-foreground">
                      {listing.city}, {listing.state} {listing.zip}
                    </p>
                    <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
                      {listing.beds != null && (
                        <span>{listing.beds} bed{listing.beds !== 1 ? "s" : ""}</span>
                      )}
                      {listing.baths != null && (
                        <span>{listing.baths} bath{listing.baths !== 1 ? "s" : ""}</span>
                      )}
                      {listing.sqft != null && listing.sqft > 0 && (
                        <span>{listing.sqft.toLocaleString()} sqft</span>
                      )}
                    </div>
                  </div>
                </a>
                <div className="border-t px-3 py-2">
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
