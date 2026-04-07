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
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Page Header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">
            Showings
          </h2>
          <p className="mt-1 text-on-surface-variant">
            Manage property showing requests and appointments.
          </p>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex gap-3">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setStatusFilter(f.value)}
            className={`rounded-full px-6 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
              statusFilter === f.value
                ? "bg-primary text-on-primary shadow-md"
                : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Showings list */}
      <div className="space-y-4">
        {showings === undefined && (
          <p className="py-12 text-center text-on-surface-variant">Loading...</p>
        )}

        {showings?.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            <CalendarIcon className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
            <h3 className="font-heading text-2xl font-bold text-primary-gold">No Showings</h3>
            <p className="mt-2 text-on-surface-variant">Showing requests from your portal will appear here.</p>
          </div>
        )}

        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {showings?.map((showing: any) => (
          <div
            key={showing._id}
            className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-soft"
          >
            <div className="flex items-stretch">
              {/* Property thumbnail area */}
              <div className="flex w-20 shrink-0 items-center justify-center bg-surface-container-high">
                <Building2 className="h-8 w-8 text-on-surface-variant/40" strokeWidth={1} />
              </div>

              {/* Main content */}
              <div className="flex-1 p-6">
                <div className="flex items-start justify-between">
                  <div>
                    {/* Property */}
                    <h3 className="font-heading text-xl font-bold text-on-surface">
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
                    <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[showing.status] ?? ""}`}>
                      {showing.status}
                    </span>
                  </div>
                </div>

                {/* Details row */}
                <div className="mt-4 flex flex-wrap gap-6">
                  {/* Contact */}
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-primary-gold" strokeWidth={1.5} />
                    {showing.contact ? (
                      <Link href={`/dashboard/contacts/${showing.contact._id}`} className="text-sm font-medium hover:text-primary-gold">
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
                    <CalendarIcon className="h-4 w-4 text-primary-gold" strokeWidth={1.5} />
                    <span className="text-sm font-medium">
                      {formatDate(showing.preferredDateTime)} at {formatTime(showing.preferredDateTime)}
                    </span>
                  </div>
                  <span className="text-label text-on-surface-variant/60">
                    {getTimeUntil(showing.preferredDateTime)}
                  </span>
                </div>

                {/* Notes */}
                {showing.notes && (
                  <p className="mt-3 text-sm text-on-surface-variant italic">{showing.notes}</p>
                )}
                {showing.agentResponse && (
                  <p className="mt-2 text-sm text-primary-gold italic">Your response: {showing.agentResponse}</p>
                )}
              </div>
            </div>

            {/* Action bar */}
            {showing.status === "pending" && (
              <div className="border-t border-outline-variant/15 bg-surface-container-low/30 px-6 py-4">
                {respondingId === showing._id ? (
                  <div className="space-y-3">
                    <Textarea
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      placeholder="Add a response message (optional)..."
                      rows={2}
                      className="rounded-lg border-outline-variant/30 bg-surface-container-lowest text-sm"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleStatusChange(showing._id, "confirmed", responseText)}
                        className="rounded-full gap-2 gold-leaf-gradient text-on-primary"
                      >
                        <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} /> Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleStatusChange(showing._id, "canceled", responseText)}
                        className="rounded-full gap-2"
                      >
                        <XCircle className="h-4 w-4" strokeWidth={1.5} /> Decline
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => { setRespondingId(null); setResponseText(""); }}
                        className="rounded-full gap-2"
                      >
                        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => setRespondingId(showing._id)}
                    className="rounded-full gap-2 text-sm font-bold"
                  >
                    <MessageSquare className="h-4 w-4" strokeWidth={1.5} /> Respond
                  </Button>
                )}
              </div>
            )}

            {showing.status === "confirmed" && (
              <div className="border-t border-outline-variant/15 bg-surface-container-low/30 px-6 py-4">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleStatusChange(showing._id, "completed")}
                  className="rounded-full gap-2 text-sm font-bold text-primary-gold"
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
