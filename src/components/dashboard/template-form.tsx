"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { templateProblem, templateVersion, usedInWords, type TemplateField } from "../../../convex/lib/templateText";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useKeptWhile } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { MergeFieldHints, mergeFieldHintIds } from "@/components/dashboard/merge-field-hints";
import { TemplatePreview } from "@/components/dashboard/template-preview";
import { serverMessage } from "@/lib/server-message";

type Copy = { name: string; subject: string; body: string };
export type SavedTemplate = Copy & { _id: Id<"emailTemplates"> };

const LIST = "/dashboard/templates";
/** The box around the email editor, to tell whether the caret is in it. */
const BODY_BOX = "template-body-box";
const EMPTY: Copy = { name: "", subject: "", body: "" };
const copyOf = (template: SavedTemplate | null | undefined): Copy =>
  template ? { name: template.name, subject: template.subject, body: template.body } : EMPTY;
const same = (one: Copy, other: Copy) => one.name === other.name && one.subject === other.subject && one.body === other.body;

/** Said wherever a template in use is changed: the send reads the template's words when each email goes. */
const PART_WAY_LINE = "Emails sent from now on use the new words.";

/** While another workspace is open: with words typed here, and with none. */
const HELD = {
  typed:
    "Another workspace is open now, so this template cannot be saved here. What you wrote is still here. In the tab where you changed workspace, go back to the one you wrote this in: saving then comes on again by itself.",
  untyped:
    "Another workspace is open now, so nothing can be saved here. In the tab where you changed workspace, go back to the one you opened this in: it all comes on again by itself.",
};

/** What a template is for, in words a new person knows: on the list page and over this form. */
export const TEMPLATES_SAID =
  "Emails you write once and use again. A campaign sends a few of them to a person one after another, days apart.";

/** What a refused save still needs, each box's reason in a few words: "a name", "a shorter subject line"… */
const NEEDS: Record<TemplateField, { missing: string; long: string }> = {
  name: { missing: "a name", long: "a shorter name" },
  subject: { missing: "a subject line", long: "a shorter subject line" },
  body: { missing: "the email written", long: "a shorter email" },
};
/** Beside the button after a refused save, or null when nothing stops it. A box's problem is missing or too long. */
function refusalWords(problems: Record<TemplateField, string | null>): string | null {
  const fields: TemplateField[] = ["name", "subject", "body"];
  const needs = fields.flatMap((field) => {
    const problem = problems[field];
    if (!problem) return [];
    const missing = problem === templateProblem(field, "");
    return [missing ? NEEDS[field].missing : NEEDS[field].long];
  });
  if (needs.length === 0) return null;
  const list = needs.length === 1 ? needs[0] : `${needs.slice(0, -1).join(", ")} and ${needs[needs.length - 1]}`;
  return `Not saved: the template needs ${list}.`;
}

/**
 * The campaign this screen was opened from (?campaign=new, or the campaign's id), to go back to: "Write a template"
 * and "Edit" in a campaign carry it. Anything else is ignored.
 */
export const campaignFrom = (value: string | string[] | undefined): string | null =>
  typeof value === "string" && /^[A-Za-z0-9]+$/.test(value) ? `/dashboard/campaigns/${value}` : null;

/**
 * The one form for a new template and for changing one: name, subject and the email, with the fields that can be
 * filled in, a preview with an example contact, and the same checks the server makes. Leaving with changes not saved
 * asks first. Someone who may not edit sees the template and its preview, read only. `from` is the campaign it was
 * opened from, gone back to once saved. `made`: this one was made a moment ago, and the new-template page led here.
 *
 * A save leaves this page, but never with words typed while it was on its way: the form then stays, with those words
 * not saved yet. A new template goes on there as the one it made.
 *
 * `template`: undefined for a new one, null when it is not there. One deleted while it was open here keeps the form as
 * long as there are words in it that were not saved, to save as a new template.
 *
 * `elsewhere`: another workspace is open than the one this was opened in. Nothing is saved then, since it would land
 * there, and nothing the server says then is taken for this one's: the form goes on as this workspace last had it.
 * `workspace`: the one it was opened in, sent with a new one, which the server refuses if another is open by then.
 */
