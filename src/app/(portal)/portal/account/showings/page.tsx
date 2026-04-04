"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  confirmed: "bg-green-100 text-green-800",
  completed: "bg-blue-100 text-blue-800",
  canceled: "bg-red-100 text-red-800",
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
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="text-2xl font-bold">My Account</h1>

      {/* Navigation */}
      <div className="mt-4 flex gap-4 border-b pb-2 text-sm">
        <Link href="/portal/account" className="pb-2 text-muted-foreground hover:underline">
          Saved Searches
        </Link>
        <Link href="/portal/account/favorites" className="pb-2 text-muted-foreground hover:underline">
          Favorites
        </Link>
        <span className="border-b-2 border-black pb-2 font-medium">Showing Requests</span>
      </div>

      <div className="mt-6">
        <h2 className="text-lg font-semibold">My Showing Requests</h2>

        {showings === undefined && (
          <p className="mt-4 text-muted-foreground">Loading...</p>
        )}

        {showings?.length === 0 && (
          <div className="mt-4 rounded-lg border p-8 text-center">
            <p className="text-muted-foreground">No showing requests yet.</p>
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

        <div className="mt-4 space-y-3">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {showings?.map((showing: any) => (
            <div key={showing._id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-medium">
                      {showing.listing?.address ?? "Listing unavailable"}
                    </h3>
                    <Badge
                      className={`rounded capitalize ${STATUS_COLORS[showing.status] ?? ""}`}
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
                    <p className="mt-2 rounded bg-muted/40 p-2 text-sm">
                      Agent response: {showing.agentResponse}
                    </p>
                  )}
                </div>
                {showing.listing && (
                  <Link
                    href={`/portal/listings/${showing.listing._id}`}
                    className="text-sm hover:underline"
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
