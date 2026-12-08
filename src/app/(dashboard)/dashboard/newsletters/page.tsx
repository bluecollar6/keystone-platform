"use client";

import { useRef, useState } from "react";
import { useConvex, useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { type Id } from "../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { newsletterRecipientsLabel } from "@/lib/newsletter-recipients";
import { MergeFieldHints, mergeFieldHintIds } from "@/components/dashboard/merge-field-hints";
import { serverMessage } from "@/lib/server-message";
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
  stoppedEarly?: boolean;
  failedReason?: "no_recipients" | "not_sent" | "link_not_set_up" | "no_mailing_address" | "too_many_stops" | "too_long" | "email_not_set_up";
  createdAt: number;
};

/** A count from the server: "12", or "4,000+" when there were more contacts than it reads. */
function recipientCountLabel({ count, more }: { count: number; more: boolean }): string {
  return more ? `${count.toLocaleString("en-US")}+` : String(count);
}

/** What happened to a newsletter that is sending, went out only in part, or sent nothing. Null otherwise. */
function sendingLine(nl: Newsletter): string | null {
  const sent = nl.stats?.sent ?? 0;
  const total = nl.recipientCount ?? 0;
  if (nl.status === "sending") return `Sending: ${sent} of ${total}.`;
  if (nl.status === "sent" && (nl.stoppedEarly || sent < total)) return `${sent} of ${total} were sent. The rest were not sent.`;
  if (nl.status === "failed") {
    if (nl.failedReason === "no_recipients") {
      return "Nothing was sent: no one chosen can get it (no email address, asked to stop, or their address bounced).";
    }
    if (nl.failedReason === "link_not_set_up") {
      return "Nothing was sent: the unsubscribe link every email must carry is not set up on the server yet.";
    }
    if (nl.failedReason === "too_many_stops") {
      return "This workspace has too many stop records to check in one go. Nothing was sent.";
    }
    if (nl.failedReason === "email_not_set_up") {
      return "The email service is not set up on the server, so nothing was sent.";
    }
    if (nl.failedReason === "too_long") {
      return "This newsletter is too long for Gmail to show whole, so its unsubscribe link could be cut off. Shorten it and send again. Nothing was sent.";
    }
    if (nl.failedReason === "no_mailing_address") {
      return "Nothing was sent: add your mailing address in Settings → Mailing address for your emails first.";
    }
    return "Nothing was sent.";
  }
  return null;
}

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
  const createNewsletter = useMutation(api.newsletters.create);
  const updateNewsletter = useMutation(api.newsletters.update);
  const scheduleNewsletter = useMutation(api.newsletters.schedule);
  const removeNewsletter = useMutation(api.newsletters.remove);
  const reopenNewsletter = useMutation(api.newsletters.reopen);

  const convex = useConvex();
  // One send per press: a second press while the first is saving, counting or asking does nothing.
  const sendingNow = useRef(false);
  const [sendBusy, setSendBusy] = useState(false);

  // The server's own count for the form as it is: the same people a send would reach (no email, asked to
  // stop or bounced are left out). Only while the form is open.
  const chosenTags = recipientFilter === "tags" ? recipientTags.split(",").map((t) => t.trim()).filter(Boolean) : undefined;
  const serverRecipientCount = useAuthedQuery(
    api.newsletters.getRecipientCount,
    view === "list" ? "skip" : { recipientFilter, ...(chosenTags ? { recipientTags: chosenTags } : {}) },
  ) as { count: number; more: boolean } | undefined;
  const filteredRecipientCount = serverRecipientCount ? recipientCountLabel(serverRecipientCount) : "";

  const resetForm = () => {
    setName(""); setSubject(""); setBody(""); setRecipientFilter("all"); setRecipientTags(""); setScheduleDate(""); setScheduleTime(""); setEditId(null);
  };

  const handleCreate = async () => {
    if (!name.trim() || !subject.trim()) return;
    try {
      await createNewsletter({ name: name.trim(), subject: subject.trim(), body: body.trim() });
    } catch (error) {
      toast.error(serverMessage(error, "The newsletter could not be saved. Please try again."));
      return;
    }
    resetForm(); setView("list");
  };

  /** Save the form as it is now (the same call as Save). */
  const saveForm = async (id: Id<"newsletters">) => {
    const tags = recipientFilter === "tags" ? recipientTags.split(",").map((t) => t.trim()).filter(Boolean) : undefined;
    await updateNewsletter({ id, name: name.trim(), subject: subject.trim(), body: body.trim(), recipientFilter, recipientTags: tags });
  };

  const handleUpdate = async () => {
    if (!editId || !name.trim() || !subject.trim()) return;
    try {
      await saveForm(editId);
    } catch (error) {
      toast.error(serverMessage(error, "The newsletter could not be saved. Please try again."));
      return;
    }
    resetForm(); setView("list");
  };

  // Send now sends what is on the screen: it saves first, then asks the server how many the saved
  // newsletter goes to, and only then asks before sending.
  const handleSendNow = async (id: Id<"newsletters">) => {
    if (sendingNow.current) return;
    sendingNow.current = true;
    setSendBusy(true);
    try {
      try {
        await saveForm(id);
      } catch (error) {
        toast.error(`Your changes could not be saved, so nothing was sent. ${serverMessage(error, "Please try again.")}`);
        return;
      }
      let count: { count: number; more: boolean };
      try {
        count = (await convex.query(api.newsletters.getSendCount, { id })) as { count: number; more: boolean };
      } catch (error) {
        toast.error(`Could not count who will get it, so nothing was sent. ${serverMessage(error, "Please try again.")}`);
        return;
      }
      if (!confirm(`Send this newsletter to ${recipientCountLabel(count)} recipient(s) now?`)) return;
      try {
        const { recipientCount } = (await scheduleNewsletter({ id })) as { recipientCount: number };
        toast.success(`Sending to ${recipientCount} ${recipientCount === 1 ? "person" : "people"}. This page shows when it is done.`);
        resetForm(); setView("list");
      } catch (error) {
        toast.error(serverMessage(error, "The newsletter could not be sent. Please try again."));
      }
    } finally {
      sendingNow.current = false;
      setSendBusy(false);
    }
  };

  const handleTryAgain = async (nl: Newsletter) => {
    try {
      await reopenNewsletter({ id: nl._id });
      startEdit(nl);
    } catch (error) {
      toast.error(serverMessage(error, "The change could not be saved. Please try again."));
    }
  };

  const handleSchedule = async (id: Id<"newsletters">) => {
    if (!scheduleDate || !scheduleTime) { toast.error("Please select a date and time."); return; }
    const scheduledAt = new Date(`${scheduleDate}T${scheduleTime}`).getTime();
    if (scheduledAt <= Date.now()) { toast.error("Scheduled time must be in the future."); return; }
    // Like Send now: what is on the screen is saved first, so the scheduled newsletter is the one shown.
    if (sendingNow.current) return;
    sendingNow.current = true;
    setSendBusy(true);
    try {
      try {
        await saveForm(id);
      } catch (error) {
        toast.error(`Your changes could not be saved, so it was not scheduled. ${serverMessage(error, "Please try again.")}`);
        return;
      }
      try {
        await scheduleNewsletter({ id, scheduledAt });
      } catch (error) {
        toast.error(serverMessage(error, "The newsletter could not be scheduled. Please try again."));
        return;
      }
      setScheduleDate(""); setScheduleTime("");
    } finally {
      sendingNow.current = false;
      setSendBusy(false);
    }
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
        <button type="button" onClick={() => { resetForm(); setView("list"); }} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-on-surface-variant transition-colors hover:text-primary">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Newsletters
        </button>
        <h1 className="text-2xl text-primary">
          {view === "create" ? "New Newsletter" : "Edit Newsletter"}
        </h1>

        <div className="mt-6 space-y-6">
          <div>
            <Label htmlFor="newsletter-name" className="text-xs font-medium text-on-surface-variant mb-2 block">Name</Label>
            <Input id="newsletter-name" type="text" value={name} onChange={(e) => setName(e.target.value)} aria-describedby="newsletter-name-example" />
            <p id="newsletter-name-example" className="mt-1 text-xs text-on-surface-variant">For example: Monthly Update</p>
          </div>
          <div>
            <Label htmlFor="newsletter-subject" className="text-xs font-medium text-on-surface-variant mb-2 block">Subject Line</Label>
            <Input
              id="newsletter-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-describedby={`newsletter-subject-example ${mergeFieldHintIds("newsletter-subject")}`}
            />
            <p id="newsletter-subject-example" className="mt-1 text-xs text-on-surface-variant">For example: Your monthly real estate update</p>
            <MergeFieldHints id="newsletter-subject" text={subject} />
          </div>
          <div>
            <Label htmlFor="newsletter-body" className="text-xs font-medium text-on-surface-variant mb-2 block">Content</Label>
            <Textarea
              id="newsletter-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={12}
              className="font-mono text-sm"
              aria-describedby={`newsletter-body-html ${mergeFieldHintIds("newsletter-body")}`}
            />
            <p id="newsletter-body-html" className="mt-1 text-xs text-on-surface-variant">HTML works here.</p>
            <MergeFieldHints id="newsletter-body" text={body} />
          </div>

          {/* Recipients */}
          <div className="rounded-xl border border-border bg-surface-container-lowest p-6 space-y-4">
            <p className="text-xs font-medium text-on-surface-variant">Recipients</p>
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
                <Label htmlFor="newsletter-tags" className="text-xs font-medium text-on-surface-variant mb-2 block">Tags</Label>
                <Input
                  id="newsletter-tags"
                  type="text"
                  value={recipientTags}
                  onChange={(e) => setRecipientTags(e.target.value)}
                  aria-describedby="newsletter-tags-hint newsletter-tags-example"
                />
                <p id="newsletter-tags-hint" className="mt-1 text-xs text-on-surface-variant">Comma-separated tags</p>
                <p id="newsletter-tags-example" className="text-xs text-on-surface-variant">For example: Buyer, Seller, Open House</p>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" strokeWidth={1.5} />
              {serverRecipientCount ? (
                <span className="text-sm"><span className="font-semibold text-on-surface">{filteredRecipientCount}</span> eligible recipients</span>
              ) : (
                <span className="text-sm">Counting eligible recipients…</span>
              )}
            </div>
          </div>

          {/* Schedule (edit only) */}
          {view === "edit" && (
            <div className="rounded-xl border border-border bg-surface-container-lowest p-6 space-y-3">
              <p className="text-xs font-medium text-on-surface-variant">Schedule</p>
              <div className="flex gap-3">
                <Input type="date" aria-label="Send date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} />
                <Input type="time" aria-label="Send time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} />
              </div>
            </div>
          )}

          <div className="flex gap-3">
            {view === "create" ? (
              <Button onClick={handleCreate} disabled={!name.trim() || !subject.trim()}>Create Draft</Button>
            ) : (
              <>
                <Button onClick={handleUpdate} disabled={!name.trim() || !subject.trim()}>Save</Button>
                {editId && (
                  <>
                    <Button
                      variant="ghost"
                      onClick={() => void handleSendNow(editId)}
                      disabled={serverRecipientCount === undefined || sendBusy}
                      aria-describedby={serverRecipientCount === undefined ? "send-now-wait" : undefined}
                      className="gap-1 text-primary"
                    >
                      <Send className="h-4 w-4" strokeWidth={1.5} /> Send Now
                    </Button>
                    {serverRecipientCount === undefined && (
                      <span id="send-now-wait" className="self-center text-xs text-on-surface-variant">
                        Counting who will get it. Send Now works once the count is in.
                      </span>
                    )}
                    {scheduleDate && scheduleTime && (
                      <Button variant="ghost" onClick={() => void handleSchedule(editId)} disabled={sendBusy} className="gap-1 text-primary">
                        <Clock className="h-4 w-4" strokeWidth={1.5} /> Schedule
                      </Button>
                    )}
                  </>
                )}
              </>
            )}
            <Button variant="ghost" onClick={() => { resetForm(); setView("list"); }}>Cancel</Button>
          </div>
        </div>
      </div>
    );
  }

  // ─── List View ─────────────────────────────────────
  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Newsletters</h1>
          <p className="mt-1.5 text-sm text-on-surface-variant">Create and send email newsletters to your contacts.</p>
        </div>
        <Button onClick={() => setView("create")} className="gap-2">
          <Plus className="h-4 w-4" strokeWidth={1.5} /> New Newsletter
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="border-b border-border">
        <div className="flex flex-wrap gap-x-7 gap-y-1">
          {(["all", "draft", "scheduled", "sent"] as const).map((s) => (
            <button key={s} type="button" onClick={() => {/* status filter TBD */}}
              className="-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors border-transparent text-on-surface-variant hover:text-primary">
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {newsletters?.map((nl: Newsletter) => (
          <div key={nl._id} className="rounded-xl bg-card px-5 py-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3">
                  <p className="font-display text-lg font-normal text-on-surface">{nl.name}</p>
                  <span className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium capitalize ${STATUS_STYLES[nl.status] ?? ""}`}>
                    {nl.status}
                  </span>
                </div>
                <p className="mt-1 text-sm text-on-surface-variant truncate">Subject: {nl.subject}</p>
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-on-surface-variant">
                  {nl.recipientCount !== undefined && (
                    <span className="flex items-center gap-1"><Users className="h-3 w-3" strokeWidth={1.5} /> {newsletterRecipientsLabel(nl)}</span>
                  )}
                  {nl.sentAt && <span>Sent {formatDate(nl.sentAt)}</span>}
                  {nl.scheduledAt && nl.status === "scheduled" && (
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" strokeWidth={1.5} /> {formatDate(nl.scheduledAt)}</span>
                  )}
                  {sendingLine(nl) && <span role="status">{sendingLine(nl)}</span>}
                  {nl.stats && (
                    <span className="flex items-center gap-1"><BarChart3 className="h-3 w-3" strokeWidth={1.5} /> {nl.stats.opens} opens, {nl.stats.clicks} clicks</span>
                  )}
                </div>
              </div>
              <div className="flex gap-2 ml-4">
                {nl.status === "failed" && !(nl.stats?.sent ?? 0) && (
                  <Button size="sm" variant="ghost" onClick={() => void handleTryAgain(nl)} className="rounded-md text-primary">
                    Edit and try again
                  </Button>
                )}
                {nl.status === "draft" && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(nl)} className="rounded-md gap-1 text-primary">
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => removeNewsletter({ id: nl._id })} className="rounded-md text-error/60 hover:text-error">
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
        {newsletters?.length === 0 && (
          <div className="flex flex-col items-center px-4 py-16 text-center">
            <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50"><Newspaper className="h-7 w-7 text-gold-deep" strokeWidth={1.25} /></div>
            <h3 className="font-display text-xl font-normal text-on-surface">No Newsletters Yet</h3>
            <p className="mt-1.5 max-w-sm text-sm text-on-surface-variant">Create your first newsletter to engage your contacts.</p>
          </div>
        )}
        {newsletters === undefined && <p className="py-12 text-center text-sm text-on-surface-variant">Loading...</p>}
      </div>
    </div>
  );
}
