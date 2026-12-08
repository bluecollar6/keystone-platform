"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { type Id } from "../../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { ArrowLeft, Save } from "lucide-react";
import { toast } from "sonner";
import { safeHtml } from "@/lib/safe-html";
import { fillTemplateSample } from "@/lib/template-variables";
import { MergeFieldHints, mergeFieldHintIds } from "@/components/dashboard/merge-field-hints";
import { serverMessage } from "@/lib/server-message";
import { MERGE_FIELD_TOKENS } from "../../../../../../convex/lib/mergeFields";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Category = "drip" | "newsletter" | "alert" | "general";

export default function TemplateEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const template = useAuthedQuery(api.templates.get, {
    id: id as Id<"emailTemplates">,
  });
  const updateTemplate = useMutation(api.templates.update);

  const [name, setName] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);

  // Use template data as defaults, local state as overrides
  const currentName = name ?? template?.name ?? "";
  const currentSubject = subject ?? template?.subject ?? "";
  const currentBody = body ?? template?.body ?? "";
  const currentCategory = category ?? template?.category ?? "general";

  if (template === undefined) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="animate-pulse space-y-6">
          <div className="h-6 w-48 rounded bg-surface-container-high" />
          <div className="h-10 w-full rounded bg-surface-container-high" />
          <div className="h-10 w-full rounded bg-surface-container-high" />
          <div className="h-64 w-full rounded bg-surface-container-high" />
        </div>
      </div>
    );
  }

  if (template === null) {
    return (
      <div className="mx-auto max-w-3xl text-center py-20">
        <p className="text-on-surface-variant">Template not found.</p>
        <Link
          href="/dashboard/templates"
          className="mt-4 inline-flex items-center gap-2 text-sm text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Templates
        </Link>
      </div>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateTemplate({
        id: template._id,
        name: currentName,
        subject: currentSubject,
        body: currentBody,
        category: currentCategory,
      });
      toast.success("Template saved");
      router.push("/dashboard/templates");
    } catch (err) {
      toast.error(serverMessage(err, "Failed to save template"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/templates"
          className="inline-flex items-center gap-2 text-sm font-medium text-on-surface-variant transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to Templates
        </Link>
        <Button
          onClick={handleSave}
          disabled={saving}
          className="gap-2"
        >
          <Save className="h-4 w-4" strokeWidth={1.5} />
          {saving ? "Saving..." : "Save Template"}
        </Button>
      </div>

      <div>
        <h1 className="text-2xl text-primary">
          Edit Template
        </h1>
        <p className="mt-1 text-sm text-on-surface-variant">
          Update your email template content and settings.
        </p>
      </div>

      {/* Form */}
      <div className="space-y-6 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
        <div>
          <Label
            htmlFor="template-name"
            className="text-xs font-medium text-on-surface-variant"
          >
            Template Name
          </Label>
          <Input
            id="template-name"
            value={currentName}
            onChange={(e) => setName(e.target.value)}
            className="mt-1"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <Label
              htmlFor="template-subject"
              className="text-xs font-medium text-on-surface-variant"
            >
              Email Subject
            </Label>
            <Input
              id="template-subject"
              value={currentSubject}
              onChange={(e) => setSubject(e.target.value)}
              aria-describedby={mergeFieldHintIds("template-subject")}
              className="mt-1"
            />
            <MergeFieldHints id="template-subject" text={currentSubject} />
          </div>
          <div>
            <Label
              htmlFor="template-category"
              className="text-xs font-medium text-on-surface-variant"
            >
              Category
            </Label>
            <Select
              value={currentCategory}
              onValueChange={(v) => v && setCategory(v as Category)}
            >
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General</SelectItem>
                <SelectItem value="drip">Drip</SelectItem>
                <SelectItem value="newsletter">Newsletter</SelectItem>
                <SelectItem value="alert">Alert</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <Label id="template-body-label" className="text-xs font-medium text-on-surface-variant">
            Body
          </Label>
          <div className="mt-1">
            <RichTextEditor
              content={currentBody}
              onChange={(html) => setBody(html)}
              ariaLabelledBy="template-body-label"
              ariaDescribedBy={mergeFieldHintIds("template-body")}
            />
          </div>
          <MergeFieldHints id="template-body" text={currentBody} />
        </div>

        <div>
          <p className="text-xs font-semibold tracking-normal text-on-surface-variant">
            Preview
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            How this email reads with a sample contact filled in. Updates as you type.
          </p>
          <div aria-label="Email preview" className="mt-2 rounded-lg border border-border bg-card p-5 text-foreground">
            <p className="border-b border-border pb-3 text-sm font-semibold">
              {fillTemplateSample(currentSubject) || "(no subject)"}
            </p>
            {currentBody.replace(/<[^>]*>/g, "").trim() ? (
              <div
                className="prose prose-sm mt-3 max-w-none break-words"
                dangerouslySetInnerHTML={{ __html: safeHtml(fillTemplateSample(currentBody)) }}
              />
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Nothing written yet.</p>
            )}
          </div>
        </div>

        {/* The fields that can be filled in: the one shared list, never this template's stored list. */}
        <div className="rounded-lg bg-surface-container-low p-4">
          <p className="text-xs font-medium text-on-surface-variant mb-2">
            Available Variables
          </p>
          <div className="flex flex-wrap gap-2">
            {MERGE_FIELD_TOKENS.map((token) => (
              <code
                key={token}
                className="rounded bg-surface-container-high px-2 py-1 text-xs text-on-surface-variant"
              >
                {token}
              </code>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
