"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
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
const PART_WAY_LINE = "People part-way through get the new words from their next email.";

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
 */
export function TemplateForm({ template, canEdit, from = null, made = false }: { template?: SavedTemplate; canEdit: boolean; from?: string | null; made?: boolean }) {
  const router = useRouter();
  const listed = useAuthedQuery(api.templates.list, template ? {} : "skip") as
    | { templates: Array<{ _id: string; usedIn: string[] }>; usedInComplete: boolean }
    | undefined;
  const usedIn = listed?.templates.find((one) => one._id === template?._id)?.usedIn ?? [];
  const usedLine = usedIn.length
    ? `Used in the ${usedIn.length === 1 ? "campaign" : "campaigns"} ${usedInWords(usedIn.map((name) => `"${name}"`))}${listed?.usedInComplete === false ? ", and possibly more" : ""}. ${PART_WAY_LINE}`
    : null;
  const subjectBox = useRef<HTMLInputElement>(null);
  const subjectTouched = useRef(false);
  const insertInBody = useRef<((text: string) => void) | null>(null);
  const onInsertReady = useCallback((insert: ((text: string) => void) | null) => {
    insertInBody.current = insert;
  }, []);
  const create = useMutation(api.templates.create);
  const update = useMutation(api.templates.update);
  const editing = template !== undefined;
  // What was last loaded or saved here, and what is typed now.
  const [loaded, setLoaded] = useState<Copy>(() => copyOf(template));
  const [form, setForm] = useState<Copy>(() => copyOf(template));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // Set at once, where `saving` waits for the next drawing: two quick presses make one template. Let go only when a save
  // is refused: after one that worked, this page stays on the screen until the next has loaded.
  const working = useRef(false);
  const [error, setError] = useState("");
  const changed = !same(form, loaded);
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
  const savedElsewhere = editing && !saving && !same(server, loaded);
  if (savedElsewhere && !changed) takeServer(server);

  const problems: Record<TemplateField, string | null> = {
    name: templateProblem("name", form.name),
    subject: templateProblem("subject", form.subject),
    body: templateProblem("body", form.body),
  };
  const shown = (field: TemplateField) => (tried ? problems[field] : null);

  // Nothing is kept in the tab here, so leaving loses what was typed.
  const leaveWarning = useLeaveWarning(changed, "What you changed in this template is lost if you leave now.");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setError("");
    if (working.current || problems.name || problems.subject || problems.body) return;
    const sent = form;
    working.current = true;
    setSaving(true);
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
        const stored = { ...sent, name: sent.name.trim(), subject: sent.subject.trim() };
        setLoaded(stored);
        setForm(stored);
        toast.success(usedLine ? `Template saved. ${usedLine}` : "Template saved");
        router.push(from ?? LIST);
      } else {
        const id = await create({ name: sent.name, subject: sent.subject, body: sent.body });
        setLoaded(sent);
        toast.success(from ? "Template created. Now choose it in your campaign." : "Template created");
        router.push(from ?? `${LIST}/${id}?made=1`);
      }
    } catch (cause) {
      setError(serverMessage(cause, "The template could not be saved. Try again."));
      working.current = false;
      setSaving(false);
    }
  }

  const heading = editing ? (canEdit ? "Edit template" : template.name) : "New template";
  const preview = (
    <div>
      <p className="mb-1 text-sm font-medium">Preview</p>
      <TemplatePreview subject={form.subject} body={form.body} live={canEdit} />
    </div>
  );

  const back = (
    <Link href={from ?? LIST} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      {from ? "Back to your campaign" : "Back to templates"}
    </Link>
  );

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

  const set = (field: TemplateField) => (value: string) => setForm((now) => ({ ...now, [field]: value }));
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
        <p className="mt-1 text-sm text-muted-foreground">An email you write once and reuse as the steps of a campaign.</p>
        {usedLine ? <p className="mt-1 text-sm">{usedLine}</p> : null}
        {made && !changed && !error ? (
          <p role="status" className="mt-3 rounded-lg bg-success-container px-4 py-3 text-sm text-success">
            Saved. It is in your templates, ready to choose in a campaign. You can still change it here.
          </p>
        ) : null}
      </div>
      {savedElsewhere && changed ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p>This template was saved somewhere else since you opened it. Saving here replaces that version with yours.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => {
            takeServer(server);
          }}>
            Show the saved version instead
          </Button>
        </div>
      ) : null}
      <div className="space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
        <div className="space-y-1.5">
          <Label htmlFor="template-name">Name</Label>
          <Input
            id="template-name"
            value={form.name}
            onChange={(event) => set("name")(event.target.value)}
            aria-invalid={shown("name") ? true : undefined}
            aria-describedby={describedBy("template-name", "name", "template-name-example")}
          />
          <p id="template-name-example" className="text-xs text-muted-foreground">
            For example: Open house follow-up. Only you and your team see it.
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
              ariaDescribedBy={describedBy("template-body", "body", mergeFieldHintIds("template-body"))}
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
        <Button type="submit" disabled={saving}>
          {saving ? (editing ? "Saving…" : "Creating…") : editing ? (savedElsewhere && changed ? "Save mine over it" : "Save template") : "Create template"}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {saving ? "" : changed ? "Not saved yet." : editing && !error ? "Saved." : ""}
        </span>
      </div>
      {leaveWarning}
    </form>
  );
}
