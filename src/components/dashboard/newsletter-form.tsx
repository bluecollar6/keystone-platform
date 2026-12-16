"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useConvex, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { LeftOutWhy, RecipientPeople } from "../../../convex/newsletters";
import { composeProblem } from "../../../convex/lib/marketingReady";
import { newsletterNameProblem, newsletterVersion } from "../../../convex/lib/newsletterText";
import { OTHER_WORKSPACE, isOtherWorkspace } from "../../../convex/lib/otherWorkspace";
import { bodyIsEmpty, templateProblem } from "../../../convex/lib/templateText";
import { MergeFieldHints, mergeFieldHintIds } from "@/components/dashboard/merge-field-hints";
import { NewsletterNotice, NewsletterPreview, type Sender } from "@/components/dashboard/newsletter-preview";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useKeptWhile } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { NEWSLETTER_DELETED, peopleLabel, sharingLine, whenLabel } from "@/lib/newsletter-recipients";
import { serverMessage } from "@/lib/server-message";
import { mergeFieldProblem } from "@/lib/template-variables";

export type Newsletter = Doc<"newsletters">;
type Count = { count: number; more: boolean; sharing?: number; people?: RecipientPeople };

/** Why nobody can get it when nobody at all is in the choice. */
const NOBODY: Record<"all" | "tags" | "manual", string> = {
  all: "You have no contacts yet.",
  tags: "Nobody has the tags ticked.",
  manual: "None of the people chosen are in your contacts any more.",
};

/**
 * Who gets it, by address: one with several people is one copy, and which of them it goes to is the send's to choose,
 * so it is not said.
 */
function getsLine(counted: Count, people: RecipientPeople): string {
  const named = people.gets.map((names, at) => {
    const others = people.getsOthers?.[at] ?? 0;
    const all = others > 0 ? [...names, others === 1 ? "1 other" : `${others.toLocaleString("en-US")} others`] : names;
    if (all.length === 1) return all[0];
    const who = all.length === 2 ? all.join(" or ") : `${all.slice(0, -1).join(", ")} or ${all[all.length - 1]}`;
    return `${who} (one shared address, one copy)`;
  });
  const rest = counted.more
    ? " and more"
    : counted.count > people.gets.length
      ? ` and ${(counted.count - people.gets.length).toLocaleString("en-US")} more`
      : "";
  return `Gets it: ${named.join(", ")}${rest}.`;
}

/** Those who share an address with someone counted and are not in the names above: said in one line, or "". */
function sharingNotNamed(counted: Count, people: RecipientPeople): string {
  const shown = people.gets.reduce((sum, names, at) => sum + names.length + (people.getsOthers?.[at] ?? 0) - 1, 0);
  return sharingLine(Math.max(0, (counted.sharing ?? 0) - shown));
}

/** Why someone chosen is left out, after their name. */
const LEFT_OUT: Record<LeftOutWhy, string> = {
  no_email: "no email address",
  asked_to_stop: "asked not to get emails",
  bounced: "their address bounced",
  address_stopped: "emails to their address were stopped",
};
/** Who it goes to. "manual" (the `people` named one by one) is only on older newsletters: kept, not offered. */
type Who = { filter: "all" | "tags" | "manual" | null; tags: string[]; people: Id<"contacts">[] };
type Copy = { name: string; subject: string; body: string; who: Who };
type Field = "name" | "subject" | "body" | "who";

export const NEWSLETTERS = "/dashboard/newsletters";
const BODY_BOX = "newsletter-body-box";
const EMPTY: Copy = { name: "", subject: "", body: "", who: { filter: null, tags: [], people: [] } };
const FIELDS: Field[] = ["name", "subject", "body", "who"];
const copyOf = (saved: Newsletter | null | undefined): Copy =>
  saved
    ? {
        name: saved.name,
        subject: saved.subject,
        body: saved.body,
        who: { filter: saved.recipientFilter ?? null, tags: saved.recipientTags ?? [], people: saved.recipientContactIds ?? [] },
      }
    : EMPTY;
const chosen = ({ filter, tags, people }: Who) => (filter === "tags" ? [...tags].sort() : filter === "manual" ? people : []);
const text = (copy: Copy, field: Field) => (field === "who" ? JSON.stringify([copy.who.filter, chosen(copy.who)]) : copy[field]);
const differs = (one: Copy, other: Copy, field: Field) => text(one, field) !== text(other, field);
const same = (one: Copy, other: Copy) => FIELDS.every((field) => !differs(one, other, field));

/** Judged by everything they say, not by being the same object: one read twice must not count as a change, over and over. */
export const sameNewsletter = (one: Newsletter | null | undefined, other: Newsletter | null | undefined) =>
  one === other || JSON.stringify(one) === JSON.stringify(other);

