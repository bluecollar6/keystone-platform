"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { type Id } from "../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import {
  Plus,
  ArrowLeft,
  Newspaper,
  Send,
  Clock,
  Edit3,
  Trash2,
  BarChart3,
  Users,
} from "lucide-react";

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
  stats?: { sent: number; opens: number; clicks: number; bounces: number };
  createdAt: number;
};

type View = "list" | "create" | "edit";

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-surface-container-highest text-on-surface-variant",
  scheduled: "bg-info-container text-info",
  sending: "bg-warning-container text-warning",
  sent: "bg-success-container text-success",
  failed: "bg-error-container text-error",
};

function formatDate(ts?: number) {
  return ts ? new Date(ts).toLocaleString() : "—";
}

export default function NewslettersPage() {
  const [view, setView] = useState<View>("list");
  const [editId, setEditId] = useState<Id<"newsletters"> | null>(null);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [recipientFilter, setRecipientFilter] = useState<"all" | "tags" | "manual">("all");
  const [recipientTags, setRecipientTags] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");

  const newsletters = useAuthedQuery(api.newsletters.list, {});
  const contacts = useAuthedQuery(api.contacts.list, {});
  const createNewsletter = useMutation(api.newsletters.create);
  const updateNewsletter = useMutation(api.newsletters.update);
  const scheduleNewsletter = useMutation(api.newsletters.schedule);
  const removeNewsletter = useMutation(api.newsletters.remove);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eligibleContacts = contacts?.filter((c: any) => !c.deletedAt && !c.unsubscribed && c.primaryEmail) ?? [];
  const filteredRecipientCount = (() => {
    if (recipientFilter === "tags" && recipientTags.trim()) {
      const tags = recipientTags.split(",").map((t) => t.trim()).filter(Boolean);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return eligibleContacts.filter((c: any) => c.tags?.some((t: string) => tags.includes(t))).length;
    }
    return eligibleContacts.length;
  })();

  const resetForm = () => {
    setName(""); setSubject(""); setBody(""); setRecipientFilter("all"); setRecipientTags(""); setScheduleDate(""); setScheduleTime(""); setEditId(null);
  };

  const handleCreate = async () => {
    if (!name.trim() || !subject.trim()) return;
    await createNewsletter({ name: name.trim(), subject: subject.trim(), body: body.trim() });
    resetForm(); setView("list");
  };

  const handleUpdate = async () => {
    if (!editId || !name.trim() || !subject.trim()) return;
    const tags = recipientFilter === "tags" ? recipientTags.split(",").map((t) => t.trim()).filter(Boolean) : undefined;
    await updateNewsletter({ id: editId, name: name.trim(), subject: subject.trim(), body: body.trim(), recipientFilter, recipientTags: tags });
    resetForm(); setView("list");
  };

  const handleSendNow = async (id: Id<"newsletters">) => {
    if (!confirm(`Send this newsletter to ${filteredRecipientCount} recipient(s) now?`)) return;
    await scheduleNewsletter({ id });
  };

  const handleSchedule = async (id: Id<"newsletters">) => {
    if (!scheduleDate || !scheduleTime) { toast.error("Please select a date and time."); return; }
    const scheduledAt = new Date(`${scheduleDate}T${scheduleTime}`).getTime();
    if (scheduledAt <= Date.now()) { toast.error("Scheduled time must be in the future."); return; }
    await scheduleNewsletter({ id, scheduledAt });
    setScheduleDate(""); setScheduleTime("");
  };

  const startEdit = (nl: Newsletter) => {
    setEditId(nl._id); setName(nl.name); setSubject(nl.subject); setBody(nl.body);
    setRecipientFilter(nl.recipientFilter ?? "all"); setRecipientTags(nl.recipientTags?.join(", ") ?? "");
    setView("edit");
  };

  // ─── Create / Edit View ────────────────────────────
  if (view === "create" || view === "edit") {
    return (
      <div className="mx-auto max-w-3xl">
        <button type="button" onClick={() => { resetForm(); setView("list"); }} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary-gold">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Newsletters
        </button>
        <h1 className="font-heading text-3xl font-bold italic text-primary-gold">
          {view === "create" ? "New Newsletter" : "Edit Newsletter"}
        </h1>

        <div className="mt-6 space-y-6">
          <div>
            <Label className="text-label text-on-surface-variant mb-2 block">Name</Label>
            <Input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Monthly Update" className="rounded-xl border-outline-variant/30" />
          </div>
          <div>
            <Label className="text-label text-on-surface-variant mb-2 block">Subject Line</Label>
            <Input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Your monthly real estate update" className="rounded-xl border-outline-variant/30" />
            <p className="mt-1 text-xs text-on-surface-variant">Supports variables: {"{{firstName}}"}, {"{{agentName}}"}</p>
          </div>
          <div>
            <Label className="text-label text-on-surface-variant mb-2 block">Content</Label>
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={12} className="rounded-xl border-outline-variant/30 font-mono text-sm" placeholder="Write newsletter content. HTML supported." />
          </div>

          {/* Recipients */}
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-6 space-y-4">
            <p className="text-label text-on-surface-variant">Recipients</p>
            <RadioGroup value={recipientFilter} onValueChange={(v) => v !== null && setRecipientFilter(v as "all" | "tags" | "manual")} className="flex gap-6">
              <div className="flex items-center gap-1.5">
                <RadioGroupItem value="all" id="rf-all" />
                <Label htmlFor="rf-all" className="text-sm">All contacts</Label>
              </div>
              <div className="flex items-center gap-1.5">
                <RadioGroupItem value="tags" id="rf-tags" />
                <Label htmlFor="rf-tags" className="text-sm">By tags</Label>
              </div>
            </RadioGroup>
            {recipientFilter === "tags" && (
              <div>
                <Input type="text" value={recipientTags} onChange={(e) => setRecipientTags(e.target.value)} placeholder="Buyer, Seller, Open House" className="rounded-xl border-outline-variant/30" />
                <p className="mt-1 text-xs text-on-surface-variant">Comma-separated tags</p>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary-gold" strokeWidth={1.5} />
              <span className="text-sm"><span className="font-bold text-on-surface">{filteredRecipientCount}</span> eligible recipients</span>
            </div>
          </div>

          {/* Schedule (edit only) */}
          {view === "edit" && (
            <div className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-6 space-y-3">
              <p className="text-label text-on-surface-variant">Schedule</p>
              <div className="flex gap-3">
                <Input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} className="rounded-xl border-outline-variant/30" />
                <Input type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} className="rounded-xl border-outline-variant/30" />
              </div>
            </div>
          )}

          <div className="flex gap-3">
            {view === "create" ? (
              <Button onClick={handleCreate} disabled={!name.trim() || !subject.trim()} className="rounded-full gold-leaf-gradient px-8 py-3 text-on-primary shadow-lg">Create Draft</Button>
            ) : (
              <>
                <Button onClick={handleUpdate} disabled={!name.trim() || !subject.trim()} className="rounded-full gold-leaf-gradient px-8 py-3 text-on-primary shadow-lg">Save</Button>
                {editId && (
                  <>
                    <Button variant="ghost" onClick={() => handleSendNow(editId)} className="rounded-full px-6 py-3 gap-1 text-primary-gold">
                      <Send className="h-4 w-4" strokeWidth={1.5} /> Send Now
                    </Button>
                    {scheduleDate && scheduleTime && (
                      <Button variant="ghost" onClick={() => handleSchedule(editId)} className="rounded-full px-6 py-3 gap-1 text-primary-gold">
                        <Clock className="h-4 w-4" strokeWidth={1.5} /> Schedule
                      </Button>
                    )}
                  </>
                )}
              </>
            )}
            <Button variant="ghost" onClick={() => { resetForm(); setView("list"); }} className="rounded-full px-6 py-3">Cancel</Button>
          </div>
        </div>
      </div>
    );
  }

  // ─── List View ─────────────────────────────────────
  return (
    <div className="mx-auto max-w-7xl space-y-10">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">Newsletters</h2>
          <p className="mt-1 text-on-surface-variant">Create and send email newsletters to your contacts.</p>
        </div>
        <Button onClick={() => setView("create")} className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg gap-2">
          <Plus className="h-4 w-4" strokeWidth={2} /> New Newsletter
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl bg-surface-container-low p-6">
        <div className="flex flex-wrap gap-2">
          {(["all", "draft", "scheduled", "sent"] as const).map((s) => (
            <button key={s} type="button" onClick={() => {/* status filter TBD */}}
              className="rounded-full px-6 py-2 text-xs font-bold uppercase tracking-widest transition-colors bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest">
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {newsletters?.map((nl: Newsletter) => (
          <div key={nl._id} className="rounded-xl bg-surface-container-lowest px-8 py-6 shadow-soft">
            <div className="flex items-start justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3">
                  <p className="font-heading text-lg font-bold text-on-surface">{nl.name}</p>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[nl.status] ?? ""}`}>
                    {nl.status}
                  </span>
                </div>
                <p className="mt-1 text-sm text-on-surface-variant truncate">Subject: {nl.subject}</p>
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-on-surface-variant">
                  {nl.recipientCount !== undefined && (
                    <span className="flex items-center gap-1"><Users className="h-3 w-3" strokeWidth={1.5} /> {nl.recipientCount} recipients</span>
                  )}
                  {nl.sentAt && <span>Sent {formatDate(nl.sentAt)}</span>}
                  {nl.scheduledAt && nl.status === "scheduled" && (
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" strokeWidth={1.5} /> {formatDate(nl.scheduledAt)}</span>
                  )}
                  {nl.stats && (
                    <span className="flex items-center gap-1"><BarChart3 className="h-3 w-3" strokeWidth={1.5} /> {nl.stats.opens} opens, {nl.stats.clicks} clicks</span>
                  )}
                </div>
              </div>
              <div className="flex gap-2 ml-4">
                {nl.status === "draft" && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(nl)} className="rounded-full gap-1 text-primary-gold">
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => removeNewsletter({ id: nl._id })} className="rounded-full text-error/60 hover:text-error">
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
        {newsletters?.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            <Newspaper className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
            <h3 className="font-heading text-2xl font-bold text-primary-gold">No Newsletters Yet</h3>
            <p className="mt-2 text-on-surface-variant">Create your first newsletter to engage your contacts.</p>
          </div>
        )}
        {newsletters === undefined && <p className="py-12 text-center text-on-surface-variant">Loading...</p>}
      </div>
    </div>
  );
}
