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
import { callPublic } from "@/lib/public-endpoint";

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
  // Similar listings come through the search route's per-address limit (CLAUDE.md rule 5). If that is refused
  // or fails, the section is simply not shown; the listing itself still is.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [similar, setSimilar] = useState<any[] | undefined>(undefined);
  useEffect(() => {
    if (!DEMO_ORG_ID) return;
    let current = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    callPublic<any[]>("/public/similar", { id, limit: 4, organizationId: DEMO_ORG_ID }).then((answer) => {
      if (current) setSimilar(answer.ok ? answer.results : undefined);
    });
    return () => {
      current = false;
    };
  }, [id, DEMO_ORG_ID]);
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
        metadata: { listingId: id }, // the server reads the address and price from the listing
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
      <div className="flex min-h-[50vh] items-center justify-center px-6">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (listing === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-6">
        <div className="text-center">
          <h1 className="text-2xl">Listing Not Found</h1>
          <p className="mt-2 text-muted-foreground">
            This listing may have been removed or is no longer available.
          </p>
          <Link href="/portal/search" className="mt-6 inline-block text-sm font-medium text-primary underline decoration-gold underline-offset-4">
            Back to search
          </Link>
        </div>
      </div>
    );
  }

  const photos = listing.photoUrls ?? [];

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
      {/* MLS Coming Soon Banner */}
      <div className="mb-6 rounded-md border border-info/20 bg-info-container px-4 py-2.5 text-center text-sm text-info">
        Sample listing — live MLS data from FGCMLS coming soon.
      </div>

      {/* Breadcrumb */}
      <nav className="mb-5 text-sm text-muted-foreground">
        <Link href="/portal/search" className="transition-colors hover:text-primary">
          Search
        </Link>
        <span className="mx-2">/</span>
        <span>{listing.address}</span>
      </nav>

      {/* Photo gallery */}
      <div className="mb-10 overflow-hidden rounded-md bg-muted ring-1 ring-border">
        <div className="aspect-[16/9] flex items-center justify-center bg-muted">
          <div className="text-center">
            <p className="text-base font-medium text-muted-foreground">
              {photos.length > 0 ? `Photo ${selectedPhoto + 1} of ${photos.length}` : "No photos available"}
            </p>
            <p className="text-xs text-muted-foreground">{photos[selectedPhoto] ?? "Placeholder"}</p>
          </div>
        </div>
        {photos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto p-2">
            {photos.map((_: string, i: number) => (
              <Button
                key={i}
                variant="ghost"
                onClick={() => setSelectedPhoto(i)}
                className={`h-16 w-20 shrink-0 border-2 bg-card text-xs tabular-nums ${
                  i === selectedPhoto ? "border-gold text-primary" : "border-transparent"
                }`}
              >
                {i + 1}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-3">
        {/* Main content */}
        <div className="lg:col-span-2">
          {/* Price and actions */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-display-lg tabular-nums text-primary">{formatPrice(listing.price)}</h1>
              <p className="mt-2 text-lg">{listing.address}</p>
              <p className="text-muted-foreground">
                {listing.city}, {listing.state} {listing.zip}
              </p>
              <p className="mt-2 text-xs tabular-nums text-muted-foreground">MLS# {listing.mlsId}</p>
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
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-border py-6 sm:grid-cols-4">
            {listing.beds !== undefined && (
              <div>
                <p className="text-xs text-muted-foreground">Bedrooms</p>
                <p className="mt-1 font-display text-xl tabular-nums">{listing.beds}</p>
              </div>
            )}
            {listing.baths !== undefined && (
              <div>
                <p className="text-xs text-muted-foreground">Bathrooms</p>
                <p className="mt-1 font-display text-xl tabular-nums">{listing.baths}</p>
              </div>
            )}
            {listing.sqft !== undefined && listing.sqft > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Square Feet</p>
                <p className="mt-1 font-display text-xl tabular-nums">{listing.sqft.toLocaleString()}</p>
              </div>
            )}
            {listing.yearBuilt !== undefined && listing.yearBuilt > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Year Built</p>
                <p className="mt-1 font-display text-xl tabular-nums">{listing.yearBuilt}</p>
              </div>
            )}
            {listing.propertyType && (
              <div>
                <p className="text-xs text-muted-foreground">Property Type</p>
                <p className="mt-1 font-display text-xl capitalize">
                  {listing.propertyType.replace(/([A-Z])/g, " $1").trim()}
                </p>
              </div>
            )}
            {listing.lotSize !== undefined && listing.lotSize > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Lot Size</p>
                <p className="mt-1 font-display text-xl tabular-nums">{listing.lotSize} acres</p>
              </div>
            )}
            {listing.communityName && (
              <div>
                <p className="text-xs text-muted-foreground">Community</p>
                <p className="mt-1 font-display text-xl tabular-nums">{listing.communityName}</p>
              </div>
            )}
            {listing.mlsStatus && (
              <div>
                <p className="text-xs text-muted-foreground">Status</p>
                <p className="mt-1 font-display text-xl capitalize">{listing.mlsStatus}</p>
              </div>
            )}
          </div>

          {/* Open houses */}
          {listing.openHouses && listing.openHouses.length > 0 && (
            <div className="mt-8 rounded-md border border-info/20 bg-info-container p-5">
              <h2 className="font-medium text-info">Open House</h2>
              <div className="mt-2 space-y-2">
                {listing.openHouses.map(
                  (oh: { date: string; startTime: string; endTime: string }, i: number) => (
                    <div key={i} className="text-sm text-info/90">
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
            <div className="mt-6 inline-flex h-6 items-center rounded-sm bg-success-container px-2.5 text-xs font-medium text-success">
              New Construction
            </div>
          )}

          {/* Description */}
          <div className="mt-10">
            <h2 className="text-xl">Description</h2>
            <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">
              {listing.description || "No description available."}
            </p>
          </div>

        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Request showing */}
          <div className="rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07]">
            <h3 className="font-display text-lg">Interested in this property?</h3>
            {!showRequestForm ? (
              <Button className="mt-4 w-full" onClick={() => setShowRequestForm(true)}>
                Request a Showing
              </Button>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <Label htmlFor="showing-date" className="mb-1.5">Preferred Date</Label>
                  <Input
          id="showing-date"
          type="date"
          value={preferredDate}
          onChange={(e) => setPreferredDate(e.target.value)}
          
                  />
                </div>
                <div>
                  <Label htmlFor="showing-time" className="mb-1.5">Preferred Time</Label>
                  <Input
          id="showing-time"
          type="time"
          value={preferredTime}
          onChange={(e) => setPreferredTime(e.target.value)}
          
                  />
                </div>
                <div>
                  <Label htmlFor="showing-notes" className="mb-1.5">Notes (optional)</Label>
                  <Textarea
                    id="showing-notes"
                    value={showingNotes}
                    onChange={(e) => setShowingNotes(e.target.value)}
                    rows={3}
                    className="w-full"
                    aria-describedby="showing-notes-help"
                  />
                  <p id="showing-notes-help" className="mt-1.5 text-xs text-muted-foreground">
                    Anything the agent should know before the showing.
                  </p>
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
          <div className="rounded-xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.07]">
            <h3 className="font-display text-lg">Your Agent</h3>
            <div className="mt-4 flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gold-wash text-xs text-gold-deep ring-1 ring-gold-bright/50">
                Agent
              </div>
              <div>
                <p className="font-medium">Contact Agent</p>
                <p className="text-xs text-muted-foreground">
                  Agent details loaded from org settings
                </p>
              </div>
            </div>
            <Button variant="outline" className="mt-4 w-full" size="sm">
              Contact Agent
            </Button>
          </div>
        </div>
      </div>

      {/* Similar listings */}
      {similar && similar.length > 0 && (
        <div className="mt-20 border-t border-border pt-12">
          <h2 className="text-2xl">Similar Listings</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {similar.map((sl: any) => (
              <Link
                key={sl._id}
                href={`/portal/listings/${sl._id}`}
                className="overflow-hidden rounded-md bg-card shadow-soft ring-1 ring-foreground/[0.07] transition-shadow hover:shadow-md"
              >
                <div className="aspect-[4/3] flex items-center justify-center bg-muted text-sm text-muted-foreground">
                  Photo placeholder
                </div>
                <div className="p-4">
                  <p className="font-display text-xl tabular-nums text-primary">{formatPrice(sl.price)}</p>
                  <p className="mt-1 text-sm">{sl.address}</p>
                  <div className="mt-3 flex gap-3 border-t border-border pt-2.5 text-xs tabular-nums text-muted-foreground">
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
