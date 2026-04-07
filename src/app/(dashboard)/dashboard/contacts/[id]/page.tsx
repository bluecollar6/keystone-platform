"use client";

import { useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { type Id } from "../../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ContactForm } from "@/components/dashboard/contact-form";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";
import { VerificationBadges } from "@/components/dashboard/verification-badges";
import { EmailComposeModal } from "@/components/dashboard/email-compose-modal";
import { SMSComposePanel } from "@/components/dashboard/sms-compose-panel";
import {
  ArrowLeft,
  Mail,
  Phone,
  MessageSquare,
  Edit3,
  Trash2,
  Tag,
  MapPin,
  Calendar,
  ChevronRight,
  AlertTriangle,
  Shield,
  Eye,
  FileText,
  Heart,
  Search,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Tab = "overview" | "timeline" | "activity" | "transactions" | "documents";

function getInitials(name: string): string {
  return name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function getScoreColor(score: number | undefined) {
  if (!score) return "text-on-surface-variant";
  if (score >= 80) return "text-error";
  if (score >= 50) return "text-primary-gold";
  return "text-on-surface-variant";
}

function formatRelativeTime(ts?: number): string {
  if (!ts) return "—";
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const ACTIVITY_ICONS: Record<string, { icon: typeof Eye; color: string }> = {
  listing_view: { icon: Eye, color: "bg-primary-container text-on-primary-container" },
  search: { icon: Search, color: "bg-surface-container-highest text-primary-gold" },
  favorite: { icon: Heart, color: "bg-error-container text-error" },
  showing_request: { icon: Calendar, color: "bg-tertiary-container text-on-tertiary-container" },
  page_view: { icon: Eye, color: "bg-surface-container-highest text-on-surface-variant" },
  email_open: { icon: Mail, color: "bg-secondary-container text-on-secondary-container" },
  email_click: { icon: Mail, color: "bg-secondary-container text-on-secondary-container" },
  open_house_visit: { icon: MapPin, color: "bg-tertiary-container text-on-tertiary-container" },
  qr_scan: { icon: Eye, color: "bg-primary-fixed text-primary-gold" },
};

export default function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const contactId = id as Id<"contacts">;

  const router = useRouter();
  const contact = useAuthedQuery(api.contacts.get, { id: contactId });
  const activities = useAuthedQuery(api.contactActivity.listByContact, { contactId, limit: 20 });
  const toggleUnsubscribe = useMutation(api.contacts.toggleUnsubscribe);
  const updateTags = useMutation(api.contacts.updateTags);
  const removeContact = useMutation(api.contacts.remove);

  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showEmailCompose, setShowEmailCompose] = useState(false);
  const [showSmsCompose, setShowSmsCompose] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const addNote = useMutation(api.communicationLog.addNote);

  if (contact === undefined) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-on-surface-variant">Loading...</p>
      </div>
    );
  }

  if (contact === null) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <h1 className="font-heading text-3xl font-bold text-on-surface">Contact Not Found</h1>
        <p className="mt-2 text-on-surface-variant">
          This contact doesn&apos;t exist or belongs to a different organization.
        </p>
        <Link href="/dashboard/contacts" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-primary-gold">
          <ArrowLeft className="h-4 w-4" /> Back to Contacts
        </Link>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="mx-auto max-w-2xl">
        <button type="button" onClick={() => setEditing(false)} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary-gold">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Profile
        </button>
        <h1 className="font-heading text-3xl font-bold italic text-primary-gold">Edit Contact</h1>
        <div className="mt-6">
          <ContactForm contact={contact} onSave={() => setEditing(false)} onCancel={() => setEditing(false)} />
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
    updateTags({ id: contactId, tags: (contact.tags ?? []).filter((t: string) => t !== tag) });
  };

  const handleDelete = async () => {
    await removeContact({ id: contactId });
    router.push("/dashboard/contacts");
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "timeline", label: "Timeline" },
    { key: "activity", label: "Activity" },
    { key: "transactions", label: "Transactions" },
    { key: "documents", label: "Documents" },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      {/* Back nav */}
      <Link href="/dashboard/contacts" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-primary-gold transition-colors hover:text-primary-gold/80">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
        Back to Contacts
      </Link>

      {/* Unsubscribed Banner */}
      {contact.unsubscribed && (
        <div className="mb-6 flex items-center justify-between rounded-xl border-l-8 border-error bg-error-container p-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-error" strokeWidth={1.5} />
            <div>
              <p className="text-sm font-bold text-on-error-container">Marketing Restriction Active</p>
              <p className="text-xs text-on-error-container/80">This contact has requested limited communication.</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => toggleUnsubscribe({ id: contactId })} className="rounded-full text-xs uppercase tracking-widest">
            Resubscribe
          </Button>
        </div>
      )}

      <div className="grid grid-cols-12 gap-8">
        {/* ─── Left Column: Main Content ─── */}
        <div className="col-span-8 space-y-8">
          {/* Hero Header */}
          <div className="flex items-end gap-8">
            {/* Avatar */}
            <div className="relative">
              <div className="flex h-32 w-32 items-center justify-center rounded-2xl bg-surface-container-high font-heading text-4xl font-bold text-on-surface-variant shadow-lg">
                {getInitials(contact.primaryName)}
              </div>
              {contact.behavioralScore && contact.behavioralScore >= 80 && (
                <div className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg">
                  <Shield className="h-4 w-4" strokeWidth={2} />
                </div>
              )}
            </div>

            {/* Name & meta */}
            <div className="flex-1 pb-2">
              <h1 className="font-heading text-5xl font-bold text-on-surface leading-tight">
                {contact.primaryName}
              </h1>
              {contact.spouseName && (
                <p className="font-heading text-xl text-on-surface-variant">& {contact.spouseName}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {contact.primaryEmail && (
                  <div className="flex items-center gap-2 text-on-surface-variant">
                    <Mail className="h-4 w-4 text-primary-gold" strokeWidth={1.5} />
                    <span className="text-sm font-medium">{contact.primaryEmail}</span>
                  </div>
                )}
                {contact.primaryPhone && (
                  <div className="flex items-center gap-2 text-on-surface-variant">
                    <Phone className="h-4 w-4 text-primary-gold" strokeWidth={1.5} />
                    <span className="text-sm font-medium">{contact.primaryPhone}</span>
                  </div>
                )}
                {contact.source && (
                  <span className="rounded-full bg-surface-container-highest px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-primary-gold">
                    {contact.source}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="flex gap-8 border-b border-outline-variant/15">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`pb-4 text-sm font-medium tracking-wide transition-colors ${
                  activeTab === tab.key
                    ? "border-b-2 border-primary-gold font-bold text-primary-gold"
                    : "text-on-surface-variant hover:text-primary-gold"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Metrics */}
              <div className="grid grid-cols-2 gap-6">
                <div className="relative overflow-hidden rounded-xl bg-surface-container-low p-8">
                  <p className="text-label text-on-surface-variant">Behavioral Score</p>
                  <div className="mt-4 flex items-end gap-2">
                    <span className={`font-metric text-5xl font-bold ${getScoreColor(contact.behavioralScore)}`}>
                      {contact.behavioralScore ?? "—"}
                    </span>
                    <span className="mb-1 text-xs font-bold text-on-surface-variant uppercase">/ 100</span>
                  </div>
                </div>
                <div className="rounded-xl bg-surface-container-high p-8">
                  <p className="text-label text-on-surface-variant">Last Contacted</p>
                  <p className="mt-4 font-heading text-2xl font-bold text-on-surface">
                    {formatRelativeTime(contact.lastContactedAt)}
                  </p>
                  <p className="mt-1 text-sm text-on-surface-variant">
                    Added {new Date(contact.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                </div>
              </div>

              {/* Contact Info */}
              <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/20 p-6 space-y-4">
                <p className="text-label text-on-surface-variant">Contact Information</p>
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-1">Primary</p>
                    <p className="text-sm font-medium">{contact.primaryPhone ?? "—"}</p>
                    <p className="text-sm">{contact.primaryEmail ?? "—"}</p>
                  </div>
                  {(contact.spousePhone || contact.spouseEmail) && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-1">Spouse</p>
                      <p className="text-sm font-medium">{contact.spousePhone ?? "—"}</p>
                      <p className="text-sm">{contact.spouseEmail ?? "—"}</p>
                    </div>
                  )}
                  {contact.mailingAddress && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-1">Mailing Address</p>
                      <p className="text-sm">{contact.mailingAddress.street}</p>
                      <p className="text-sm">{contact.mailingAddress.city}, {contact.mailingAddress.state} {contact.mailingAddress.zip}</p>
                    </div>
                  )}
                </div>
                <VerificationBadges contactId={contactId} contact={contact} />
              </div>

              {/* Notes */}
              {contact.notes && (
                <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/20 p-6">
                  <p className="text-label text-on-surface-variant mb-3">Notes</p>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-on-surface">{contact.notes}</p>
                </div>
              )}
            </div>
          )}

          {activeTab === "timeline" && (
            <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/20 p-6">
              <CommunicationTimeline contactId={contactId} />
            </div>
          )}

          {activeTab === "activity" && (
            <div className="space-y-6">
              <h4 className="font-heading text-xl font-bold">Recent Activity</h4>
              {activities && activities.length > 0 ? (
                <div className="relative space-y-0 before:absolute before:left-[1.125rem] before:top-4 before:bottom-4 before:w-px before:bg-outline-variant/30">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {activities.map((a: any, i: number) => {
                    const config = ACTIVITY_ICONS[a.activityType] ?? ACTIVITY_ICONS.page_view;
                    const Icon = config.icon;
                    const meta = a.metadata ?? {};
                    const description = meta.listingAddress
                      ? `${a.activityType.replace(/_/g, " ")} — ${meta.listingAddress}`
                      : meta.subject
                        ? `${a.activityType.replace(/_/g, " ")} — "${meta.subject}"`
                        : meta.criteria
                          ? `Searched: "${meta.criteria}"`
                          : a.activityType.replace(/_/g, " ");

                    return (
                      <div key={i} className="relative flex gap-6 pb-6 items-start">
                        <div className={`z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-sm ${config.color}`}>
                          <Icon className="h-4 w-4" strokeWidth={1.5} />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold capitalize text-on-surface">{description}</p>
                            <span className="text-label text-on-surface-variant">{formatRelativeTime(a.timestamp)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-8 text-center text-on-surface-variant">No activity recorded yet.</p>
              )}
            </div>
          )}

          {activeTab === "transactions" && (
            <div className="py-8 text-center text-on-surface-variant">
              <FileText className="mx-auto h-8 w-8 mb-3 text-on-surface-variant/40" strokeWidth={1.5} />
              <p>Linked transactions will appear here.</p>
            </div>
          )}

          {activeTab === "documents" && (
            <div className="py-8 text-center text-on-surface-variant">
              <FileText className="mx-auto h-8 w-8 mb-3 text-on-surface-variant/40" strokeWidth={1.5} />
              <p>Uploaded documents will appear here.</p>
            </div>
          )}
        </div>

        {/* ─── Right Column: Quick Actions & Details ─── */}
        <div className="col-span-4 space-y-6">
          {/* Quick Actions */}
          <div className="rounded-xl bg-surface-container p-6 space-y-3 shadow-soft">
            <p className="text-label text-on-surface-variant mb-2">Actions</p>
            <button
              type="button"
              onClick={() => contact.primaryEmail ? setShowEmailCompose(true) : undefined}
              disabled={!contact.primaryEmail}
              className="group flex w-full items-center justify-between rounded-lg bg-surface-container-lowest p-4 transition-all hover:bg-primary hover:text-on-primary disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-surface-container-lowest"
            >
              <div className="flex items-center gap-3">
                <Mail className="h-5 w-5 text-primary-gold group-hover:text-on-primary" strokeWidth={1.5} />
                <span className="text-sm font-bold">Send Email</span>
              </div>
              <ChevronRight className="h-4 w-4 opacity-40" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => contact.primaryPhone ? setShowSmsCompose(true) : undefined}
              disabled={!contact.primaryPhone}
              className="group flex w-full items-center justify-between rounded-lg bg-surface-container-lowest p-4 transition-all hover:bg-primary hover:text-on-primary disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-surface-container-lowest"
            >
              <div className="flex items-center gap-3">
                <MessageSquare className="h-5 w-5 text-primary-gold group-hover:text-on-primary" strokeWidth={1.5} />
                <span className="text-sm font-bold">Send SMS</span>
              </div>
              <ChevronRight className="h-4 w-4 opacity-40" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setShowNoteForm(!showNoteForm)}
              className="group flex w-full items-center justify-between rounded-lg bg-surface-container-lowest p-4 transition-all hover:bg-primary hover:text-on-primary"
            >
              <div className="flex items-center gap-3">
                <Edit3 className="h-5 w-5 text-primary-gold group-hover:text-on-primary" strokeWidth={1.5} />
                <span className="text-sm font-bold">Log Note</span>
              </div>
              <ChevronRight className="h-4 w-4 opacity-40" strokeWidth={1.5} />
            </button>

            {/* Inline note form */}
            {showNoteForm && (
              <div className="space-y-2">
                <Textarea
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Write a note..."
                  rows={3}
                  className="rounded-xl border-outline-variant/30 bg-surface-container-lowest text-sm"
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (!noteBody.trim()) return;
                      await addNote({ contactId, body: noteBody.trim() });
                      setNoteBody("");
                      setShowNoteForm(false);
                    }}
                    className="rounded-full gold-leaf-gradient text-on-primary text-xs"
                  >
                    Save Note
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { setNoteBody(""); setShowNoteForm(false); }} className="rounded-full text-xs">
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            <hr className="border-outline-variant/10" />
            <button
              type="button"
              className="w-full rounded-full border border-primary-gold py-3 text-xs font-bold uppercase tracking-widest text-primary-gold transition-colors hover:bg-primary hover:text-on-primary"
            >
              Schedule Showing
            </button>
          </div>

          {/* Tags */}
          <div className="rounded-xl bg-surface-container-low p-6 space-y-4">
            <p className="text-label text-on-surface-variant">Tags</p>
            <div className="flex flex-wrap gap-1.5">
              {contact.tags?.map((tag: string) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  className="rounded bg-secondary-container/30 px-2 py-0.5 text-[10px] font-bold uppercase text-on-secondary-container transition-colors hover:bg-error-container hover:text-error"
                  title="Click to remove"
                >
                  {tag}
                </button>
              ))}
              {(!contact.tags || contact.tags.length === 0) && (
                <span className="text-sm text-on-surface-variant">No tags</span>
              )}
            </div>
            <div className="flex gap-2">
              <Input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddTag(); } }}
                placeholder="Add tag..."
                className="rounded-lg border-outline-variant/30 bg-surface-container-lowest text-sm"
              />
              <Button size="sm" variant="ghost" onClick={handleAddTag} className="rounded-lg text-primary-gold">
                <Tag className="h-4 w-4" strokeWidth={1.5} />
              </Button>
            </div>
          </div>

          {/* Details */}
          <div className="rounded-xl bg-surface-container-low p-6 space-y-5">
            {contact.source && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-1">Source</p>
                <p className="text-sm font-heading italic text-primary-gold capitalize">{contact.source}</p>
              </div>
            )}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-1">Added</p>
              <p className="text-sm font-medium">
                {new Date(contact.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
              </p>
            </div>
            {contact.lastContactedAt && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-1">Last Contact</p>
                <p className="text-sm font-medium">{formatRelativeTime(contact.lastContactedAt)}</p>
              </div>
            )}
          </div>

          {/* Danger Zone */}
          <div className="rounded-xl border border-outline-variant/20 p-6 space-y-3">
            <p className="text-label text-on-surface-variant">Manage</p>
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)} className="w-full justify-start gap-2 rounded-lg text-sm">
              <Edit3 className="h-4 w-4" strokeWidth={1.5} /> Edit Contact
            </Button>
            {!contact.unsubscribed && (
              <Button variant="ghost" size="sm" onClick={() => toggleUnsubscribe({ id: contactId })} className="w-full justify-start gap-2 rounded-lg text-sm text-warning">
                <AlertTriangle className="h-4 w-4" strokeWidth={1.5} /> Unsubscribe
              </Button>
            )}
            {!showDeleteConfirm ? (
              <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(true)} className="w-full justify-start gap-2 rounded-lg text-sm text-error">
                <Trash2 className="h-4 w-4" strokeWidth={1.5} /> Delete Contact
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button variant="destructive" size="sm" onClick={handleDelete} className="flex-1 rounded-lg">Confirm</Button>
                <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(false)} className="flex-1 rounded-lg">Cancel</Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Email Compose Modal */}
      {showEmailCompose && contact.primaryEmail && (
        <EmailComposeModal
          contactId={contactId}
          contactEmail={contact.primaryEmail}
          spouseEmail={contact.spouseEmail}
          contactName={contact.primaryName}
          onClose={() => setShowEmailCompose(false)}
        />
      )}

      {/* SMS Compose Panel */}
      {showSmsCompose && contact.primaryPhone && (
        <SMSComposePanel
          contactId={contactId}
          contactPhone={contact.primaryPhone}
          spousePhone={contact.spousePhone}
          contactName={contact.primaryName}
          onClose={() => setShowSmsCompose(false)}
        />
      )}
    </div>
  );
}
