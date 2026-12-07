"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-warning-container text-warning",
  confirmed: "bg-success-container text-success",
  completed: "bg-info-container text-info",
  canceled: "bg-error-container text-error",
};

export default function ShowingsPage() {
  const showings = useQuery(api.showings.listByClient);

  const formatDate = (ts: number) =>
    new Date(ts).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:py-16">
      <h1 className="text-2xl">My Account</h1>

      {/* Navigation */}
      <div className="mt-6 flex gap-7 overflow-x-auto border-b border-border text-sm">
        <Link href="/portal/account" className="shrink-0 pb-3 text-muted-foreground transition-colors hover:text-primary">
          Saved Searches
        </Link>
        <Link href="/portal/account/favorites" className="shrink-0 pb-3 text-muted-foreground transition-colors hover:text-primary">
          Favorites
        </Link>
        <span className="-mb-px shrink-0 border-b-2 border-gold pb-3 font-medium text-primary">Showing Requests</span>
      </div>

      <div className="mt-10">
        <h2 className="text-xl">My Showing Requests</h2>

        {showings === undefined && (
          <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
        )}

        {showings?.length === 0 && (
          <div className="mt-6 rounded-xl bg-card p-10 text-center shadow-soft ring-1 ring-foreground/[0.07]">
            <p className="font-display text-lg">No showing requests yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Request a showing from any listing detail page.
            </p>
            <Link href="/portal/search">
              <Button className="mt-4" size="sm">
                Browse Listings
              </Button>
            </Link>
          </div>
        )}

        <div className="mt-6 space-y-3">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {showings?.map((showing: any) => (
            <div key={showing._id} className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg">
                      {showing.listing?.address ?? "Listing unavailable"}
                    </h3>
                    <Badge
                      className={`rounded-sm capitalize ${STATUS_COLORS[showing.status] ?? ""}`}
                    >
                      {showing.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Requested: {formatDate(showing.preferredDateTime)} at{" "}
                    {formatTime(showing.preferredDateTime)}
                  </p>
                  {showing.notes && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Notes: {showing.notes}
                    </p>
                  )}
                  {showing.agentResponse && (
                    <p className="mt-3 rounded-md bg-muted/60 p-3 text-sm">
                      Agent response: {showing.agentResponse}
                    </p>
                  )}
                </div>
                {showing.listing && (
                  <Link
                    href={`/portal/listings/${showing.listing._id}`}
                    className="text-sm font-medium text-primary underline decoration-gold underline-offset-4"
                  >
                    View Listing
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
