"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "canceled", label: "Canceled" },
];

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  confirmed: "bg-green-100 text-green-800",
  completed: "bg-blue-100 text-blue-800",
  canceled: "bg-red-100 text-red-800",
};

export default function ShowingsPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [responseText, setResponseText] = useState("");

  const showings = useAuthedQuery(api.showings.listByOrg, {
    status: statusFilter || undefined,
  });
  const updateStatus = useMutation(api.showings.updateStatus);

  const handleStatusChange = async (
    id: string,
    status: "confirmed" | "completed" | "canceled",
    response?: string
  ) => {
    await updateStatus({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      id: id as any,
      status,
      agentResponse: response || undefined,
    });
    setUpdatingId(null);
    setResponseText("");
  };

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
    <div>
      <h1 className="text-2xl font-bold">Showing Requests</h1>

      {/* Status filter */}
      <div className="mt-4 flex gap-2">
        {STATUS_FILTERS.map((f) => (
          <Button
            key={f.value}
            size="sm"
            variant={statusFilter === f.value ? "default" : "outline"}
            onClick={() => setStatusFilter(f.value)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {/* Showings list */}
      <div className="mt-4 space-y-3">
        {showings === undefined && (
          <p className="text-muted-foreground">Loading...</p>
        )}

        {showings?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No showing requests found.
          </p>
        )}

        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {showings?.map((showing: any) => (
          <Card key={showing._id} className="p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium capitalize ${
                      STATUS_COLORS[showing.status] ?? ""
                    }`}
                  >
                    {showing.status}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {new Date(showing.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div>
                    <p className="text-sm font-medium">Contact</p>
                    {showing.contact ? (
                      <a
                        href={`/dashboard/contacts/${showing.contact._id}`}
                        className="text-sm hover:underline"
                      >
                        {showing.contact.primaryName}
                      </a>
                    ) : (
                      <p className="text-sm text-muted-foreground">Unknown contact</p>
                    )}
                    {showing.contact?.primaryPhone && (
                      <p className="text-xs text-muted-foreground">
                        {showing.contact.primaryPhone}
                      </p>
                    )}
                    {showing.contact?.primaryEmail && (
                      <p className="text-xs text-muted-foreground">
                        {showing.contact.primaryEmail}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-medium">Property</p>
                    <p className="text-sm">
                      {showing.listing?.address ?? "Listing unavailable"}
                    </p>
                    {showing.listing?.city && (
                      <p className="text-xs text-muted-foreground">
                        {showing.listing.city}, {showing.listing.state}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-2">
                  <p className="text-sm">
                    <span className="font-medium">Requested:</span>{" "}
                    {formatDate(showing.preferredDateTime)} at{" "}
                    {formatTime(showing.preferredDateTime)}
                  </p>
                  {showing.notes && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Notes: {showing.notes}
                    </p>
                  )}
                  {showing.agentResponse && (
                    <p className="mt-1 text-sm italic text-muted-foreground">
                      Your response: {showing.agentResponse}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            {showing.status === "pending" && (
              <div className="mt-3 border-t pt-3">
                {updatingId === showing._id ? (
                  <div className="space-y-2">
                    <Textarea
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      placeholder="Add a response message (optional)..."
                      rows={2}
                      className="w-full rounded border px-3 py-2 text-sm"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() =>
                          handleStatusChange(showing._id, "confirmed", responseText)
                        }
                      >
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          handleStatusChange(showing._id, "canceled", responseText)
                        }
                      >
                        Cancel Showing
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setUpdatingId(null);
                          setResponseText("");
                        }}
                      >
                        Back
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => setUpdatingId(showing._id)}
                    >
                      Respond
                    </Button>
                  </div>
                )}
              </div>
            )}

            {showing.status === "confirmed" && (
              <div className="mt-3 border-t pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    handleStatusChange(showing._id, "completed")
                  }
                >
                  Mark Completed
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