const hasPassed = (at: number) => at <= Date.now();
const CHANGED_MEANWHILE =
  "Nothing was sent: something was changed while it was being made ready. What you changed is still here. Press the button again when you are done.";

/** What became of it somewhere else while there are words here that are not saved: they can be saved as a new one. */
const KEEP = "They are still here: save them as a new newsletter";
const SECOND_EMAIL = "If you send that one to the same people, they get a second email.";
const ELSEWHERE: Record<"deleted" | Exclude<Newsletter["status"], "draft">, string> = {
  deleted:
    "This newsletter is not here any more. It may have been deleted somewhere else. What you wrote is still here: save it as a new newsletter to keep it.",
  sending: `This newsletter is being sent from somewhere else, without your changes. ${KEEP} to keep them. ${SECOND_EMAIL}`,
  sent: `This newsletter was sent somewhere else without your changes. ${KEEP} to keep them. ${SECOND_EMAIL}`,
  scheduled: `This newsletter was scheduled somewhere else without your changes. ${KEEP}, or take the scheduled one back first to change it.`,
  failed:
    "Someone tried to send this newsletter from somewhere else, and it was not sent. Your changes are still here: save them as a new newsletter to keep them.",
};

/** While another workspace is open: with words typed here, and with none. */
const HELD = {
  typed:
    "Another workspace is open now, so this newsletter cannot be saved here. What you wrote is still here. In the tab where you changed workspace, go back to the one you wrote this in: saving then comes on again by itself.",
  untyped:
    "Another workspace is open now, so nothing can be saved or sent here. In the tab where you changed workspace, go back to the one you opened this in: it all comes on again by itself.",
};

/** Why a save that names people one by one was refused, by the code the server gives, in words that say what to do; null when that is not why. */
function namedProblem(cause: unknown): string | null {
  const data: unknown = cause instanceof ConvexError ? cause.data : null;
  const code = typeof data === "object" && data !== null && "code" in data ? data.code : null;
  if (code === "person_gone") return "Someone chosen for this newsletter is no longer in your contacts. Choose who gets it again, then save.";
  // The server names only this workspace's own contact.
  return code === "person_stopped" ? `${serverMessage(cause, "Someone chosen asked not to get emails.")} Choose who gets it again, then save.` : null;
}

/** The same where the server does not say why (a live one does not). */
const MAYBE_NAMED =
  "The newsletter could not be saved. Someone chosen for it may no longer be in your contacts, or may have asked not to get emails. Choose who gets it again, then save.";

/** What is missing from the choice of who gets it, or null. */
const whoProblem = (who: Who): string | null =>
  who.filter === null ? "Choose who gets it." : who.filter === "tags" && who.tags.length === 0 ? "Choose at least one tag." : null;

/**
 * The one form for a new newsletter and for a draft: its name, subject, email and who gets it, with how it will look
 * and, once saved, sending it now or at a time. Sending always saves what is on the screen first and sends exactly
 * that: with anything changed since Send was pressed, nothing is sent and it says so. A change saved elsewhere is taken
 * in where nothing was typed here (a renamed tag, say) and said where there was.
 *
 * What is typed while a save is on its way stays in the form, not saved yet. A new newsletter then goes on here as the
 * draft it made, and opens on its own page, where it can be sent, once everything in it is saved.
 *
 * `newsletter`: undefined for a new one, null when it is not there. One deleted, sent or scheduled somewhere else while
 * it was open here keeps the form as long as there are words in it that were not saved, to save as a new draft (which
 * sends nothing); with none, `otherwise` is shown: what its page says of one that is not a draft. One only scheduled can
 * be taken back instead.
 *
 * `elsewhere`: another workspace is open than the one this was opened in. Nothing is saved, sent or chosen then, since
 * it would land there, and nothing the server says then is taken for this one's: the form goes on as this workspace
 * last had it. `workspace`: the one it was opened in, sent with a new one, which the server refuses if another is
 * open by then.
 */
