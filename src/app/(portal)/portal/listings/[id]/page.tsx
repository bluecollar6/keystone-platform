"use client";

import { usePortalOrganizationId } from "@/components/providers/portal-tenant-provider";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { use } from "react";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;


export default function ListingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const DEMO_ORG_ID = usePortalOrganizationId();
  const { id } = use(params);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("");
  const [showingNotes, setShowingNotes] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState(0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const listing = useQuery(api.listings.portalGet, DEMO_ORG_ID ? { id: id as any, organizationId: DEMO_ORG_ID as any } : "skip");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const similar = useQuery(api.listings.getSimilar, DEMO_ORG_ID ? { id: id as any, limit: 4, organizationId: DEMO_ORG_ID as any } : "skip");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isFavorited = useQuery(api.favorites.isFavorited, { listingId: id as any });

  const toggleFavorite = useMutation(api.favorites.toggle);
  const requestShowing = useMutation(api.showings.request);
  const logActivity = useMutation(api.contactActivity.logPortalActivity);

  const lastLoggedListing = useRef<string | null>(null);
  // Record one view per navigation, even when subscription fields update.
  useEffect(() => {
    if (listing && lastLoggedListing.current !== id) {
      lastLoggedListing.current = id;
      logActivity({
        activityType: "listing_view",
        metadata: {
          listingId: id,
          address: listing.address,
          price: listing.price,
        },
      }).catch(() => {});
    }
  }, [listing, id, logActivity]);

  const handleFavorite = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await toggleFavorite({ listingId: id as any });
      logActivity({
        activityType: "favorite",
        metadata: { listingId: id, action: isFavorited ? "remove" : "add" },
      }).catch(() => {});
    } catch {
      // User may not be logged in
      toast.error("Please sign in to save favorites.");
    }
  };

  const handleRequestShowing = async () => {
    if (!preferredDate || !preferredTime) return;

    try {
      const dateTime = new Date(`${preferredDate}T${preferredTime}`).getTime();
      await requestShowing({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        listingId: id as any,
        preferredDateTime: dateTime,
        notes: showingNotes || undefined,
      });
      logActivity({
        activityType: "showing_request",
        metadata: { listingId: id, requestedDate: preferredDate },
      }).catch(() => {});
      setShowRequestForm(false);
      setPreferredDate("");
      setPreferredTime("");
      setShowingNotes("");
      toast.success("Showing request submitted! The agent will confirm shortly.");
    } catch {
      toast.error("Please sign in to request a showing.");
    }
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setShareMessage("Link copied!");
    setTimeout(() => setShareMessage(""), 2000);
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);

  if (listing === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (listing === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Listing Not Found</h1>
          <p className="mt-2 text-muted-foreground">
            This listing may have been removed or is no longer available.
          </p>
          <Link href="/portal/search" className="mt-4 inline-block text-sm hover:underline">
            Back to search
          </Link>
        </div>
      </div>
    );
  }

  const photos = listing.photoUrls ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      {/* MLS Coming Soon Banner */}
      <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-center text-sm text-blue-700">
        Sample listing — live MLS data from FGCMLS coming soon.
      </div>

      {/* Breadcrumb */}
      <nav className="mb-4 text-sm text-muted-foreground">
        <Link href="/portal/search" className="hover:underline">
          Search
        </Link>
        <span className="mx-2">/</span>
        <span>{listing.address}</span>
      </nav>

      {/* Photo gallery */}
      <div className="mb-6 overflow-hidden rounded-lg bg-muted">
        <div className="aspect-[16/9] flex items-center justify-center bg-muted">
          <div className="text-center">
            <p className="text-lg font-medium text-muted-foreground">
              {photos.length > 0 ? `Photo ${selectedPhoto + 1} of ${photos.length}` : "No photos available"}
            </p>
            <p className="text-sm text-muted-foreground">{photos[selectedPhoto] ?? "Placeholder"}</p>
          </div>
        </div>
        {photos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto p-2">
            {photos.map((_: string, i: number) => (
              <Button
                key={i}
                variant="ghost"
                onClick={() => setSelectedPhoto(i)}
                className={`h-16 w-20 shrink-0 border-2 bg-muted text-xs ${
                  i === selectedPhoto ? "border-blue-500" : "border-transparent"
                }`}
              >
                {i + 1}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main content */}
        <div className="lg:col-span-2">
          {/* Price and actions */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">{formatPrice(listing.price)}</h1>
              <p className="mt-1 text-lg">{listing.address}</p>
              <p className="text-muted-foreground">
                {listing.city}, {listing.state} {listing.zip}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">MLS# {listing.mlsId}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant={isFavorited ? "default" : "outline"}
                size="sm"
                onClick={handleFavorite}
              >
                {isFavorited ? "Saved" : "Save"}
              </Button>
              <Button variant="outline" size="sm" onClick={handleShare}>
                {shareMessage || "Share"}
              </Button>
            </div>
          </div>

          {/* Key details */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border p-4 sm:grid-cols-4">
            {listing.beds !== undefined && (
              <div>
                <p className="text-sm text-muted-foreground">Bedrooms</p>
                <p className="text-lg font-semibold">{listing.beds}</p>
              </div>
            )}
            {listing.baths !== undefined && (
              <div>
                <p className="text-sm text-muted-foreground">Bathrooms</p>
                <p className="text-lg font-semibold">{listing.baths}</p>
              </div>
            )}
            {listing.sqft !== undefined && listing.sqft > 0 && (
              <div>
                <p className="text-sm text-muted-foreground">Square Feet</p>
                <p className="text-lg font-semibold">{listing.sqft.toLocaleString()}</p>
              </div>
            )}
            {listing.yearBuilt !== undefined && listing.yearBuilt > 0 && (
              <div>
                <p className="text-sm text-muted-foreground">Year Built</p>
                <p className="text-lg font-semibold">{listing.yearBuilt}</p>
              </div>
            )}
            {listing.propertyType && (
              <div>
                <p className="text-sm text-muted-foreground">Property Type</p>
                <p className="text-lg font-semibold capitalize">
                  {listing.propertyType.replace(/([A-Z])/g, " $1").trim()}
                </p>
              </div>
            )}
            {listing.lotSize !== undefined && listing.lotSize > 0 && (
              <div>
                <p className="text-sm text-muted-foreground">Lot Size</p>
                <p className="text-lg font-semibold">{listing.lotSize} acres</p>
              </div>
            )}
            {listing.communityName && (
              <div>
                <p className="text-sm text-muted-foreground">Community</p>
                <p className="text-lg font-semibold">{listing.communityName}</p>
              </div>
            )}
            {listing.mlsStatus && (
              <div>
                <p className="text-sm text-muted-foreground">Status</p>
                <p className="text-lg font-semibold capitalize">{listing.mlsStatus}</p>
              </div>
            )}
          </div>

          {/* Open houses */}
          {listing.openHouses && listing.openHouses.length > 0 && (
            <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-4">
              <h2 className="font-semibold text-blue-800">Open House</h2>
              <div className="mt-2 space-y-2">
                {listing.openHouses.map(
                  (oh: { date: string; startTime: string; endTime: string }, i: number) => (
                    <div key={i} className="text-sm text-blue-700">
                      {new Date(oh.date + "T12:00:00").toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}{" "}
                      from {oh.startTime} to {oh.endTime}
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* New construction badge */}
          {listing.isNewConstruction && (
            <div className="mt-4 inline-block rounded bg-green-100 px-3 py-1 text-sm font-medium text-green-800">
              New Construction
            </div>
          )}

          {/* Description */}
          <div className="mt-6">
            <h2 className="text-lg font-semibold">Description</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">
              {listing.description || "No description available."}
            </p>
          </div>

          {/* Map placeholder */}
          <div className="mt-6">
            <h2 className="text-lg font-semibold">Location</h2>
            <div className="mt-2 flex h-64 items-center justify-center rounded-lg border bg-muted/20">
              <div className="text-center text-sm text-muted-foreground">
                <p>Map placeholder</p>
                {listing.latitude && listing.longitude && (
                  <p className="mt-1">
                    {listing.latitude.toFixed(4)}, {listing.longitude.toFixed(4)}
                  </p>
                )}
                <p className="mt-1 text-xs">Mapbox GL JS integration coming soon.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Request showing */}
          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Interested in this property?</h3>
            {!showRequestForm ? (
              <Button className="mt-3 w-full" onClick={() => setShowRequestForm(true)}>
                Request a Showing
              </Button>
            ) : (
              <div className="mt-3 space-y-3">
                <div>
                  <Label className="mb-1">Preferred Date</Label>
                  <Input
          type="date"
          value={preferredDate}
          onChange={(e) => setPreferredDate(e.target.value)}
          
                  />
                </div>
                <div>
                  <Label className="mb-1">Preferred Time</Label>
                  <Input
          type="time"
          value={preferredTime}
          onChange={(e) => setPreferredTime(e.target.value)}
          
                  />
                </div>
                <div>
                  <Label className="mb-1">Notes (optional)</Label>
                  <Textarea
                    value={showingNotes}
                    onChange={(e) => setShowingNotes(e.target.value)}
                    rows={3}
                    className="w-full rounded border px-3 py-2 text-sm"
                    placeholder="Any special requests..."
                  />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleRequestShowing}>
                    Submit Request
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowRequestForm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Agent contact card placeholder */}
          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Your Agent</h3>
            <div className="mt-3 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-muted text-sm">
                Agent
              </div>
              <div>
                <p className="font-medium">Contact Agent</p>
                <p className="text-xs text-muted-foreground">
                  Agent details loaded from org settings
                </p>
              </div>
            </div>
            <Button variant="outline" className="mt-3 w-full" size="sm">
              Contact Agent
            </Button>
          </div>
        </div>
      </div>

      {/* Similar listings */}
      {similar && similar.length > 0 && (
        <div className="mt-12">
          <h2 className="text-xl font-bold">Similar Listings</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {similar.map((sl: any) => (
              <Link
                key={sl._id}
                href={`/portal/listings/${sl._id}`}
                className="overflow-hidden rounded-lg border transition-shadow hover:shadow-md"
              >
                <div className="aspect-[4/3] flex items-center justify-center bg-muted text-sm text-muted-foreground">
                  Photo placeholder
                </div>
                <div className="p-3">
                  <p className="font-bold">{formatPrice(sl.price)}</p>
                  <p className="mt-0.5 text-sm">{sl.address}</p>
                  <div className="mt-1 flex gap-2 text-xs text-muted-foreground">
                    {sl.beds !== undefined && <span>{sl.beds} bd</span>}
                    {sl.baths !== undefined && <span>{sl.baths} ba</span>}
                    {sl.sqft !== undefined && sl.sqft > 0 && <span>{sl.sqft.toLocaleString()} sqft</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
