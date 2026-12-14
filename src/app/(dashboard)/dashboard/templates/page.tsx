"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { CAMPAIGNS_READ, TEMPLATES_MAX, usedInWords } from "../../../../../convex/lib/templateText";
import { Button } from "@/components/ui/button";
import { TEMPLATES_SAID } from "@/components/dashboard/template-form";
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
import { useTemplateAccess } from "@/components/dashboard/template-access";
import { serverMessage } from "@/lib/server-message";
import { subjectInWords } from "@/lib/template-variables";

type Row = { _id: Id<"emailTemplates">; name: string; subject: string; usedIn: string[] };

const quoted = (names: string[]) => usedInWords(names.map((name) => `"${name}"`));

type Listed = { templates: Row[]; full: boolean; more?: boolean; usedInComplete: boolean };

/** Where a template is used, saying so when not every campaign could be looked at. */
function usedLine(usedIn: string[], complete: boolean) {
  if (complete) return usedIn.length ? `Used in: ${usedInWords(usedIn)}` : "Not in any campaign yet";
  if (!usedIn.length) return `Not used in your first ${CAMPAIGNS_READ} campaigns; it may be used in a later one`;
  // Past three names usedInWords already ends "and N more": that becomes "at least N more".
  return usedIn.length > 3
    ? `Used in: ${usedInWords(usedIn).replace(/ and (\d+) more$/, " and at least $1 more")}`
    : `Used in: ${usedInWords(usedIn)}, and possibly more`;
}

export default function TemplatesPage() {
  const listed = useAuthedQuery(api.templates.list, {}) as Listed | undefined;
  const templates = listed?.templates;
  const access = useTemplateAccess();
  const removeTemplate = useMutation(api.templates.remove);
  const [asking, setAsking] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function remove(row: Row) {
    setDeleting(true);
    try {
      await removeTemplate({ id: row._id });
      toast.success(`Deleted "${row.name}"`);
      setAsking(null);
    } catch (cause) {
      toast.error(serverMessage(cause, "The template could not be deleted. Try again."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Email templates</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{TEMPLATES_SAID}</p>
        </div>
        {access && listed?.full ? (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button disabled aria-describedby="templates-full">
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              New template
            </Button>
            <p id="templates-full" className="max-w-xs text-xs text-muted-foreground sm:text-right">
              {listed.more
                ? "You have more templates than there can be now. Delete ones you no longer use to add another."
                : `You have ${TEMPLATES_MAX} templates, the most there can be. Delete one you no longer use to add another.`}
            </p>
          </div>
        ) : access ? (
          <Link
            href="/dashboard/templates/new"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            New template
          </Link>
        ) : null}
      </div>
      {access === false ? <p className="text-sm text-muted-foreground">Only people who can edit can change templates.</p> : null}
      {listed?.more ? (
        <p role="status" className="text-sm text-muted-foreground">
          Only your newest {TEMPLATES_MAX} templates are shown here. Delete ones you no longer use to see the older ones.
        </p>
      ) : null}

      {templates === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your templates…
        </p>
      ) : templates.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
          <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
            <FileText className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
          </div>
          <h2 className="font-display text-xl font-normal">No templates yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            {access ? "Write your first one with New template." : "None have been written yet."}
          </p>
        </div>
      ) : (
        <ul aria-label="Templates" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((template) => (
            // The whole card opens it: its one link is stretched over it, so a click on the name or the subject does too.
            // The ring shows on the card while the keyboard is on that link (not on Delete, which has its own).
            <li
              key={template._id}
              className="relative flex flex-col justify-between rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] transition-shadow has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-gold hover:shadow-md"
            >
              <div>
                <h2 className="break-words font-display text-lg font-normal text-primary">{template.name}</h2>
                <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">{subjectInWords(template.subject)}</p>
                <p className="mt-2 text-xs text-muted-foreground">{usedLine(template.usedIn, listed?.usedInComplete ?? true)}</p>
              </div>
              <div className="mt-4 flex gap-2">
                <Link
                  href={`/dashboard/templates/${template._id}`}
                  aria-label={`${access ? "Edit" : "Open"} ${template.name}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-[0.8rem] font-medium text-primary transition-colors outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:border-gold/60 hover:bg-muted"
                >
                  <Pencil className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  {access ? "Edit" : "Open"}
                </Link>
                {access ? (
                  <Button
                    size="sm"
                    variant="outline"
                    // Above the stretched link, so a click on it deletes rather than opens.
                    className="relative z-10"
                    aria-label={`Delete ${template.name}`}
                    onClick={() => setAsking(template)}
                  >
                    <Trash2 className="mr-1.5 h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                    Delete
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={asking !== null} onOpenChange={(open) => (open || deleting ? undefined : setAsking(null))}>
        <AlertDialogContent>
          {asking && asking.usedIn.length > 0 ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>&ldquo;{asking.name}&rdquo; cannot be deleted</AlertDialogTitle>
                <AlertDialogDescription>
                  It is used in {asking.usedIn.length === 1 ? "the campaign" : "the campaigns"} {quoted(asking.usedIn)}. Choose another
                  template there first, then delete it.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel variant="default">Close</AlertDialogCancel>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete &ldquo;{asking?.name}&rdquo;?</AlertDialogTitle>
                <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel variant="default" disabled={deleting}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={deleting}
                  onClick={(event) => {
                    // Closed by hand once deleted, so a refusal stays readable.
                    event.preventDefault();
                    if (asking) void remove(asking);
                  }}
                >
                  {deleting ? "Deleting…" : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
