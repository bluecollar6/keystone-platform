"use client";
import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCanEdit } from "@/hooks/use-can-edit";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id, Doc } from "../../../convex/_generated/dataModel";
import { LOG_LIMITS } from "../../../convex/lib/lastContacted";
import { STAGE_LABELS } from "../../../convex/lib/propertyStages";
import {
  TAG_LIMITS,
  TAG_SEPARATE_HINT,
  joinTags,
  knownSpellings,
  tagKey,
  tagLimitProblem,
  tagSuggestions,
  tagsFromText,
  withTags,
} from "../../../convex/lib/tagText";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { featureOn } from "@/lib/feature-readiness";
import { bouncedLine } from "@/lib/email-bounce";
import { VerificationBadges } from "./verification-badges";
import { ContactActivity } from "./contact-activity";
import { ContactTextingConsent, type TextingConsent } from "./contact-texting-consent";
import { ContactComposeEmail } from "./contact-compose-email";
import { ContactEmailChoice } from "./contact-email-choice";
import { ContactRecent } from "./contact-recent";
import type { CallDraft } from "./communication-timeline";
const ContactForm = dynamic(
  () => import("./contact-form").then((m) => m.ContactForm),
  { loading: () => <p role="status" className="text-sm text-muted-foreground">Loading contact form…</p> },
);
const Timeline = dynamic(
  () => import("./communication-timeline").then((m) => m.CommunicationTimeline),
  { loading: () => <p role="status" className="text-sm text-muted-foreground">Loading timeline…</p> },
);
const Deals = dynamic(
  () => import("./contact-deals").then((m) => m.ContactDeals),
  { loading: () => <p role="status" className="text-sm text-muted-foreground">Loading their deals…</p> },
);
const SMSCompose = dynamic(() =>
  import("./sms-compose-panel").then((m) => m.SMSComposePanel),
);
const date = (value?: number) =>
  value
    ? new Date(value).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not recorded";
/**
 * Under an address that hard-bounced: when, and for an editor a way to clear the mark once the person has
 * confirmed the address. Clearing is kept as a note on the contact with who did it and when.
 */
