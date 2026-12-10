"use client";

import { useState } from "react";
import { safeHtml } from "@/lib/safe-html";
import { useQuery, useMutation } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Channel = "email" | "sms" | "call" | "note";
type Direction = "inbound" | "outbound";

const CHANNEL_ICONS: Record<Channel, string> = {
  email: "Mail",
  sms: "MessageSquare",
  call: "Phone",
  note: "FileText",
};

const STATUS_COLORS: Record<string, string> = {
  queued: "bg-muted text-muted-foreground",
  sent: "bg-info-container text-info",
  delivered: "bg-success-container text-success",
  opened: "bg-success-container text-success",
  clicked: "bg-success-container text-success",
  bounced: "bg-error-container text-error",
  complained: "bg-warning-container text-warning",
  failed: "bg-error-container text-error",
  unconfirmed: "bg-warning-container text-warning",
};

/** A status whose stored word does not say enough; the others are shown as stored. */
const STATUS_WORDS: Record<string, string> = { unconfirmed: "Could not be confirmed" };

interface CommunicationTimelineProps {
  contactId: Id<"contacts">;
}

export function CommunicationTimeline({
  contactId,
}: CommunicationTimelineProps) {
  const [channelFilter, setChannelFilter] = useState<Channel | undefined>();
  const [directionFilter, setDirectionFilter] = useState<
    Direction | undefined
  >();
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Log call/note state
  const [showLogCall, setShowLogCall] = useState(false);
  const [showAddNote, setShowAddNote] = useState(false);
  const [callNotes, setCallNotes] = useState("");
  const [callDirection, setCallDirection] = useState<Direction>("outbound");
  const [noteBody, setNoteBody] = useState("");

  const comms = useQuery(api.communicationLog.listFiltered, {
    contactId,
    channel: channelFilter,
    direction: directionFilter,
    search: search || undefined,
  });

  const logCall = useMutation(api.communicationLog.logCall);
  const addNote = useMutation(api.communicationLog.addNote);

  const handleLogCall = async () => {
    await logCall({
      contactId,
      direction: callDirection,
      body: callNotes || undefined,
    });
    setCallNotes("");
    setShowLogCall(false);
  };

  const handleAddNote = async () => {
    if (!noteBody.trim()) return;
    await addNote({ contactId, body: noteBody });
    setNoteBody("");
    setShowAddNote(false);
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div className="space-y-5">
      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setShowLogCall(true)}>
          Log Call
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShowAddNote(true)}>
          Add Note
        </Button>
      </div>

      {/* Log Call Form */}
      {showLogCall && (
        <div className="space-y-3 rounded-xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.07]">
          <div className="flex gap-2">
            <Select value={callDirection} onValueChange={(v) => v !== null && setCallDirection(v as Direction)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="outbound">Outgoing</SelectItem>
                <SelectItem value="inbound">Incoming</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Textarea
            value={callNotes}
            onChange={(e) => setCallNotes(e.target.value)}
            placeholder="Call notes (optional)"
            className="w-full"
            rows={2}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleLogCall}>
              Save
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowLogCall(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Add Note Form */}
      {showAddNote && (
        <div className="space-y-3 rounded-xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.07]">
          <Textarea
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Add a note..."
            className="w-full"
            rows={3}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleAddNote}>
              Save Note
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowAddNote(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <Select
          value={channelFilter ?? "all"}
          onValueChange={(v) =>
            setChannelFilter(v === "all" ? undefined : (v as Channel))
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="All channels" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All channels</SelectItem>
            <SelectItem value="email">Email</SelectItem>
            <SelectItem value="sms">SMS</SelectItem>
            <SelectItem value="call">Calls</SelectItem>
            <SelectItem value="note">Notes</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={directionFilter ?? "all"}
          onValueChange={(v) =>
            setDirectionFilter(v === "all" ? undefined : (v as Direction))
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="All directions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All directions</SelectItem>
            <SelectItem value="inbound">Inbound</SelectItem>
            <SelectItem value="outbound">Outbound</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search messages..."
          className="min-w-40 flex-1"
        />
      </div>

      {/* Timeline */}
      <div className="divide-y divide-border border-y empty:border-0">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {comms?.map((comm: any) => (
          <div
            key={comm._id}
            className="cursor-pointer px-2 py-3.5 transition-colors hover:bg-secondary-fixed"
            onClick={() =>
              setExpandedId(expandedId === comm._id ? null : comm._id)
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-gold-deep">
                  {CHANNEL_ICONS[comm.channel as Channel] ?? comm.channel}
                </span>
                <span className="text-xs text-muted-foreground">
                  {comm.direction === "outbound" ? "↑" : "↓"}
                </span>
                <span className="min-w-0 break-words text-sm">
                  {comm.newsletterId && comm.subject ? `Newsletter: ${comm.subject}` : comm.subject ??
                    (comm.body
                      ? comm.body.substring(0, 80) +
                        (comm.body.length > 80 ? "..." : "")
                      : "No content")}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {comm.status && (
                  <Badge
                    className={`rounded-md ${STATUS_WORDS[comm.status] ? "" : "capitalize "}${STATUS_COLORS[comm.status] ?? "bg-muted text-muted-foreground"}`}
                  >
                    {STATUS_WORDS[comm.status] ?? comm.status}
                  </Badge>
                )}
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatDate(comm.createdAt)}
                </span>
              </div>
            </div>

            {/* Expanded content */}
            {expandedId === comm._id && comm.body && (
              <div className="mt-3 rounded-lg bg-muted/60 p-4 text-sm leading-6">
                {comm.channel === "email" ? (
                  <div dangerouslySetInnerHTML={{ __html: safeHtml(comm.body) }} />
                ) : (
                  <p className="whitespace-pre-wrap">{comm.body}</p>
                )}
              </div>
            )}
          </div>
        ))}
        {comms?.length === 0 && (
          <p className="py-12 text-center text-sm text-muted-foreground">
            No communications yet.
          </p>
        )}
      </div>
    </div>
  );
}