export function TemplateForm({
  template: given,
  canEdit,
  from = null,
  made = false,
  elsewhere = false,
  workspace,
}: {
  template?: SavedTemplate | null;
  canEdit: boolean;
  from?: string | null;
  made?: boolean;
  elsewhere?: boolean;
  workspace?: Id<"organizations">;
}) {
  const router = useRouter();
  const [madeId, setMadeId] = useState<Id<"emailTemplates"> | null>(null);
  const madeHere = useAuthedQuery(api.templates.get, madeId && !elsewhere ? { id: madeId } : "skip") as SavedTemplate | null | undefined;
  // Not in the workspace open now says nothing of whether it was deleted or changed in its own.
  const template = useKeptWhile(madeId ? madeHere : given, elsewhere);
  const gone = template === null;
  // Not asked for while another workspace is open: its campaigns are not this one's.
  const listed = useKeptWhile(
    useAuthedQuery(api.templates.list, template && !elsewhere ? {} : "skip") as
      | { templates: Array<{ _id: string; usedIn: string[] }>; usedInComplete: boolean }
      | undefined,
    elsewhere,
  );
  const usedIn = listed?.templates.find((one) => one._id === template?._id)?.usedIn ?? [];
  const usedLine = usedIn.length
    ? `Used in the ${usedIn.length === 1 ? "campaign" : "campaigns"} ${usedInWords(usedIn.map((name) => `"${name}"`))}${listed?.usedInComplete === false ? ", and possibly more" : ""}. ${PART_WAY_LINE}`
    : null;
  const nameBox = useRef<HTMLInputElement>(null);
  const subjectBox = useRef<HTMLInputElement>(null);
  const subjectTouched = useRef(false);
  const insertInBody = useRef<((text: string) => void) | null>(null);
  const onInsertReady = useCallback((insert: ((text: string) => void) | null) => {
    insertInBody.current = insert;
  }, []);
  const create = useMutation(api.templates.create);
  const update = useMutation(api.templates.update);
  const editing = Boolean(template);
  // What was last loaded or saved here, and what is typed now.
  const [loaded, setLoaded] = useState<Copy>(() => copyOf(given));
  const [form, setForm] = useState<Copy>(() => copyOf(given));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // What the last save did, for its button: one made here stays "Creating…" while its own page is coming.
  const [doing, setDoing] = useState<"create" | "update">(given ? "update" : "create");
  // Set at once, where `saving` waits for the next drawing: two quick presses make one template.
  const working = useRef(false);
  const [error, setError] = useState("");
  const changed = !same(form, loaded);
  // The form as it is now: a save sees whether it says something else by the time the answer comes.
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  }, [form]);
  // Where the last save leads, followed only when nothing was typed while it was on its way. After one that worked this
  // page stays on the screen until the next has loaded, and nothing can be typed or saved in it.
  const [next, setNext] = useState<string | null>(null);
  const leaving = next !== null && !changed && !saving;
  useEffect(() => {
    if (leaving) router.push(next);
  }, [leaving, next, router]);
  // Until the template just made has come back, a save would make a second one.
  const busy = saving || leaving || (madeId !== null && madeHere === undefined);
  // The rich editor reads its text only when it is made, so it is made afresh (a new key) whenever the form is
  // replaced from the server; otherwise it would keep showing, and then save, the old email.
  const [editorKey, setEditorKey] = useState(0);
  // When the caret was in the old editor, the new one takes it, so typing goes on in the box and not nowhere.
  const [focusEditor, setFocusEditor] = useState(false);
  const takeServer = (copy: Copy) => {
    setLoaded(copy);
    setForm(copy);
    setEditorKey((key) => key + 1);
    setFocusEditor(typeof document !== "undefined" && Boolean(document.getElementById(BODY_BOX)?.contains(document.activeElement)));
  };

  // Saved somewhere else since it was opened: with nothing changed here the saved version is shown; with changes here
  // it is said, and nothing is written over it without the agent choosing to.
  const server = copyOf(template);
  // Not while this form's own save is on its way (its result arrives before the save finishes here).
  const savedElsewhere = editing && !busy && !same(server, loaded);
  if (savedElsewhere && !changed) takeServer(server);

  const problems: Record<TemplateField, string | null> = {
    name: templateProblem("name", form.name),
    subject: templateProblem("subject", form.subject),
    body: templateProblem("body", form.body),
  };
  const shown = (field: TemplateField) => (tried ? problems[field] : null);
  // Said beside the button after a refused save: the boxes' own lines may be off screen above it.
  const refusal = tried ? refusalWords(problems) : null;

  // Nothing is kept in the tab here, so leaving loses what was typed. Only with the form on the screen: someone who may
  // not edit any more has no form to ask in, and their links must work.
  const leaveWarning = useLeaveWarning(changed && canEdit, "What you changed in this template is lost if you leave now.");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setError("");
    if (working.current || busy || elsewhere) return;
    // Refused here: to the first box to fix, brought into view, its reason under it and beside the button.
    const first = problems.name
      ? nameBox.current
      : problems.subject
        ? subjectBox.current
        : problems.body
          ? document.getElementById(BODY_BOX)?.querySelector<HTMLElement>('[contenteditable="true"], textarea')
          : null;
    if (problems.name || problems.subject || problems.body) {
      first?.focus({ preventScroll: true });
      first?.scrollIntoView?.({ block: "center" });
      return;
    }
    const sent = form;
    /** The saved words are the ones to compare with now; what was typed while they saved is kept, as not saved yet. */
    const keep = () => {
      const stored = { ...sent, name: sent.name.trim(), subject: sent.subject.trim() };
      setLoaded(stored);
      setForm((now) => ({
        ...now,
        name: now.name === sent.name ? stored.name : now.name,
        subject: now.subject === sent.subject ? stored.subject : now.subject,
      }));
    };
    const ownPage = (id: string) => `${LIST}/${id}?made=1`;
    /**
     * What to say after a save: where to go on only when the page does, which it does not when the form says something
     * else by then (typed and taken back again is nothing changed).
     */
    const say = (done: string, goOn: string | null) => {
      const more = [usedLine, same(latest.current, sent) ? goOn : "What you changed since is not saved yet."].filter(Boolean);
      toast.success(more.length > 0 ? `${done}. ${more.join(" ")}` : done);
    };
    // Written from a campaign: it goes back with the new one, which the campaign adds as its next email.
    const toCampaign = from && !given ? "It goes into your campaign as the next email." : null;
    const backWith = (id: string) => (from ? `${from}?added=${id}` : null);
    working.current = true;
    setSaving(true);
    setDoing(template ? "update" : "create");
    try {
      if (template) {
        // Based on the saved version on screen now: if another save lands first, the server refuses this one.
        // (When the "saved somewhere else" notice is up, that is the version the agent chose to save over.)
        await update({
          id: template._id,
          name: sent.name,
          subject: sent.subject,
          body: sent.body,
          basedOn: templateVersion(copyOf(template)),
        });
        keep();
        say("Template saved", toCampaign);
        setNext((madeId && !given ? backWith(madeId) : from) ?? (madeId ? ownPage(madeId) : LIST));
      } else {
        const id = await create({ name: sent.name, subject: sent.subject, body: sent.body, ...(workspace ? { workspace } : {}) });
        keep();
        setMadeId(id);
        say("Template created", toCampaign);
        setNext(backWith(id) ?? ownPage(id));
      }
    } catch (cause) {
      // Another workspace open now is said in the server's own words, which survive on a live server.
      setError(serverMessage(cause, "The template could not be saved. Try again."));
    } finally {
      working.current = false;
      setSaving(false);
    }
  }

  const heading = given === undefined ? "New template" : canEdit ? "Edit template" : given?.name;
  // Someone who may not edit (any more) sees the template as it is saved, never words that were typed and not saved.
  const seen = canEdit ? form : server;
  const preview = (
    <div>
      <p className="mb-1 text-sm font-medium">Preview</p>
      <TemplatePreview subject={seen.subject} body={seen.body} live={canEdit} held={elsewhere} />
    </div>
  );

  const back = (
    <Link href={from ?? LIST} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      {from ? "Back to your campaign" : "Back to templates"}
    </Link>
  );

  if (gone && (!changed || !canEdit)) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 py-20 text-center">
        <p className="text-muted-foreground">This template is not here. It may have been deleted.</p>
        {back}
      </div>
    );
  }

  if (!canEdit) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {back}
        <h1 className="break-words text-2xl text-primary">{heading}</h1>
        <p className="text-sm text-muted-foreground">Only people who can edit can change templates.</p>
        {editing ? preview : null}
      </div>
    );
  }

  const set = (field: TemplateField) => (value: string) => {
    setForm((now) => ({ ...now, [field]: value }));
    // Still writing after a save: only the next save leads away, never taking back what was typed since.
    setNext(null);
  };
  // Into the subject where the caret was last (the box keeps its place when a button is pressed), at the end when they
  // have not been in it yet, and back to typing.
  const insertInSubject = (token: string) => {
    const box = subjectBox.current;
    const start = (subjectTouched.current ? box?.selectionStart : null) ?? form.subject.length;
    const end = (subjectTouched.current ? box?.selectionEnd : null) ?? start;
    flushSync(() => set("subject")(form.subject.slice(0, start) + token + form.subject.slice(end)));
    box?.focus();
    box?.setSelectionRange(start + token.length, start + token.length);
  };
  const describedBy = (id: string, field: TemplateField, extra?: string) =>
    [extra, shown(field) ? `${id}-problem-line` : undefined].filter(Boolean).join(" ") || undefined;
  const problemLine = (id: string, field: TemplateField) =>
    shown(field) ? (
      <p id={`${id}-problem-line`} className="text-xs font-medium text-error">
        {shown(field)}
      </p>
    ) : null;

  return (
    <form noValidate className="mx-auto max-w-3xl space-y-8" onSubmit={(event) => void submit(event)}>
      {back}
      <div>
        <h1 className="text-2xl text-primary">{heading}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{TEMPLATES_SAID}</p>
        {usedLine ? <p className="mt-1 text-sm">{usedLine}</p> : null}
        {made && !changed && !error ? (
          <p role="status" className="mt-3 rounded-lg bg-success-container px-4 py-3 text-sm text-success">
            Saved. It is in your templates, ready to choose in a campaign. You can still change it here.
          </p>
        ) : null}
      </div>
      {elsewhere ? (
        <p id="template-elsewhere" role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          {changed ? HELD.typed : HELD.untyped}
        </p>
      ) : gone ? (
        <p role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          This template was deleted somewhere else. What you wrote is still here: save it as a new template to keep it.
        </p>
      ) : null}
      {savedElsewhere && changed ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p>This template was saved somewhere else since you opened it. Saving here replaces that version with yours.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => {
            takeServer(server);
            // Asked to see it, so this does not lead away either.
            setNext(null);
          }}>
            Show the saved version instead
          </Button>
        </div>
      ) : null}
      <div className="space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8" inert={leaving}>
        <div className="space-y-1.5">
          <Label htmlFor="template-name">Template name</Label>
          <Input
            id="template-name"
            ref={nameBox}
            value={form.name}
            onChange={(event) => set("name")(event.target.value)}
            aria-invalid={shown("name") ? true : undefined}
            aria-describedby={describedBy("template-name", "name", "template-name-example")}
          />
          <p id="template-name-example" className="text-xs text-muted-foreground">
            Only you and your team see this name; the people you email never do. For example: Open house follow-up.
          </p>
          {problemLine("template-name", "name")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="template-subject">Subject</Label>
          <Input
            id="template-subject"
            ref={subjectBox}
            onFocus={() => {
              subjectTouched.current = true;
            }}
            value={form.subject}
            onChange={(event) => set("subject")(event.target.value)}
            aria-invalid={shown("subject") ? true : undefined}
            aria-describedby={describedBy("template-subject", "subject", mergeFieldHintIds("template-subject"))}
          />
          <MergeFieldHints id="template-subject" text={form.subject} into="subject" onInsert={insertInSubject} />
          {problemLine("template-subject", "subject")}
        </div>
        <div className="space-y-1.5">
          <Label id="template-body-label">Email</Label>
          <div id={BODY_BOX}>
            <RichTextEditor
              key={editorKey}
              content={form.body}
              onChange={set("body")}
              autoFocus={focusEditor}
              onInsertReady={onInsertReady}
              ariaLabelledBy="template-body-label"
              ariaDescribedBy={describedBy("template-body", "body", mergeFieldHintIds("template-body", "template-subject"))}
            />
          </div>
          <MergeFieldHints id="template-body" text={form.body} into="email" onInsert={(token) => insertInBody.current?.(token)} />
          {problemLine("template-body", "body")}
        </div>
        {preview}
      </div>
      {error ? (
        <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || elsewhere} aria-describedby={elsewhere ? "template-elsewhere" : undefined}>
          {busy && !elsewhere ? (doing === "update" ? "Saving…" : "Creating…") : editing ? (savedElsewhere && changed ? "Save mine over it" : "Save template") : gone ? "Save as a new template" : "Create template"}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {busy ? "" : refusal ? refusal : changed ? "Not saved yet." : editing && !error ? "Saved." : ""}
        </span>
      </div>
      {leaveWarning}
    </form>
  );
}
