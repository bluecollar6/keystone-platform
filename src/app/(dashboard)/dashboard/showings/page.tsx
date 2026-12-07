"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Building2,
  User,
  Phone,
  Mail,
  CheckCircle2,
  XCircle,
  MessageSquare,
  ArrowLeft,
  Calendar as CalendarIcon,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_FILTERS = [
  { value: "", label: "All Status" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "canceled", label: "Canceled" },
];

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-warning-container text-warning",
  confirmed: "bg-success-container text-success",
  completed: "bg-info-container text-info",
  canceled: "bg-error-container text-error",
};

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function getTimeUntil(ts: number): string {
  const diff = ts - Date.now();
  if (diff < 0) return "Past";
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return `In ${Math.floor(diff / 60000)}m`;
  if (hours < 24) return `In ${hours}h`;
  const days = Math.floor(hours / 24);
  return `In ${days}d`;
}

export default function ShowingsPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [respondingId, setRespondingId] = useState<string | null>(null);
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await updateStatus({ id: id as any, status, agentResponse: response || undefined });
    setRespondingId(null);
    setResponseText("");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">
            Showings
          </h1>
          <p className="mt-1.5 text-sm text-on-surface-variant">
            Manage property showing requests and appointments.
          </p>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-x-7 gap-y-1 border-b border-border">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setStatusFilter(f.value)}
            className={`-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors ${
              statusFilter === f.value
                ? "border-gold text-primary"
                : "border-transparent text-on-surface-variant hover:text-primary"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Showings list */}
      <div className="space-y-4">
        {showings === undefined && (
          <p className="py-12 text-center text-sm text-on-surface-variant">Loading...</p>
        )}

        {showings?.length === 0 && (
          <div className="flex flex-col items-center px-4 py-16 text-center">
            <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50"><CalendarIcon className="h-7 w-7 text-gold-deep" strokeWidth={1.25} /></div>
            <h3 className="font-display text-xl font-normal text-on-surface">No Showings</h3>
            <p className="mt-1.5 max-w-sm text-sm text-on-surface-variant">Showing requests from your portal will appear here.</p>
          </div>
        )}

        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {showings?.map((showing: any) => (
          <div
            key={showing._id}
            className="overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]"
          >
            <div className="flex items-stretch">
              {/* Property thumbnail area */}
              <div className="hidden w-20 shrink-0 items-center justify-center bg-muted sm:flex">
                <Building2 className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
              </div>

              {/* Main content */}
              <div className="min-w-0 flex-1 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    {/* Property */}
                    <h3 className="font-display text-xl font-normal text-on-surface">
                      {showing.listing?.address ?? "Listing unavailable"}
                    </h3>
                    {showing.listing?.city && (
                      <p className="text-sm text-on-surface-variant">
                        {showing.listing.city}, {showing.listing.state}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Status badge */}
                    <span className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium capitalize ${STATUS_STYLES[showing.status] ?? ""}`}>
                      {showing.status}
                    </span>
                  </div>
                </div>

                {/* Details row */}
                <div className="mt-4 flex flex-wrap gap-6">
                  {/* Contact */}
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-primary" strokeWidth={1.5} />
                    {showing.contact ? (
                      <Link href={`/dashboard/contacts/${showing.contact._id}`} className="text-sm font-medium hover:text-primary">
                        {showing.contact.primaryName}
                      </Link>
                    ) : (
                      <span className="text-sm text-on-surface-variant">Unknown</span>
                    )}
                  </div>
                  {showing.contact?.primaryPhone && (
                    <div className="flex items-center gap-2 text-on-surface-variant">
                      <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span className="text-sm">{showing.contact.primaryPhone}</span>
                    </div>
                  )}
                  {showing.contact?.primaryEmail && (
                    <div className="flex items-center gap-2 text-on-surface-variant">
                      <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span className="text-sm">{showing.contact.primaryEmail}</span>
                    </div>
                  )}
                </div>

                {/* Time */}
                <div className="mt-4 flex items-center gap-6">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-primary" strokeWidth={1.5} />
                    <span className="text-sm font-medium">
                      {formatDate(showing.preferredDateTime)} at {formatTime(showing.preferredDateTime)}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-on-surface-variant">
                    {getTimeUntil(showing.preferredDateTime)}
                  </span>
                </div>

                {/* Notes */}
                {showing.notes && (
                  <p className="mt-3 text-sm text-on-surface-variant">{showing.notes}</p>
                )}
                {showing.agentResponse && (
                  <p className="mt-2 text-sm text-primary">Your response: {showing.agentResponse}</p>
                )}
              </div>
            </div>

            {/* Action bar */}
            {showing.status === "pending" && (
              <div className="border-t border-border bg-muted/40 px-5 py-4 sm:px-6">
                {respondingId === showing._id ? (
                  <div className="space-y-3">
                    <Textarea
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      placeholder="Add a response message (optional)..."
                      rows={2}
                      className="text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleStatusChange(showing._id, "confirmed", responseText)}
                        className="gap-2"
                      >
                        <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} /> Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleStatusChange(showing._id, "canceled", responseText)}
                        className="rounded-md gap-2"
                      >
                        <XCircle className="h-4 w-4" strokeWidth={1.5} /> Decline
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => { setRespondingId(null); setResponseText(""); }}
                        className="rounded-md gap-2"
                      >
                        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => setRespondingId(showing._id)}
                    className="gap-2"
                  >
                    <MessageSquare className="h-4 w-4" strokeWidth={1.5} /> Respond
                  </Button>
                )}
              </div>
            )}

            {showing.status === "confirmed" && (
              <div className="border-t border-border bg-muted/40 px-5 py-4 sm:px-6">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleStatusChange(showing._id, "completed")}
                  className="gap-2 text-primary"
                >
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} /> Mark Completed
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