function BounceLine({
  contactId,
  name,
  address,
  at,
  canEdit,
}: {
  contactId: Id<"contacts">;
  name: string;
  address: string;
  at: number;
  canEdit: boolean;
}) {
  const clear = useMutation(api.emailBounces.clear);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const explainId = useId();
  const confirmButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // The cursor goes to "Yes, clear it" when the question opens, and back to the opener on Cancel.
  const focusNext = useRef<"confirm" | "opener" | null>(null);
  useEffect(() => {
    const target = focusNext.current === "confirm" ? confirmButton.current : focusNext.current === "opener" ? opener.current : null;
    if (target) {
      focusNext.current = null;
      target.focus();
    }
  });
  const confirm = async () => {
    setSaving(true);
    try {
      await clear({ contactId, address });
      toast.success(`The bounce on ${address} was cleared.`);
    } catch {
      toast.error("The change could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mt-0.5">
      <p className="text-xs leading-5 text-destructive">{bouncedLine(at)}</p>
      {canEdit && !confirming ? (
        <button
          ref={opener}
          type="button"
          className="text-xs font-medium text-primary hover:underline"
          onClick={() => {
            focusNext.current = "confirm";
            setConfirming(true);
          }}
        >
          The address is right: clear this
        </button>
      ) : null}
      {canEdit && confirming ? (
        <div className="mt-1.5 space-y-2">
          <p id={explainId} className="text-xs leading-5 text-muted-foreground">
            Only do this if {name} confirmed this is their address. The email service may still refuse it until it delivers
            again.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={confirmButton}
              size="sm"
              variant="outline"
              aria-describedby={explainId}
              disabled={saving}
              onClick={() => void confirm()}
            >
              Yes, clear it
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                focusNext.current = "opener";
                setConfirming(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Person({
  name,
  email,
  phone,
  label,
  bounce,
  note,
}: {
  name: string;
  email?: string;
  phone?: string;
  label: string;
  /** When the email service last reported this address as a hard bounce, and who may clear it. */
  bounce?: { contactId: Id<"contacts">; at: number; canEdit: boolean };
  /** A line under the details, in the muted style (a further household member's: nothing is sent to them). */
  note?: string;
}) {
  return (
    <section className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <h3 className="mb-2 mt-1 break-words font-display text-[1.0625rem] leading-6 font-normal">{name}</h3>
      {email ? (
        <a
          href={`mailto:${email}`}
          className="block break-all text-sm leading-7 decoration-gold/60 hover:underline"
        >
          {email}
        </a>
      ) : (
        <p className="text-sm leading-7 text-muted-foreground/80">No email recorded</p>
      )}
      {email && bounce ? (
        <BounceLine contactId={bounce.contactId} name={name} address={email} at={bounce.at} canEdit={bounce.canEdit} />
      ) : null}
      {phone ? (
        <a
          href={`tel:${phone}`}
          className="block text-sm leading-7 tabular-nums decoration-gold/60 hover:underline"
        >
          {phone}
        </a>
      ) : (
        <p className="text-sm leading-7 text-muted-foreground/80">No phone recorded</p>
      )}
      {note ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p> : null}
    </section>
  );
}
function Address({
  label,
  value,
}: {
  label: string;
  value?: Doc<"contacts">["mailingAddress"];
}) {
  return (
    <section className="min-w-0">
      <h3 className={`${LABEL} mb-3`}>{label}</h3>
      {value ? (
        <p className="break-words text-sm leading-7">
          {value.street}
          <br />
          {[value.city, [value.state, value.zip].filter(Boolean).join(" ")]
            .filter(Boolean)
            .join(", ")}
        </p>
      ) : (
        <p className="text-sm leading-7 text-muted-foreground/80">No address recorded</p>
      )}
    </section>
  );
}
/** Small tracked capitals: the label above each group of details. */
const LABEL = "text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground";
function revealTaskTitle(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus({ preventScroll: true });
  input.scrollIntoView?.({ block: "center", behavior: "instant" });
}

const SOURCE_LABELS: Record<string, string> = {
  website: "Came from your website",
  openHouse: "Met at an open house",
  referral: "Referral",
  socialMedia: "Social media",
  manual: "Someone you already knew",
  other: "Other",
};

/** The tabs (contactTabs) a page can be opened on by the address's `show`; "details" is the first tab's name for it. */
const TAB_VALUES = ["household", "timeline", "activity", "deals"];
function startingTab(show: string | null | undefined, onDeals: boolean): string {
  if (!featureOn("contactTabs")) return "household";
  const asked = show === "details" ? "household" : (show ?? (onDeals ? "deals" : ""));
  if (asked === "deals") return featureOn("transactions") ? "deals" : "household";
  return TAB_VALUES.includes(asked) ? asked : "household";
}

/**
 * `onDeals` opens the page on the Deals tab, when there is one: back from starting a deal. `show`: the tab in the
 * address, so Back from a deal opened here lands on the tab the person was on. Both only while the tabs are on.
 */
export function ContactDetails({ contactId, onDeals = false, show }: { contactId: Id<"contacts">; onDeals?: boolean; show?: string | null }) {
  const router = useRouter();
  // The workspace's own tags: suggested in the New tag box, and the spelling a typed tag is saved in (E-f3).
  const tagList = useAuthedQuery(api.tags.list) as { tags: { name: string; count: number }[] } | undefined;
  const contact = useAuthedQuery(api.contacts.get, { id: contactId }) as
    | Doc<"contacts">
    | null
    | undefined;
  // Asked only once the person is found: a mistyped or stale link would be refused, and the page could not say so.
  const known = contact ? { contactId } : "skip";
  const textingConsent = useAuthedQuery(api.consent.forContact, known) as TextingConsent | null | undefined;
  const canEdit = useCanEdit();
  const [tab, setTab] = useState(() => startingTab(show, onDeals));
  // The tab opened goes in the address in place of the one before, so Back is not one step per tab.
  const pickTab = (value: string) => {
    setTab(value);
    if (!featureOn("contactTabs")) return;
    const address = new URL(window.location.href);
    address.searchParams.set("show", value === "household" ? "details" : value);
    window.history.replaceState(window.history.state, "", address);
  };
  // A call being written on the Timeline, kept here as the note's words are, so another tab and back keeps it.
  const [callDraft, setCallDraft] = useState<CallDraft | null>(null);
  // "See all notes" opens the Timeline on its notes; each press counts, so it starts afresh even when already open.
  const [notesAsked, setNotesAsked] = useState(0);
  const [editing, setEditing] = useState(false);
  const [composingText, setComposingText] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [tag, setTag] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const taskTitleInput = useRef<HTMLInputElement>(null);
  const openTask = () => {
    setTaskOpen(true);
    revealTaskTitle(taskTitleInput.current);
  };
  useEffect(() => {
    if (!taskOpen) return;
    revealTaskTitle(taskTitleInput.current);
  }, [taskOpen]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDate, setTaskDate] = useState("");
  const notes = useAuthedQuery(api.communicationLog.recentNotes, known) as
    | { _id: Id<"communications">; body: string; createdAt: number }[]
    | undefined;
  const tasks = useAuthedQuery(api.tasksCrud.list, contact ? { linkedContactId: contactId } : "skip") as Doc<"tasks">[] | undefined;
  const addNote = useMutation(api.communicationLog.addNote);
  const updateTags = useMutation(api.contacts.updateTags);
  const remove = useMutation(api.contacts.remove);
  const createTask = useMutation(api.tasksCrud.create);
  const updateTask = useMutation(api.tasksCrud.update);
  const pendingTasks = (tasks ?? [])
    .filter((t) => t.status !== "completed")
    .sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));
  const attempt = async (
    work: () => Promise<unknown>,
    success?: () => void,
    done?: string,
  ) => {
    setSaving(true);
    try {
      await work();
      success?.();
      if (done) toast.success(done);
    } catch {
      toast.error("The change could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };
  if (contact === undefined)
    return (
      <p role="status" className="py-10 text-sm text-muted-foreground sm:px-2">
        Loading contact…
      </p>
    );
  if (!contact)
    return (
      <div className="py-10 sm:px-2 sm:py-16">
        <h2 className="text-2xl">Contact not found</h2>
        <span aria-hidden="true" className="gold-rule mt-4" />
        <p className="mt-4 max-w-md text-sm leading-6 text-muted-foreground">
          It may have been removed or belongs to a different workspace.
        </p>
        <Link
          href="/dashboard/contacts"
          className="mt-5 inline-block text-sm font-medium text-primary underline decoration-gold/60"
        >
          Return to contacts
        </Link>
      </div>
    );
  // What is wrong with the New tag box, said under it while Add is greyed: only commas, or over the caps.
  const tagProblem =
    tag.trim() && tagsFromText(tag).length === 0 ? TAG_LIMITS.noTag : tagLimitProblem(contact.tags ?? [], withTags(contact.tags ?? [], tag, knownSpellings(tagList?.tags ?? [])));
  // A hard bounce counts only while that address is still on the contact, so changing the email clears it.
  const bounceOf = (email: string | undefined) => {
    const at = email ? contact.emailBounces?.find((bounce) => bounce.address === email.trim().toLowerCase())?.at : undefined;
    return at === undefined ? undefined : { contactId, at, canEdit };
  };
  if (editing)
    return (
      <div className="max-w-3xl rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
        <h2 className="text-2xl">Edit contact</h2>
        <span aria-hidden="true" className="gold-rule mb-7 mt-4" />
        <ContactForm
          contact={contact}
          onSave={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  return (
    <div className="grid min-w-0 gap-10 xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-12">
      <article className="min-w-0">
        <div className="flex items-center gap-4 sm:gap-5">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gold-wash font-display text-lg uppercase tracking-wide text-gold-deep ring-1 ring-gold/30 sm:h-16 sm:w-16 sm:text-xl"
          >
            {contact.primaryName
              .split(" ")
              .map((s) => s[0])
              .join("")
              .slice(0, 2)}
          </div>
          {/* The short gold rule is this block's own ::after, so the page's elements stay as they were. */}
          <div className="min-w-0 after:mt-4 after:block after:h-px after:w-12 after:bg-gold after:content-['']">
            <h2 className="break-words text-display-lg">
              {contact.primaryName}
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {/* With more members (lib/household) everyone shown is counted; with none or one, as it always was. */}
              {contact.moreHousehold?.length
                ? `Household · ${1 + (contact.spouseName || contact.spouseEmail || contact.spousePhone ? 1 : 0) + contact.moreHousehold.length} people`
                : contact.spouseName
                  ? "Household · 2 people"
                  : "Contact details"}
              {contact.source
                ? ` · ${SOURCE_LABELS[contact.source] ?? contact.source}`
                : ""}
            </p>
          </div>
        </div>
        {contact.unsubscribed && (
          <p
            role="status"
            className="mt-6 rounded-lg bg-warning-container px-4 py-3 text-sm leading-6 text-warning"
          >
            Unsubscribed from marketing. Contact details remain available for
            reference.
          </p>
        )}
        {!canEdit && (
          <p className="mt-5 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Read-only access</p>
        )}
        <div className="mb-8 mt-6 flex flex-wrap items-center gap-2 border-b pb-8">
          <Button variant="outline" disabled={!canEdit} onClick={() => setNoteOpen(true)}>
            Add note
          </Button>
          <Button
            variant="outline"
            disabled={!canEdit}
            aria-expanded={taskOpen}
            aria-controls="household-task"
            onClick={openTask}
          >
            Create task
          </Button>
          <Button
            variant="ghost"
            disabled={!canEdit}
            onClick={() => setEditing(true)}
          >
            Edit contact
          </Button>
        </div>
        {taskOpen && (
          <form
            id="household-task"
            className="mb-8 max-w-xl space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]"
            onSubmit={(event) => {
              event.preventDefault();
              const due = taskDate ? new Date(taskDate).getTime() : undefined;
              if (due !== undefined && !Number.isFinite(due)) return;
              void attempt(
                () =>
                  createTask({
                    title: taskTitle.trim(),
                    linkedContactId: contactId,
                    dueDate: due,
                  }),
                () => {
                  setTaskOpen(false);
                  setTaskTitle("");
                  setTaskDate("");
                },
                "Follow-up added",
              );
            }}
          >
            <label className="block text-sm font-medium">
              Task title
              <Input
                ref={taskTitleInput}
                className="mt-1.5"
                value={taskTitle}
                required
                onChange={(e) => setTaskTitle(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Due date
              <Input
                type="datetime-local"
                className="mt-1.5"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={saving || !taskTitle.trim() || !canEdit}
              >
                Save task
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setTaskOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setNotesAsked(0);
            pickTab(String(value));
          }}
        >
          {featureOn("contactTabs") && (
            <div className="mb-6 overflow-x-auto">
              <TabsList>
                <TabsTrigger value="household">Details</TabsTrigger>
                <TabsTrigger value="timeline">Timeline</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
                {/* Every deal leads to the Deals screens, so they are here only when those are. */}
                {featureOn("transactions") && <TabsTrigger value="deals">Deals</TabsTrigger>}
              </TabsList>
            </div>
          )}
          <TabsContent value="household" className="space-y-8 pt-0">
            <div>
              <h3 className={`${LABEL} mb-5`}>
                People & contact details
              </h3>
              <div className="grid gap-8 sm:grid-cols-2">
                <Person
                  name={contact.primaryName}
                  email={contact.primaryEmail}
                  phone={contact.primaryPhone}
                  label="Primary contact"
                  bounce={bounceOf(contact.primaryEmail)}
                />
                {(contact.spouseName ||
                  contact.spouseEmail ||
                  contact.spousePhone) && (
                  <Person
                    name={contact.spouseName ?? "Household member"}
                    email={contact.spouseEmail}
                    phone={contact.spousePhone}
                    label="Household member"
                    bounce={bounceOf(contact.spouseEmail)}
                  />
                )}
                {/* Further members are contact details only: no bounce, nothing sent to them. */}
                {contact.moreHousehold?.map((member, index) => (
                  <Person
                    key={index}
                    name={member.name}
                    email={member.email}
                    phone={member.phone}
                    label="Household member"
                    note="Kept as contact details. Nothing is sent to them."
                  />
                ))}
              </div>
            </div>
            <div className="grid gap-8 border-t pt-8 sm:grid-cols-2">
              <Address label="Mailing address" value={contact.mailingAddress} />
              <Address
                label="Secondary address"
                value={contact.secondaryAddress}
              />
            </div>
            <div className="flex flex-wrap gap-x-14 gap-y-5 border-t pt-8 text-sm">
              <div>
                <p className={`${LABEL} mb-1.5`}>
                  Last contacted
                </p>
                <span className={contact.lastContactedAt ? "tabular-nums" : "text-muted-foreground/80"}>{date(contact.lastContactedAt)}</span>
              </div>
              <div>
                <p className={`${LABEL} mb-1.5`}>Added</p>
                <span className={contact.createdAt ? "tabular-nums" : "text-muted-foreground/80"}>{date(contact.createdAt)}</span>
              </div>
            </div>
            {featureOn("behaviouralScore") && <ContactRecent contactId={contactId} labelClass={LABEL} />}
            {contact.notes && (
              <section className="border-t pt-8">
                <h3 className={`${LABEL} mb-3`}>
                  Imported notes & additional details
                </h3>
                <p className="max-w-2xl whitespace-pre-wrap break-words text-sm leading-7 text-foreground/80">
                  {contact.notes}
                </p>
              </section>
            )}
            {canEdit && featureOn("verifyBadges") && (
              <VerificationBadges contactId={contactId} contact={contact} />
            )}
          </TabsContent>
          <TabsContent value="timeline" className="pt-6">
            {tab === "timeline" && (
              <Timeline
                key={notesAsked}
                contactId={contactId}
                onNotes={notesAsked > 0}
                name={contact.primaryName}
                draft={callDraft}
                onDraft={setCallDraft}
              />
            )}
          </TabsContent>
          <TabsContent value="activity" className="pt-6">
            {tab === "activity" && <ContactActivity contactId={contactId} />}
          </TabsContent>
          <TabsContent value="deals" className="pt-6">
            {tab === "deals" && <Deals contactId={contactId} />}
          </TabsContent>
        </Tabs>
      </article>
      <aside
        aria-label="Follow-up and notes"
        className="min-w-0 self-start rounded-xl bg-linen/50 p-5 ring-1 ring-foreground/[0.05] sm:p-6"
      >
        <section>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className={`${LABEL} mb-0`}>Next follow-up</h3>
            <Button
              variant="ghost"
              size="sm"
              disabled={!canEdit}
              aria-expanded={taskOpen}
              aria-controls="household-task"
              onClick={openTask}
            >
              Add task
            </Button>
          </div>
          {tasks === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading tasks…
            </p>
          ) : pendingTasks.length ? (
            pendingTasks.slice(0, 3).map((task) => (
              <label
                key={task._id}
                className="mb-4 flex items-start gap-3 text-sm last:mb-0"
              >
                <input
                  type="checkbox"
                  checked={task.status === "completed"}
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-label={`Complete ${task.title}`}
                  disabled={!canEdit || saving}
                  onChange={() =>
                    void attempt(
                      () => updateTask({ id: task._id, status: "completed" }),
                      undefined,
                      "Marked as done. You can find it under Tasks.",
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  <span className="block font-medium">{task.title}</span>
                  <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">
                    {task.dueDate
                      ? new Date(task.dueDate).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "No due date"}
                  </span>
                </span>
              </label>
            ))
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">
              Nothing scheduled. Add a task to remind yourself to reach out.
            </p>
          )}
        </section>
        <ContactProperties contactId={contactId} />
        <ContactOpenHouseVisits contactId={contactId} />
        <section className="mt-8 border-t pt-7">
          <h3 className={`${LABEL} mb-3`}>Recent notes</h3>
          {noteOpen && (
            <form
              className="mb-5 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void attempt(
                  () => addNote({ contactId, body: note.trim() }),
                  () => {
                    setNote("");
                    setNoteOpen(false);
                  },
                  "Note saved",
                );
              }}
            >
              <label
                className="block text-sm font-medium"
                htmlFor="household-note"
              >
                Note
              </label>
              <Textarea
                id="household-note"
                aria-describedby="household-note-help"
                autoFocus
                onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "center", behavior: "instant" })}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={4}
                maxLength={LOG_LIMITS.words}
                required
              />
              {/* A longer paste is cut at the limit, so reaching it is said, and read out. */}
              <p id="household-note-help" aria-live="polite" className="text-sm text-muted-foreground">
                {note.length >= LOG_LIMITS.words
                  ? `That is the most this holds (${LOG_LIMITS.words.toLocaleString("en-US")} characters).`
                  : `Up to ${LOG_LIMITS.words.toLocaleString("en-US")} characters.`}
              </p>
              <div className="flex gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || !note.trim() || !canEdit}
                >
                  Save note
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  size="sm"
                  onClick={() => setNoteOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
          {notes === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading notes…
            </p>
          ) : notes.length ? (
            notes.map((item) => (
              <div key={item._id} className="mb-5 border-l border-gold/40 pl-3.5 text-sm last:mb-0">
                <p className="mb-1 text-xs tabular-nums text-muted-foreground">
                  {date(item.createdAt)}
                </p>
                <p className="whitespace-pre-wrap break-words leading-6">
                  {item.body}
                </p>
              </div>
            ))
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">No notes yet. Use Add note to record a call, a meeting, or anything worth remembering.</p>
          )}
          {featureOn("contactTabs") && !!notes?.length && (
            <Button
              type="button"
              variant="link"
              className="mt-4 h-auto min-h-11 px-0 sm:min-h-8"
              onClick={() => {
                setNotesAsked((now) => now + 1);
                pickTab("timeline");
              }}
            >
              See all notes
            </Button>
          )}
        </section>
        {featureOn("contactCompose") && <ContactComposeEmail contact={contact} />}
        {featureOn("contactTexting") && (
          <section className="mt-8 space-y-2 border-t pt-7">
            <h3 className={`${LABEL} mb-3`}>Texting</h3>
            <Button
              className="w-full justify-start"
              variant="outline"
              disabled={
                !canEdit || !contact.primaryPhone || !!contact.unsubscribed || !textingConsent || !!textingConsent.blockedReason
              }
              onClick={() => setComposingText(true)}
            >
              Compose SMS
            </Button>
            <ContactTextingConsent contactId={contactId} consent={textingConsent} canEdit={canEdit} />
          </section>
        )}
        <section className="mt-8 border-t pt-7">
          <h3 className={`${LABEL} mb-3`}>Tags</h3>
          <div className="flex flex-wrap gap-1.5">
            {contact.tags?.map((value) => (
              <span
                key={value}
                className="inline-flex min-h-5 max-w-full items-center gap-0.5 rounded-md border border-border bg-secondary pl-2 text-xs font-medium text-secondary-foreground"
              >
                <span className="break-words">{value}</span>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={`Remove ${value} tag`}
                    disabled={saving}
                    className="rounded-sm px-1.5 text-muted-foreground transition-colors hover:text-destructive"
                    onClick={() =>
                      void attempt(
                        () =>
                          updateTags({
                            id: contactId,
                            tags: contact.tags?.filter((t) => t !== value) ?? [],
                          }),
                        undefined,
                        `Removed the ${value} tag`,
                      )
                    }
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          {canEdit && (
            <>
            <form
              className="mt-4 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                // "Buyer, Past Client" adds two tags; one the contact already has (capitals aside) is not added again.
                // The contact's own tags are sent back exactly as stored.
                const current = contact.tags ?? [];
                const next = withTags(current, tag, knownSpellings(tagList?.tags ?? []));
                const added = next.slice(current.length);
                if (tagProblem) return;
                if (added.length === 0) {
                  const typed = tagsFromText(tag);
                  if (typed.length) {
                    // Said in the contact's own spelling.
                    const named = typed.map((each) => current.find((have) => tagKey(have) === tagKey(each)) ?? each);
                    toast.success(`Already tagged as ${joinTags([...new Set(named)])}`);
                    setTag("");
                  }
                  return;
                }
                void attempt(
                  () => updateTags({ id: contactId, tags: next }),
                  () => setTag(""),
                  `Tagged as ${joinTags(added)}`,
                );
              }}
            >
              <Input
                aria-label="New tag"
                aria-describedby={tagProblem ? "contact-page-tag-hint contact-page-tag-problem" : "contact-page-tag-hint"}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                list="contact-page-tag-suggestions"
                autoComplete="off"
              />
              <datalist id="contact-page-tag-suggestions">
                {tagSuggestions(tagList?.tags ?? [], contact.tags ?? []).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={saving || tagsFromText(tag).length === 0 || Boolean(tagProblem)}
              >
                Add
              </Button>
            </form>
            <p id="contact-page-tag-hint" className="mt-1.5 text-xs text-muted-foreground">
              {TAG_SEPARATE_HINT} For example: Buyer, Past Client
            </p>
            {tagProblem ? (
              <p id="contact-page-tag-problem" className="mt-1.5 text-sm text-destructive">
                {tagProblem}
              </p>
            ) : null}
            </>
          )}
        </section>
        {/* Recording that they asked not to get marketing emails, with its record; it replaces the hidden toggle. */}
        <section className="mt-8 border-t pt-7">
          <h3 className={`${LABEL} mb-3`}>Marketing emails</h3>
          <ContactEmailChoice
            contactId={contactId}
            name={contact.primaryName}
            spouseName={contact.spouseName}
            hasMainEmail={Boolean(contact.primaryEmail)}
            hasHouseholdEmail={Boolean(contact.spouseEmail)}
            canEdit={canEdit}
          />
        </section>
        {canEdit && (
          <section className="mt-8 space-y-3 border-t pt-6">
            {confirmDelete ? (
              <div className="space-y-3">
                <p className="text-xs leading-5 text-muted-foreground">
                  Remove {contact.primaryName} and their notes for good? This
                  cannot be undone.
                </p>
                {contact.unsubscribed && contact.primaryEmail ? (
                  <p className="text-xs leading-5 text-muted-foreground">
                    Their request to stop marketing emails is kept: if this email address is added again, emails to it stay
                    stopped.
                  </p>
                ) : null}
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void attempt(
                      () => remove({ id: contactId }),
                      () => router.push("/dashboard/contacts"),
                      `${contact.primaryName} was removed`,
                    )
                  }
                >
                  Yes, remove
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                className="-ml-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                size="sm"
                variant="ghost"
                onClick={() => setConfirmDelete(true)}
              >
                Delete contact
              </Button>
            )}
          </section>
        )}
      </aside>
      {composingText && contact.primaryPhone && (
        <SMSCompose
          contactId={contactId}
          contactPhone={contact.primaryPhone}
          spousePhone={contact.spousePhone}
          contactName={contact.primaryName}
          onClose={() => setComposingText(false)}
        />
      )}
    </div>
  );
}

/** The newest open house visits shown before the button that shows the rest. */
const VISITS_AT_FIRST = 3;

/**
 * The open houses this person came to (typed in from the paper sign-in sheet), newest first, each a link to that
 * house's open house tool (A14). Shown only when there is one.
 */
function ContactOpenHouseVisits({ contactId }: { contactId: Id<"contacts"> }) {
  const found = useAuthedQuery(api.openHouseVisits.forContact, { contactId }) as
    | { visits: { _id: string; propertyId: Id<"properties">; address: string; archived: boolean; day: string }[]; more: boolean }
    | undefined;
  const [all, setAll] = useState(false);
  if (!found || found.visits.length === 0) return null;
  const shown = all ? found.visits : found.visits.slice(0, VISITS_AT_FIRST);
  const hidden = found.visits.length - shown.length;
  return (
    <section className="mt-8 border-t pt-7" aria-labelledby={`open-house-visits-${contactId}`}>
      <h3 id={`open-house-visits-${contactId}`} className={`${LABEL} mb-3`}>
        Open houses
      </h3>
      <ul className="space-y-2 text-sm leading-6">
        {shown.map((visit) => (
          <li key={visit._id}>
            Came to an open house:{" "}
            <Link href={`/dashboard/properties/${visit.propertyId}?show=openHouse`} className="font-medium text-primary underline-offset-4 hover:underline">
              {visit.address}
            </Link>
            , {visit.day}
            {visit.archived ? <span className="text-muted-foreground"> (archived house)</span> : null}
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <Button type="button" variant="ghost" size="sm" className="mt-2 px-0" onClick={() => setAll(true)}>
          {/* Past the newest 20 there are others not read here, so it is not "the other" visits then. */}
          {found.more ? `Show ${hidden} more` : `Show ${hidden === 1 ? "the other visit" : `the other ${hidden} visits`}`}
        </Button>
      ) : null}
      {all && found.more ? (
        <p className="mt-2 text-xs text-muted-foreground">These are the newest {found.visits.length}; older visits are on each house&apos;s list.</p>
      ) : null}
    </section>
  );
}

/** The properties this person is the seller of, each one click away. */
function ContactProperties({ contactId }: { contactId: Id<"contacts"> }) {
  const properties = useAuthedQuery(api.properties.forContact, { contactId }) as
    | { _id: Id<"properties">; address: string; city?: string; stage: keyof typeof STAGE_LABELS; listPrice?: number; archivedAt?: number }[]
    | undefined;
  if (!properties || properties.length === 0) return null;
  return (
    <section className="mt-8 border-t pt-7">
      <h3 className={`${LABEL} mb-3`}>Properties</h3>
      <ul className="space-y-2">
        {properties.map((property) => (
          <li key={property._id}>
            <Link href={`/dashboard/properties/${property._id}`} className="block rounded-lg border bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-gold/60 hover:bg-secondary-fixed">
              <span className="block font-medium">{property.address}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {[property.city, STAGE_LABELS[property.stage], property.archivedAt ? "Archived" : null].filter(Boolean).join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
