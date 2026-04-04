"use client";

import { useState, useRef, useEffect } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Newsletter = {
  _id: Id<"newsletters">;
  name: string;
  subject: string;
  body: string;
  status: "draft" | "scheduled" | "sending" | "sent" | "failed";
  recipientFilter?: "all" | "tags" | "manual";
  recipientTags?: string[];
  recipientCount?: number;
  scheduledAt?: number;
  sentAt?: number;
  stats?: {
    sent: number;
    opens: number;
    clicks: number;
    bounces: number;
  };
  createdAt: number;
};

type View = "list" | "create" | "edit";

export default function NewslettersPage() {
  const [view, setView] = useState<View>("list");
  const [editId, setEditId] = useState<Id<"newsletters"> | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [recipientFilter, setRecipientFilter] = useState<
    "all" | "tags" | "manual"
  >("all");
  const [recipientTags, setRecipientTags] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");

  const newsletters = useAuthedQuery(api.newsletters.list, {});
  const contacts = useAuthedQuery(api.contacts.list, {});
  const createNewsletter = useMutation(api.newsletters.create);
  const updateNewsletter = useMutation(api.newsletters.update);
  const scheduleNewsletter = useMutation(api.newsletters.schedule);
  const removeNewsletter = useMutation(api.newsletters.remove);

  // Calculate recipient count
  const eligibleContacts =
    contacts?.filter(
      (c: any) => !c.deletedAt && !c.unsubscribed && c.primaryEmail
    ) ?? [];

  const filteredRecipientCount = (() => {
    if (recipientFilter === "tags" && recipientTags.trim()) {
      const tags = recipientTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      return eligibleContacts.filter((c: any) =>
        c.tags?.some((t: string) => tags.includes(t))
      ).length;
    }
    return eligibleContacts.length;
  })();

  const resetForm = () => {
    setName("");
    setSubject("");
    setBody("");
    setRecipientFilter("all");
    setRecipientTags("");
    setScheduleDate("");
    setScheduleTime("");
    setEditId(null);
  };

  const handleCreate = async () => {
    if (!name.trim() || !subject.trim()) return;
    const id = await createNewsletter({
      name: name.trim(),
      subject: subject.trim(),
      body: body.trim(),
    });
    resetForm();
    setView("list");
  };

  const handleUpdate = async () => {
    if (!editId || !name.trim() || !subject.trim()) return;
    const tags =
      recipientFilter === "tags"
        ? recipientTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : undefined;

    await updateNewsletter({
      id: editId,
      name: name.trim(),
      subject: subject.trim(),
      body: body.trim(),
      recipientFilter,
      recipientTags: tags,
    });
    resetForm();
    setView("list");
  };

  const handleSendNow = async (id: Id<"newsletters">) => {
    if (
      !confirm(
        `Send this newsletter to ${filteredRecipientCount} recipient(s) now?`
      )
    )
      return;
    await scheduleNewsletter({ id });
  };

  const handleSchedule = async (id: Id<"newsletters">) => {
    if (!scheduleDate || !scheduleTime) {
      alert("Please select a date and time.");
      return;
    }
    const scheduledAt = new Date(
      `${scheduleDate}T${scheduleTime}`
    ).getTime();
    if (scheduledAt <= Date.now()) {
      alert("Scheduled time must be in the future.");
      return;
    }
    await scheduleNewsletter({ id, scheduledAt });
    setScheduleDate("");
    setScheduleTime("");
  };

  const startEdit = (nl: Newsletter) => {
    setEditId(nl._id);
    setName(nl.name);
    setSubject(nl.subject);
    setBody(nl.body);
    setRecipientFilter(nl.recipientFilter ?? "all");
    setRecipientTags(nl.recipientTags?.join(", ") ?? "");
    setView("edit");
  };

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleString() : "--";

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = {
      draft: "bg-gray-100 text-gray-600",
      scheduled: "bg-blue-100 text-blue-700",
      sending: "bg-yellow-100 text-yellow-700",
      sent: "bg-green-100 text-green-700",
      failed: "bg-red-100 text-red-700",
    };
    return (
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-medium ${colors[status] ?? ""}`}
      >
        {status}
      </span>
    );
  };

  // ─── Create / Edit View ────────────────────────────────────────────
  if (view === "create" || view === "edit") {
    return (
      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold">
          {view === "create" ? "New Newsletter" : "Edit Newsletter"}
        </h1>

        <div className="mt-6 space-y-4">
          <div>
            <label className="block text-sm font-medium">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Monthly Update"
              className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium">Subject Line</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Your monthly real estate update"
              className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Supports variables: {"{{firstName}}"}, {"{{agentName}}"}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium">Content</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={12}
              className="mt-1 w-full rounded-md border px-3 py-2 text-sm font-mono"
              placeholder="Write your newsletter content here. HTML is supported."
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Supports HTML formatting. A TipTap rich-text editor will replace
              this in a future update.
            </p>
          </div>

          {/* Recipients */}
          <div className="rounded-lg border p-4 space-y-3">
            <h3 className="font-medium">Recipients</h3>

            <div className="flex gap-4">
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="radio"
                  name="recipientFilter"
                  value="all"
                  checked={recipientFilter === "all"}
                  onChange={() => setRecipientFilter("all")}
                />
                All contacts
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="radio"
                  name="recipientFilter"
                  value="tags"
                  checked={recipientFilter === "tags"}
                  onChange={() => setRecipientFilter("tags")}
                />
                By tags
              </label>
            </div>

            {recipientFilter === "tags" && (
              <div>
                <input
                  type="text"
                  value={recipientTags}
                  onChange={(e) => setRecipientTags(e.target.value)}
                  placeholder="Buyer, Seller, Open House"
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Comma-separated list of tags
                </p>
              </div>
            )}

            <p className="text-sm">
              <span className="font-medium">{filteredRecipientCount}</span>{" "}
              eligible recipient{filteredRecipientCount !== 1 ? "s" : ""}{" "}
              (excluding unsubscribed)
            </p>
          </div>

          {/* Schedule (edit mode only) */}
          {view === "edit" && (
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="font-medium">Schedule</h3>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="rounded-md border px-3 py-2 text-sm"
                />
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="rounded-md border px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {view === "create" ? (
              <Button
                onClick={handleCreate}
                disabled={!name.trim() || !subject.trim()}
              >
                Create Draft
              </Button>
            ) : (
              <>
                <Button
                  onClick={handleUpdate}
                  disabled={!name.trim() || !subject.trim()}
                >
                  Save
                </Button>
                {editId && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => handleSendNow(editId)}
                    >
                      Send Now
                    </Button>
                    {scheduleDate && scheduleTime && (
                      <Button
                        variant="outline"
                        onClick={() => handleSchedule(editId)}
                      >
                        Schedule
                      </Button>
                    )}
                  </>
                )}
              </>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                resetForm();
                setView("list");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ─── List View ──���──────────────────────────────────────────────────
  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Newsletters</h1>
        <Button onClick={() => setView("create")}>New Newsletter</Button>
      </div>

      <div className="mt-6 space-y-3">
        {newsletters?.map((nl: Newsletter) => (
          <div
            key={nl._id}
            className="flex items-center justify-between rounded-lg border p-4"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-medium">{nl.name}</p>
                {statusBadge(nl.status)}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground truncate">
                Subject: {nl.subject}
              </p>
              <div className="mt-1 flex gap-3 text-xs text-muted-foreground">
                {nl.recipientCount !== undefined && (
                  <span>{nl.recipientCount} recipients</span>
                )}
                {nl.sentAt && <span>Sent {formatDate(nl.sentAt)}</span>}
                {nl.scheduledAt && nl.status === "scheduled" && (
                  <span>Scheduled for {formatDate(nl.scheduledAt)}</span>
                )}
                {nl.stats && (
                  <span>
                    {nl.stats.opens} opens, {nl.stats.clicks} clicks
                  </span>
                )}
              </div>
            </div>

            <div className="flex gap-1">
              {nl.status === "draft" && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEdit(nl)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => removeNewsletter({ id: nl._id })}
                  >
                    Delete
                  </Button>
                </>
              )}
              {(nl.status === "sent" || nl.status === "failed") && (
                <span className="text-xs text-muted-foreground">
                  Created {formatDate(nl.createdAt)}
                </span>
              )}
            </div>
          </div>
        ))}
        {newsletters?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No newsletters yet. Create your first one above.
          </p>
        )}
        {newsletters === undefined && (
          <p className="py-8 text-center text-muted-foreground">Loading...</p>
        )}
      </div>
    </div>
  );
}