export function NewsletterForm({
  newsletter: given,
  otherwise,
  elsewhere = false,
  workspace,
}: {
  newsletter?: Newsletter | null;
  otherwise?: ReactNode;
  elsewhere?: boolean;
  workspace?: Id<"organizations">;
}) {
  const router = useRouter();
  const [madeId, setMadeId] = useState<Id<"newsletters"> | null>(null);
  // Not asked for while another workspace is open: it is not there, which says nothing of it, and kept, that answer
  // would read as deleted on coming back until its own came.
  const madeNow = useAuthedQuery(api.newsletters.get, madeId && !elsewhere ? { id: madeId } : "skip") as Newsletter | null | undefined;
  // Once it has come back it stays known while the sign-in is being checked again.
  const [madeSeen, setMadeSeen] = useState<{ id: string; newsletter: Newsletter | null } | null>(null);
  const madeBefore = madeSeen !== null && madeSeen.id === madeId ? madeSeen.newsletter : undefined;
  const madeHere = madeNow === undefined ? madeBefore : madeNow;
  if (madeId !== null && madeHere !== undefined && !sameNewsletter(madeBefore, madeHere)) setMadeSeen({ id: madeId, newsletter: madeHere });
  // Not in the workspace open now says nothing of whether it was deleted, sent or changed in its own.
  const record = useKeptWhile(madeId ? madeHere : given, elsewhere);
  const newsletter = record?.status === "draft" ? record : undefined;
  // What it is now instead of a draft, or null.
  const became = record === undefined || record?.status === "draft" ? null : (record?.status ?? "deleted");
  // A draft opened on its own page: the only one that can be sent or deleted here.
  const own = newsletter !== undefined && madeId === null;
  const convex = useConvex();
  const create = useMutation(api.newsletters.create);
  const update = useMutation(api.newsletters.update);
  const schedule = useMutation(api.newsletters.schedule);
  const unschedule = useMutation(api.newsletters.unschedule);
  const remove = useMutation(api.newsletters.remove);
  // Not asked for while another workspace is open: its tags and address for replies are not this one's.
  const sender = useKeptWhile(useAuthedQuery(api.newsletters.sender, elsewhere ? "skip" : {}) as Sender | undefined, elsewhere);
  const tagList = useKeptWhile(
    useAuthedQuery(api.tags.list, elsewhere ? "skip" : {}) as { tags: Array<{ name: string; count: number }>; complete: boolean } | undefined,
    elsewhere,
  );

  const [loaded, setLoaded] = useState<Copy>(() => copyOf(given));
  const [form, setForm] = useState<Copy>(() => copyOf(given));
  // What was tried: saving needs less than sending, so it marks less.
  const [tried, setTried] = useState<"save" | "send" | null>(null);
  const [busy, setBusy] = useState<"saving" | "counting" | "sending" | "deleting" | "taking" | null>(null);
  const [error, setError] = useState("");
  const [later, setLater] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [asking, setAsking] = useState<{ count: Count; basedOn: string; edits: number; at?: number } | "delete" | null>(null);
  // The rich editor reads its text only when it is made, so it is made afresh when the email is taken from the server.
  const [editorKey, setEditorKey] = useState(0);
  const [focusEditor, setFocusEditor] = useState(false);
  // Not unsaved either when it went out, or waits to, with the very words on the screen.
  const changed = !same(form, loaded) && !(became && record && same(form, copyOf(record)));
  // The form as it is now, for work that takes a while.
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  }, [form]);
  // How many changes have been made here: work that takes a while sees whether there were any since it began.
  const edits = useRef(0);
  // This form's own send is what made it no longer a draft: that is no news from somewhere else.
  const [sentHere, setSentHere] = useState(false);
  if (sentHere && !became && busy === null) setSentHere(false);
  const away = madeId === null && became !== null && (!changed || sentHere || busy === "deleting");
  // Once it is no longer a draft, or is one again, whatever was under way here is over.
  const [wasDraft, setWasDraft] = useState(became === null);
  if (wasDraft !== (became === null)) {
    setWasDraft(became === null);
    setTried(null);
    setError("");
    setAsking(null);
    setLater(false);
    setDate("");
    setTime("");
  }
  // A question open when another workspace opens could not be answered: its button would do nothing.
  if (elsewhere && asking !== null && busy === null) setAsking(null);
  const notDraft = useRef(became !== null);
  useEffect(() => {
    notDraft.current = became !== null;
  }, [became]);
  // A new one was saved: its own page opens when nothing was changed while that was on its way. This page then stays on
  // the screen until it has loaded, and nothing can be typed or saved in it. One that is no longer a draft has only its
  // own page to show it.
  const [opening, setOpening] = useState(false);
  const leaving = (opening || became !== null) && madeId !== null && !changed && busy === null && !elsewhere;
  useEffect(() => {
    if (leaving) router.push(`${NEWSLETTERS}/${madeId}`);
  }, [leaving, madeId, router]);
  // Until the draft just made has come back, a save would make a second one.
  const off = busy !== null || leaving || (madeId !== null && madeHere === undefined);
  // Set at once, where `busy` waits for the next drawing: two quick presses do one thing.
  const working = useRef(false);
  // Work that ends with "leaving" never lets go: this page stays on the screen until the next one has loaded. While the
  // question is open only its own button does anything.
  const once = async (work: () => Promise<"leaving" | void>, answering = false) => {
    if (working.current || off || elsewhere || (asking !== null && !answering)) return;
    working.current = true;
    let end: "leaving" | void = undefined;
    try {
      end = await work();
    } finally {
      if (end !== "leaving") working.current = false;
    }
  };

  const take = (copy: Copy, next: Copy) => {
    if (differs(next, form, "body")) {
      setEditorKey((key) => key + 1);
      setFocusEditor(typeof document !== "undefined" && Boolean(document.getElementById(BODY_BOX)?.contains(document.activeElement)));
    }
    setLoaded(copy);
    setForm(next);
  };
  // Saved somewhere else since it was opened (another tab, or a tag renamed): what was not touched here follows it.
  const server = copyOf(newsletter);
  const moved = newsletter !== undefined && !off && asking === null ? FIELDS.filter((field) => differs(server, loaded, field)) : [];
  const clash = moved.some((field) => differs(form, loaded, field) && differs(form, server, field));
  if (moved.length > 0 && !clash) {
    const next = { ...form };
    for (const field of moved) if (!differs(form, loaded, field)) Object.assign(next, { [field]: server[field] });
    take(server, next);
  }

  // Only with the form on the screen: without it there is nowhere to ask, and links must work.
  const leaveWarning = useLeaveWarning(changed && !away && busy !== "deleting", "What you changed in this newsletter is lost if you leave now.");

  const subjectBox = useRef<HTMLInputElement>(null);
  const subjectTouched = useRef(false);
  const insertInBody = useRef<((text: string) => void) | null>(null);
  const onInsertReady = useCallback((insert: ((text: string) => void) | null) => {
    insertInBody.current = insert;
  }, []);
  const edit = (change: (now: Copy) => Copy) => {
    edits.current += 1;
    setForm(change);
  };
  const setWhen = (set: (value: string) => void) => (event: ChangeEvent<HTMLInputElement>) => {
    edits.current += 1;
    set(event.target.value);
  };
  const set = (field: "name" | "subject" | "body") => (value: string) => edit((now) => ({ ...now, [field]: value }));
  const setWho = (who: Partial<Who>) => edit((now) => ({ ...now, who: { ...now.who, ...who } }));
  const insertInSubject = (token: string) => {
    const box = subjectBox.current;
    const start = (subjectTouched.current ? box?.selectionStart : null) ?? form.subject.length;
    const end = (subjectTouched.current ? box?.selectionEnd : null) ?? start;
    flushSync(() => set("subject")(form.subject.slice(0, start) + token + form.subject.slice(end)));
    box?.focus();
    box?.setSelectionRange(start + token.length, start + token.length);
  };

  // Saving a draft needs only its name; sending needs the rest.
  const subjectProblem = templateProblem("subject", form.subject);
  const problems: Record<Field, string | null> = {
    name: newsletterNameProblem(form.name),
    subject: subjectProblem,
    body: subjectProblem ? composeProblem("Hi", form.body) : composeProblem(form.subject, form.body),
    who: whoProblem(form.who),
  };
  // A draft may be unfinished, but what is there has to fit.
  const saveProblems: Record<Field, string | null> = {
    name: problems.name,
    subject: form.subject.trim() ? problems.subject : null,
    body: bodyIsEmpty(form.body) ? null : problems.body,
    who: null,
  };
  const cannotFill = mergeFieldProblem(form.subject) ?? mergeFieldProblem(form.body);
  const shown = (field: Field) => (tried ? (tried === "send" ? problems : saveProblems)[field] : null);

  const choice = {
    ...(form.who.filter ? { recipientFilter: form.who.filter } : {}),
    ...(form.who.filter === "tags" ? { recipientTags: form.who.tags } : {}),
  };
  // The people chosen one by one, which cannot be changed here.
  const named = form.who.filter === "manual" ? { recipientContactIds: form.who.people } : {};
  // Only one that does not have them has to be told who they are: they are checked again each time, and one who asked to
  // stop since would have the whole save refused.
  const naming = form.who.filter === "manual" && (!newsletter || JSON.stringify(newsletter.recipientContactIds ?? []) !== JSON.stringify(form.who.people));
  const counted = useAuthedQuery(
    api.newsletters.getRecipientCount,
    problems.who || elsewhere
      ? "skip"
      : { ...choice, ...named },
  ) as Count | undefined;
  // Who they are, from the same count (an older server gives only the number).
  const whoNamed = problems.who || elsewhere ? undefined : counted?.people;
  // Nobody at all in the choice, as against everyone in it being left out (which the names say, person by person).
  // Not past the most the count reads: those not read could be in the choice.
  const nobodyWhy = whoNamed && counted?.count === 0 && !counted.more && whoNamed.inChoice === 0 && form.who.filter ? NOBODY[form.who.filter] : "";
  // Shown as the first real person it goes to, instead of the example: only ever one from this count.
  const [asPerson, setAsPerson] = useState(false);
  const firstPerson = whoNamed?.first;

  const tagNames = [...new Set([...(tagList?.tags ?? []).filter((tag) => tag.count > 0).map((tag) => tag.name), ...form.who.tags])];
  const tagCount = (name: string) => tagList?.tags.find((tag) => tag.name === name)?.count ?? 0;

  /**
   * Saves what is on the screen (over the version it was opened from, or as a new draft); gives the saved version back,
   * and whether the form now says something else: what was changed while it was on its way is kept, as not saved yet.
   */
  async function save(): Promise<{ version: string; since: boolean }> {
    const sent = { ...form, name: form.name.trim(), subject: form.subject.trim() };
    const words = { name: sent.name, subject: sent.subject, body: sent.body };
    const to = { ...choice, ...(naming ? named : {}) };
    if (newsletter) await update({ id: newsletter._id, ...words, ...to, basedOn: newsletterVersion(newsletter) });
    else setMadeId(await create({ ...words, ...to, ...(workspace ? { workspace } : {}) }));
    const kept = (now: Copy): Copy => ({
      ...now,
      name: now.name === form.name ? sent.name : now.name,
      subject: now.subject === form.subject ? sent.subject : now.subject,
    });
    setLoaded(sent);
    setForm(kept);
    // As the server now has it: the tags stay saved while another choice is made.
    return { version: newsletter ? newsletterVersion({ ...newsletter, ...words, ...to }) : "", since: !same(kept(latest.current), sent) };
  }

  async function submit() {
    setError("");
    if (FIELDS.some((field) => saveProblems[field])) {
      setTried("save");
      setError("The draft was not saved. What to change is marked above.");
      return;
    }
    setBusy("saving");
    try {
      const { since } = await save();
      const done = became ? "Saved as a new draft. Nothing was sent." : "Draft saved";
      toast.success(
        since ? `${became ? done : "Draft saved."} What you changed since is not saved yet.` : own || became ? done : "Draft saved. Next: send it now, or pick a time.",
      );
      if (!own && !since) setOpening(true);
    } catch (cause) {
      // A draft that was sent or deleted meanwhile: the form says that itself, and what to do with the words.
      if (!newsletter || !notDraft.current) {
        setError(
          isOtherWorkspace(cause)
            ? OTHER_WORKSPACE
            : (namedProblem(cause) ?? serverMessage(cause, naming ? MAYBE_NAMED : "The newsletter could not be saved. Try again.")),
        );
      }
    }
    setBusy(null);
  }

  /** One scheduled somewhere else is a draft again: the form goes on with it, and with what was typed here. */
  async function takeBack(id: Id<"newsletters">) {
    setError("");
    setBusy("taking");
    try {
      await unschedule({ id });
      toast.success("Taken back. It is a draft again and will not be sent until you send it.");
    } catch {
      // Not the server's words, which say to reload: that would lose what was typed.
      setError("It was not taken back. It may have started sending already. What you wrote is still here.");
    } finally {
      setBusy(null);
    }
  }

  // Why it cannot be sent at all now; what is missing from the form is said in the form when Send is pressed.
  const blocked =
    sender === undefined
      ? "Checking whether newsletters can be sent…"
      : sender.problems.length > 0 || !sender.repliesTo
        ? "Nothing can be sent yet. The top of this page says what is missing."
        : null;

  /** Saves, counts who the saved newsletter goes to, then asks. Nothing is sent before the agent says so. */
  async function askToSend(at?: number) {
    setError("");
    if (FIELDS.some((field) => problems[field]) || cannotFill) {
      setTried("send");
      setError(cannotFill ?? "Some things are missing. They are marked above.");
      return;
    }
    if (!newsletter) return;
    setBusy("saving");
    const before = edits.current;
    try {
      const basedOn = changed || clash ? (await save()).version : newsletterVersion(newsletter);
      setBusy("counting");
      const count = (await convex.query(api.newsletters.getSendCount, { id: newsletter._id })) as Count;
      // Sent, scheduled or deleted somewhere else meanwhile: there is nothing to ask, and the page says so.
      if (notDraft.current) return;
      // What would be sent is the saved one, which is not what is on the screen any more.
      if (edits.current !== before) {
        setError(CHANGED_MEANWHILE);
        return;
      }
      if (count.count === 0 && !count.more) {
        setError("No one chosen can get an email right now (no email address, asked not to get emails, or their address bounced). Choose someone else.");
        return;
      }
      setAsking({ count, basedOn, edits: before, ...(at === undefined ? {} : { at }) });
    } catch (cause) {
      if (!notDraft.current) setError(`Nothing was sent. ${namedProblem(cause) ?? serverMessage(cause, "Try again.")}`);
    } finally {
      setBusy(null);
    }
  }

  function askToSchedule() {
    setError("");
    const at = date && time ? new Date(`${date}T${time}`).getTime() : Number.NaN;
    if (Number.isNaN(at)) setError("Choose the day and the time first.");
    else if (hasPassed(at)) setError("Choose a time that has not passed yet.");
    else void once(() => askToSend(at));
  }

  async function send(id: Id<"newsletters">, confirmed: { basedOn: string; edits: number; at?: number }) {
    if (edits.current !== confirmed.edits) {
      setAsking(null);
      setError(CHANGED_MEANWHILE);
      return;
    }
    if (confirmed.at !== undefined && hasPassed(confirmed.at)) {
      setAsking(null);
      setError(`It was not scheduled: ${whenLabel(confirmed.at)} passed while you were being asked. Choose a later time.`);
      return;
    }
    setBusy("sending");
    setSentHere(true);
    try {
      await schedule({ id, basedOn: confirmed.basedOn, ...(confirmed.at === undefined ? {} : { scheduledAt: confirmed.at }) });
      // The page now shows it sending, or waiting for its time.
      toast.success(confirmed.at === undefined ? "Sending. This page shows how far it has got." : `Scheduled for ${whenLabel(confirmed.at)}`);
    } catch (cause) {
      setSentHere(false);
      setError(`Nothing was sent. ${serverMessage(cause, "Try again.")}`);
    } finally {
      setAsking(null);
      setBusy(null);
    }
  }

  async function removeIt(id: Id<"newsletters">): Promise<"leaving" | void> {
    setBusy("deleting");
    try {
      await remove({ id });
      // Said on the list it goes back to, in the page, not in a message that goes away.
      try {
        window.sessionStorage.setItem(NEWSLETTER_DELETED, newsletter?.name ?? "");
      } catch {
        // Storage turned off: the list then says nothing, and the newsletter is gone from it.
      }
      router.push(NEWSLETTERS);
      return "leaving";
    } catch (cause) {
      setBusy(null);
      setAsking(null);
      setError(serverMessage(cause, "The newsletter could not be deleted. Try again."));
    }
  }

  const problemLine = (field: Field) =>
    shown(field) ? (
      <p id={`newsletter-${field}-problem-line`} className="text-xs font-medium text-error">
        {shown(field)}
      </p>
    ) : null;
  const describedBy = (field: Field, extra: string) => (shown(field) ? `${extra} newsletter-${field}-problem-line` : extra);
  const confirm = asking === "delete" ? null : asking;
  const people = confirm ? peopleLabel(confirm.count) : "";
  // Why the buttons are off while something is under way.
  const underWay =
    busy === "saving"
      ? "Saving what is on this page. One moment."
      : busy === "counting"
        ? "Counting who gets it. One moment."
        : busy === "taking"
          ? "Taking it back. One moment."
          : null;
  const sendNote = elsewhere ? "newsletter-elsewhere" : "newsletter-send-note";
  const whyOff = elsewhere ? "newsletter-elsewhere" : !underWay ? undefined : own ? "newsletter-send-note" : busy === "taking" ? "newsletter-take-note" : undefined;
  // Scheduled somewhere else, with words here that are not in it: it can be taken back without leaving the form.
  const waiting = became === "scheduled" && changed && record ? record._id : null;

  if (away) return otherwise;

  return (
    <form noValidate className="mx-auto max-w-3xl space-y-8" onSubmit={(event) => {
        event.preventDefault();
        void once(submit);
      }}>
      <Link href={NEWSLETTERS} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to newsletters
      </Link>
      <div>
        <h1 className="text-2xl text-primary">{given === undefined || madeId !== null ? "New newsletter" : "Edit newsletter"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">One email to many of your contacts. Each person gets their own copy and cannot see who else got it.</p>
      </div>
      <NewsletterNotice sender={sender} canEdit />
      {elsewhere ? (
        <p id="newsletter-elsewhere" role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          {changed ? HELD.typed : HELD.untyped}
        </p>
      ) : became && changed ? (
        <div className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p role="status">{ELSEWHERE[became]}</p>
          {waiting ? (
            <Button type="button" variant="outline" size="sm" className="mt-3" disabled={busy !== null} onClick={() => void once(() => takeBack(waiting))}>
              {busy === "taking" ? "Taking it back…" : "Take it back"}
            </Button>
          ) : null}
          {waiting && busy === "taking" ? (
            <p id="newsletter-take-note" role="status" className="mt-2">
              {underWay}
            </p>
          ) : null}
        </div>
      ) : given !== undefined && madeId !== null && changed ? (
        <p role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          What is here is now a new draft, separate from the newsletter you opened. Save draft to open it on its own page.
        </p>
      ) : null}
      {clash ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p>This newsletter was saved somewhere else since you opened it. Saving here replaces that version with yours.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => take(server, server)}>
            Show the saved version instead
          </Button>
        </div>
      ) : null}

      <div className="space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8" inert={leaving}>
        <div className="space-y-1.5">
          <Label htmlFor="newsletter-name">Name for your own list</Label>
          <Input
            id="newsletter-name"
            value={form.name}
            onChange={(event) => set("name")(event.target.value)}
            aria-invalid={shown("name") ? true : undefined}
            aria-describedby={describedBy("name", "newsletter-name-example")}
          />
          <p id="newsletter-name-example" className="text-xs text-muted-foreground">
            For example: March market update. Only you and your team see it; the people who get it see the subject.
          </p>
          {problemLine("name")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="newsletter-subject">Subject</Label>
          <Input
            id="newsletter-subject"
            ref={subjectBox}
            onFocus={() => {
              subjectTouched.current = true;
            }}
            value={form.subject}
            onChange={(event) => set("subject")(event.target.value)}
            aria-invalid={shown("subject") ? true : undefined}
            aria-describedby={describedBy("subject", mergeFieldHintIds("newsletter-subject"))}
          />
          <MergeFieldHints id="newsletter-subject" text={form.subject} into="subject" onInsert={insertInSubject} />
          {problemLine("subject")}
        </div>
        <div className="space-y-1.5">
          <Label id="newsletter-body-label">Email</Label>
          <div id={BODY_BOX}>
            <RichTextEditor
              key={editorKey}
              content={form.body}
              onChange={set("body")}
              autoFocus={focusEditor}
              onInsertReady={onInsertReady}
              ariaLabelledBy="newsletter-body-label"
              formattingShown
              ariaDescribedBy={describedBy("body", mergeFieldHintIds("newsletter-body", "newsletter-subject"))}
            />
          </div>
          <MergeFieldHints id="newsletter-body" text={form.body} into="email" onInsert={(token) => insertInBody.current?.(token)} />
          {problemLine("body")}
        </div>
        <fieldset className="space-y-3" aria-describedby={describedBy("who", elsewhere ? "newsletter-elsewhere newsletter-who-count" : "newsletter-who-count")}>
          <legend className="text-sm font-medium">Who gets it</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {([["all", "All contacts"], ["tags", "People with a tag"], ...(form.who.filter === "manual" || loaded.who.filter === "manual" ?[["manual", "The people chosen one by one"]] : [])] as Array<["all" | "tags" | "manual", string]>).map(([value, label]) => (
              <label key={value} className="inline-flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="newsletter-who"
                  className="h-4 w-4 accent-primary"
                  checked={form.who.filter === value}
                  disabled={elsewhere}
                  onChange={() => setWho({ filter: value })}
                />
                {label}
              </label>
            ))}
          </div>
          {form.who.filter === "tags" ? (
            <div role="group" aria-label="Tags" className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
              {tagNames.map((name) => (
                <label key={name} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={form.who.tags.includes(name)}
                    disabled={elsewhere}
                    onChange={(event) => setWho({ tags: event.target.checked ? [...form.who.tags, name] : form.who.tags.filter((tag) => tag !== name) })}
                  />
                  <span className="break-words">{tagList?.complete ? `${name} (${tagCount(name)} ${tagCount(name) === 1 ? "contact" : "contacts"})` : name}</span>
                </label>
              ))}
              {tagList === undefined ? (
                <p role="status" className="text-sm text-muted-foreground">Loading your tags…</p>
              ) : tagNames.length === 0 ? (
                <p className="text-sm text-muted-foreground">No contact has a tag yet. Add tags on a contact&apos;s page, or choose All contacts.</p>
              ) : null}
            </div>
          ) : null}
          <p id="newsletter-who-count" role="status" className="text-sm text-muted-foreground">
            {elsewhere
              ? ""
              : form.who.filter === "tags" && form.who.tags.length === 0
                ? shown("who")
                  ? ""
                  : "No tag is ticked, so nobody is chosen yet."
                : problems.who
                  ? ""
                  : counted
                    ? whoNamed
                      ? [`${peopleLabel(counted)} can get it now.`, nobodyWhy].filter(Boolean).join(" ")
                      : `${[`${peopleLabel(counted)} can get it now.`, sharingLine(counted.sharing)].filter(Boolean).join(" ")} People without an email address, who asked not to get emails, or whose address bounced are left out.`
                    : "Counting who can get it…"}
          </p>
          {counted && whoNamed ? (
            <section aria-label="Who gets it, by name" className="space-y-1 text-sm text-muted-foreground">
              {whoNamed.gets.length > 0 ? <p className="break-words">{getsLine(counted, whoNamed)}</p> : null}
              {sharingNotNamed(counted, whoNamed) ? <p>{sharingNotNamed(counted, whoNamed)}</p> : null}
              {whoNamed.leftCount > 0 ? (
                <div>
                  <p>{`Left out (${whoNamed.leftCount.toLocaleString("en-US")}${counted.more ? " or more" : ""}):`}</p>
                  <ul className="list-disc pl-5">
                    {whoNamed.left.map((one, at) => (
                      <li key={at} className="break-words">{`${one.name}: ${LEFT_OUT[one.why]}`}</li>
                    ))}
                  </ul>
                  {whoNamed.leftCount > whoNamed.left.length ? <p>{`and ${(whoNamed.leftCount - whoNamed.left.length).toLocaleString("en-US")} more`}</p> : null}
                </div>
              ) : null}
            </section>
          ) : null}
          {problemLine("who")}
        </fieldset>
        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">Preview</p>
            {firstPerson ? (
              <Button type="button" variant="outline" size="sm" className="min-h-10" aria-pressed={asPerson} onClick={() => setAsPerson((now) => !now)}>
                Show it as {firstPerson.name}
              </Button>
            ) : null}
          </div>
          <NewsletterPreview subject={form.subject} body={form.body} sender={sender} live as={asPerson ? firstPerson : undefined} />
          {sender?.repliesTo ? <p className="mt-2 text-sm [overflow-wrap:anywhere]">Replies go to {sender.repliesTo}.</p> : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={own ? "outline" : "default"} disabled={off || elsewhere} aria-describedby={whyOff}>
          {busy === "saving" || (off && !own && busy !== "taking")
            ? "Saving…"
            : became && !elsewhere
              ? "Save as a new newsletter"
              : clash
                ? "Save mine over it"
                : own || (elsewhere && given !== undefined)
                  ? "Save draft"
                  : "Save draft"}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {changed ? "Not saved yet." : ""}
        </span>
      </div>

      {own ? (
        <section aria-labelledby="newsletter-send" className="space-y-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
          <h2 id="newsletter-send" className="font-display text-xl font-normal">
            Send it
          </h2>
          <p id="newsletter-send-note" role="status" className="text-sm text-muted-foreground">
            {underWay ?? blocked ?? "What is on this page is saved first. You are asked before anything is sent."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant={later && !blocked ? "outline" : "default"} disabled={Boolean(blocked) || busy !== null || elsewhere} aria-describedby={sendNote} onClick={() => void once(askToSend)}>
              {busy === "counting" ? "Counting who gets it…" : "Send now"}
            </Button>
            <Button type="button" variant="outline" disabled={Boolean(blocked) || busy !== null || elsewhere} aria-describedby={sendNote} aria-expanded={later} onClick={() => setLater((now) => !now)}>
              Send it later
            </Button>
          </div>
          {blocked && sender ? (
            // Off until sending is set up: what each will do then, with no boxes that cannot be used yet.
            <p className="text-xs text-muted-foreground">
              Once sending is set up, Send now asks you first, then sends it; Send it later lets you pick a day and time.
            </p>
          ) : null}
          {later && !blocked ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="newsletter-date">Day</Label>
                <Input
                  id="newsletter-date"
                  type="date"
                  value={date}
                  disabled={busy !== null || elsewhere}
                  aria-describedby={elsewhere ? "newsletter-elsewhere" : undefined}
                  onChange={setWhen(setDate)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="newsletter-time">Time</Label>
                <Input id="newsletter-time" type="time" value={time} disabled={busy !== null || elsewhere} onChange={setWhen(setTime)} aria-describedby={elsewhere ? "newsletter-elsewhere newsletter-time-note" : "newsletter-time-note"} />
              </div>
              <Button type="button" disabled={busy !== null || elsewhere} aria-describedby={sendNote} onClick={askToSchedule}>
                Schedule it
              </Button>
              <p id="newsletter-time-note" className="w-full text-xs text-muted-foreground">
                In your own time, as this device shows it. It starts within 5 minutes of the time you pick.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {own ? (
        <div className="border-t border-border pt-6">
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || elsewhere}
            aria-describedby={elsewhere ? "newsletter-elsewhere" : underWay ? "newsletter-send-note" : undefined}
            onClick={() => setAsking("delete")}
          >
            Delete this draft
          </Button>
        </div>
      ) : null}

      <AlertDialog open={asking !== null} onOpenChange={(open) => (open || busy ? undefined : setAsking(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm
                ? confirm.at === undefined
                  ? `Send it to ${people} now?`
                  : `Send it to ${people} on ${whenLabel(confirm.at)}?`
                : <>Delete &ldquo;{newsletter?.name}&rdquo;?</>}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm
                ? `${confirm.count.sharing ? `${sharingLine(confirm.count.sharing)} ` : ""}The subject is “${form.subject.trim()}”. Replies go to ${sender?.repliesTo ?? "you"}. ${
                    confirm.at === undefined
                      ? "You can stop it while it is sending, but an email that has gone cannot be taken back."
                      : "Until then you can take it back and change it. Who gets it is checked again when it goes."
                  }`
                : "This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant={confirm ? "outline" : "default"} disabled={busy !== null}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant={confirm ? "default" : "destructive"}
              disabled={busy !== null}
              onClick={(event) => {
                event.preventDefault();
                if (!newsletter) return;
                void once(() => (confirm ? send(newsletter._id, confirm) : removeIt(newsletter._id)), true);
              }}
            >
              {confirm ? (busy === "sending" ? "One moment…" : confirm.at === undefined ? "Send now" : "Schedule it") : busy === "deleting" ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {leaveWarning}
    </form>
  );
}
