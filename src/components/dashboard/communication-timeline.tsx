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
  queued: "bg-gray-100 text-gray-600",
  sent: "bg-blue-100 text-blue-700",
  delivered: "bg-green-100 text-green-700",
  opened: "bg-emerald-100 text-emerald-700",
  clicked: "bg-teal-100 text-teal-700",
  bounced: "bg-red-100 text-red-700",
  complained: "bg-orange-100 text-orange-700",
  failed: "bg-red-100 text-red-700",
};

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
    <div className="space-y-4">
      {/* Actions */}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setShowLogCall(true)}>
          Log Call
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShowAddNote(true)}>
          Add Note
        </Button>
      </div>

      {/* Log Call Form */}
      {showLogCall && (
        <div className="rounded border p-3 space-y-2">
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
            className="w-full rounded border px-2 py-1 text-sm"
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
        <div className="rounded border p-3 space-y-2">
          <Textarea
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Add a note..."
            className="w-full rounded border px-2 py-1 text-sm"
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
          className="flex-1 px-2 py-1"
        />
      </div>

      {/* Timeline */}
      <div className="space-y-1">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {comms?.map((comm: any) => (
          <div
            key={comm._id}
            className="rounded border p-3 cursor-pointer hover:bg-muted/40"
            onClick={() =>
              setExpandedId(expandedId === comm._id ? null : comm._id)
            }
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium  text-muted-foreground">
                  {CHANNEL_ICONS[comm.channel as Channel] ?? comm.channel}
                </span>
                <span className="text-xs">
                  {comm.direction === "outbound" ? "↑" : "↓"}
                </span>
                <span className="text-sm">
                  {comm.subject ??
                    (comm.body
                      ? comm.body.substring(0, 80) +
                        (comm.body.length > 80 ? "..." : "")
                      : "No content")}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {comm.status && (
                  <Badge
                    className={STATUS_COLORS[comm.status] ?? "bg-gray-100 text-gray-600"}
                  >
                    {comm.status}
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  {formatDate(comm.createdAt)}
                </span>
              </div>
            </div>

            {/* Expanded content */}
            {expandedId === comm._id && comm.body && (
              <div className="mt-2 rounded bg-muted/20 p-3 text-sm">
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
          <p className="py-8 text-center text-muted-foreground">
            No communications yet.
          </p>
        )}
      </div>
    </div>
  );
}
