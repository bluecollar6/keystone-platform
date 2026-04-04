"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { type Id } from "../../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";
import { ContactForm } from "@/components/dashboard/contact-form";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";
import { VerificationBadges } from "@/components/dashboard/verification-badges";
import { use } from "react";
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const contactId = id as Id<"contacts">;

  const router = useRouter();
  const contact = useAuthedQuery(api.contacts.get, { id: contactId });
  const toggleUnsubscribe = useMutation(api.contacts.toggleUnsubscribe);
  const updateTags = useMutation(api.contacts.updateTags);
  const removeContact = useMutation(api.contacts.remove);

  const [editing, setEditing] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  if (contact === undefined) {
    return <p className="p-6 text-muted-foreground">Loading...</p>;
  }

  if (contact === null) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold">Contact Not Found</h1>
        <p className="mt-2 text-muted-foreground">
          This contact doesn&apos;t exist or belongs to a different organization.
        </p>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-2xl font-bold">Edit Contact</h1>
        <div className="mt-4">
          <ContactForm
            contact={contact}
            onSave={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        </div>
      </div>
    );
  }

  const handleAddTag = () => {
    const tag = newTag.trim();
    if (tag && !contact.tags?.includes(tag)) {
      updateTags({ id: contactId, tags: [...(contact.tags ?? []), tag] });
    }
    setNewTag("");
  };

  const handleRemoveTag = (tag: string) => {
    updateTags({
      id: contactId,
      tags: (contact.tags ?? []).filter((t: string) => t !== tag),
    });
  };

  const handleDelete = async () => {
    await removeContact({ id: contactId });
    router.push("/dashboard/contacts");
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Unsubscribed Banner */}
      {contact.unsubscribed && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-700">
          This contact is unsubscribed from all automated communications.
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{contact.primaryName}</h1>
          {contact.spouseName && (
            <p className="text-lg text-muted-foreground">
              &amp; {contact.spouseName}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button
            variant={contact.unsubscribed ? "outline" : "destructive"}
            size="sm"
            onClick={() => toggleUnsubscribe({ id: contactId })}
          >
            {contact.unsubscribed ? "Resubscribe" : "Unsubscribe"}
          </Button>
          {!showDeleteConfirm ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDeleteConfirm(true)}
            >
              Delete
            </Button>
          ) : (
            <div className="flex gap-1">
              <Button variant="destructive" size="sm" onClick={handleDelete}>
                Confirm Delete
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDeleteConfirm(false)}
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Contact Info Grid */}
      <div className="grid grid-cols-2 gap-6 rounded-lg border p-4">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase">
            Primary
          </h3>
          <InfoRow label="Phone" value={contact.primaryPhone} />
          <InfoRow label="Email" value={contact.primaryEmail} />
        </div>
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase">
            Spouse
          </h3>
          <InfoRow label="Phone" value={contact.spousePhone} />
          <InfoRow label="Email" value={contact.spouseEmail} />
        </div>

        {/* Verification Status */}
        <div className="col-span-2">
          <VerificationBadges contactId={contactId} contact={contact} />
        </div>
        {contact.mailingAddress && (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase">
              Mailing Address
            </h3>
            <p className="text-sm">
              {contact.mailingAddress.street}
              <br />
              {contact.mailingAddress.city}, {contact.mailingAddress.state}{" "}
              {contact.mailingAddress.zip}
            </p>
          </div>
        )}
        {contact.secondaryAddress && (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase">
              Secondary Address
            </h3>
            <p className="text-sm">
              {contact.secondaryAddress.street}
              <br />
              {contact.secondaryAddress.city},{" "}
              {contact.secondaryAddress.state}{" "}
              {contact.secondaryAddress.zip}
            </p>
          </div>
        )}
        <InfoRow
          label="Source"
          value={contact.source}
          className="capitalize"
        />
        <InfoRow
          label="Added"
          value={new Date(contact.createdAt).toLocaleDateString()}
        />
      </div>

      {/* Tags */}
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Tags
        </h2>
        <div className="mt-2 flex flex-wrap gap-1">
          {contact.tags?.map((tag: string) => (
            <Tooltip key={tag}>
              <TooltipTrigger>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveTag(tag)}
                  className="group p-0 h-auto"
                >
                  <TagBadge name={tag} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Click to remove</TooltipContent>
            </Tooltip>
          ))}
          {(!contact.tags || contact.tags.length === 0) && (
            <span className="text-sm text-muted-foreground">No tags</span>
          )}
        </div>
        <div className="mt-2 flex gap-2">
          <Input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            className="py-1"
            placeholder="Add tag..."
          />
          <Button size="sm" variant="outline" onClick={handleAddTag}>
            Add
          </Button>
        </div>
      </div>

      {/* Notes */}
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Notes
        </h2>
        <p className="mt-2 text-sm whitespace-pre-wrap">
          {contact.notes || (
            <span className="text-muted-foreground">No notes</span>
          )}
        </p>
      </div>

      {/* Communication Timeline */}
      <div className="rounded-lg border p-4">
        <h2 className="mb-4 text-sm font-semibold text-muted-foreground uppercase">
          Communications
        </h2>
        <CommunicationTimeline contactId={contactId} />
      </div>

      {/* Placeholder: Activity Feed */}
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Activity Feed
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Behavioral activity tracking will appear here (Phase 5).
        </p>
      </div>

      {/* Placeholder: Drip Enrollments */}
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Drip Campaigns
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Active campaign enrollments will appear here.
        </p>
      </div>

      {/* Placeholder: Behavioral Score */}
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Behavioral Score
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Score: {contact.behavioralScore ?? "—"} (calculated in Phase 5)
        </p>
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  className = "",
}: {
  label: string;
  value?: string | null;
  className?: string;
}) {
  return (
    <div>
      <span className="text-xs text-muted-foreground">{label}</span>
      <p className={`text-sm ${className}`}>{value || "—"}</p>
    </div>
  );
}
