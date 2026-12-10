"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { templateProblem, templateVersion, type TemplateField } from "../../../convex/lib/templateText";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { MergeFieldHints, mergeFieldHintIds } from "@/components/dashboard/merge-field-hints";
import { safeHtml } from "@/lib/safe-html";
import { serverMessage } from "@/lib/server-message";
import { fillTemplateSample } from "@/lib/template-variables";

type Copy = { name: string; subject: string; body: string };
export type SavedTemplate = Copy & { _id: Id<"emailTemplates"> };

const LIST = "/dashboard/templates";
const EMPTY: Copy = { name: "", subject: "", body: "" };
const copyOf = (template: SavedTemplate | null | undefined): Copy =>
  template ? { name: template.name, subject: template.subject, body: template.body } : EMPTY;
const same = (one: Copy, other: Copy) => one.name === other.name && one.subject === other.subject && one.body === other.body;

/**
 * The one form for a new template and for changing one: name, subject and the email, with the fields that can be
 * filled in, a preview with a sample contact, and the same checks the server makes. Leaving with changes not saved
 * asks first. Someone who may not edit sees the template and its preview, read only.
 */
export function TemplateForm({ template, canEdit }: { template?: SavedTemplate; canEdit: boolean }) {
  const router = useRouter();
  const create = useMutation(api.templates.create);
  const update = useMutation(api.templates.update);
  const editing = template !== undefined;
  // What was last loaded or saved here, and what is typed now.
  const [loaded, setLoaded] = useState<Copy>(() => copyOf(template));
  const [form, setForm] = useState<Copy>(() => copyOf(template));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const changed = !same(form, loaded);
  // The rich editor reads its text only when it is made, so it is made afresh (a new key) whenever the form is
  // replaced from the server; otherwise it would keep showing, and then save, the old email.
  const [editorKey, setEditorKey] = useState(0);
  const takeServer = (copy: Copy) => {
    setLoaded(copy);
    setForm(copy);
    setEditorKey((key) => key + 1);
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

  // With unsaved changes, a link to another page asks here first, and the browser asks before the tab is closed or
  // reloaded. (Personalize's pattern; nothing is kept in the tab here, so leaving loses what was typed.)
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      event.preventDefault();
      setLeavingTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
    };
  }, [changed]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setError("");
    if (problems.name || problems.subject || problems.body) return;
    const sent = form;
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
        toast.success("Template saved");
        router.push(LIST);
      } else {
        const id = await create({ name: sent.name, subject: sent.subject, body: sent.body });
        setLoaded(sent);
        toast.success("Template created");
        router.push(`${LIST}/${id}`);
      }
    } catch (cause) {
      setError(serverMessage(cause, "The template could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const heading = editing ? (canEdit ? "Edit template" : template.name) : "New template";
  const preview = (
    <div>
      <p className="text-sm font-medium">Preview</p>
      <p id="template-preview-hint" className="mt-1 text-xs text-muted-foreground">
        How this email reads with a sample contact filled in.{canEdit ? " Updates as you type." : ""}
      </p>
      <div aria-label="Email preview" aria-describedby="template-preview-hint" className="mt-2 rounded-lg border border-border bg-card p-5 text-foreground">
        <p className="border-b border-border pb-3 text-sm font-semibold">{fillTemplateSample(form.subject) || "(no subject)"}</p>
        {problems.body === "Write the email." ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing written yet.</p>
        ) : (
          <div
            className="prose prose-sm mt-3 max-w-none break-words"
            dangerouslySetInnerHTML={{ __html: safeHtml(fillTemplateSample(form.body)) }}
          />
        )}
      </div>
    </div>
  );

  const back = (
    <Link href={LIST} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      Back to templates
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
            value={form.subject}
            onChange={(event) => set("subject")(event.target.value)}
            aria-invalid={shown("subject") ? true : undefined}
            aria-describedby={describedBy("template-subject", "subject", mergeFieldHintIds("template-subject"))}
          />
          <MergeFieldHints id="template-subject" text={form.subject} />
          {problemLine("template-subject", "subject")}
        </div>
        <div className="space-y-1.5">
          <Label id="template-body-label">Email</Label>
          <RichTextEditor
            key={editorKey}
            content={form.body}
            onChange={set("body")}
            ariaLabelledBy="template-body-label"
            ariaDescribedBy={describedBy("template-body", "body", mergeFieldHintIds("template-body"))}
          />
          <MergeFieldHints id="template-body" text={form.body} />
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
          {saving ? "Saving…" : editing ? (savedElsewhere && changed ? "Save mine over it" : "Save template") : "Create template"}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {changed ? "Not saved yet." : ""}
        </span>
      </div>
      <AlertDialog open={leavingTo !== null} onOpenChange={(open) => (open ? undefined : setLeavingTo(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave with changes not saved?</AlertDialogTitle>
            <AlertDialogDescription>What you changed in this template is lost if you leave now.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default">Stay here</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                const to = leavingTo;
                setLeavingTo(null);
                if (to) router.push(to);
              }}
            >
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
