"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { TEMPLATE_VARIABLES } from "@/lib/template-variables";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { FileText, Plus, Pencil, Trash2, Eye, EyeOff } from "lucide-react";

type Category = "drip" | "newsletter" | "alert" | "general";
const CATEGORIES: Category[] = ["drip", "newsletter", "alert", "general"];

const CATEGORY_COLORS: Record<Category, string> = {
  drip: "bg-info-container text-info",
  newsletter: "bg-success-container text-success",
  alert: "bg-warning-container text-warning",
  general: "bg-surface-container-highest text-on-surface-variant",
};

export default function TemplatesPage() {
  const templates = useAuthedQuery(api.templates.list, {});
  const createTemplate = useMutation(api.templates.create);
  const updateTemplate = useMutation(api.templates.update);
  const removeTemplate = useMutation(api.templates.remove);

  const [filterCategory, setFilterCategory] = useState<Category | "all">(
    "all"
  );
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<Category>("general");
  const [showPreview, setShowPreview] = useState(false);

  const resetForm = () => {
    setName("");
    setSubject("");
    setBody("");
    setCategory("general");
    setShowCreate(false);
    setEditingId(null);
    setShowPreview(false);
  };

  const handleSave = async () => {
    if (!name.trim() || !subject.trim()) return;

    if (editingId) {
      await updateTemplate({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        id: editingId as any,
        name,
        subject,
        body,
        category,
      });
    } else {
      await createTemplate({ name, subject, body, category });
    }
    resetForm();
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleEdit = (template: any) => {
    setEditingId(template._id);
    setName(template.name);
    setSubject(template.subject);
    setBody(template.body);
    setCategory(template.category ?? "general");
    setShowCreate(true);
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleDelete = async (id: any) => {
    try {
      await removeTemplate({ id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    }
  };

  // Apply variable substitution for preview
  const previewSubject = Object.entries(TEMPLATE_VARIABLES).reduce(
    (s, [k, v]) => s.replaceAll(k, v),
    subject
  );
  const previewBody = Object.entries(TEMPLATE_VARIABLES).reduce(
    (s, [k, v]) => s.replaceAll(k, v),
    body
  );

  const filtered =
    filterCategory === "all"
      ? templates
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      : templates?.filter((t: any) => t.category === filterCategory);

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">
            Email Templates
          </h2>
          <p className="mt-2 text-on-surface-variant">
            Design and manage reusable email templates for campaigns and drips.
          </p>
        </div>
        <Button
          onClick={() => setShowCreate(true)}
          className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg"
        >
          <Plus className="mr-2 h-4 w-4" />
          New Template
        </Button>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2">
        <button
          onClick={() => setFilterCategory("all")}
          className={`rounded-full px-6 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
            filterCategory === "all"
              ? "bg-primary text-on-primary shadow-md"
              : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
          }`}
        >
          All
        </button>
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setFilterCategory(cat)}
            className={`rounded-full px-6 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
              filterCategory === cat
                ? "bg-primary text-on-primary shadow-md"
                : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
            }`}
          >
            {cat.charAt(0).toUpperCase() + cat.slice(1)}
          </button>
        ))}
      </div>

      {/* Create/Edit Form */}
      {showCreate && (
        <div className="rounded-xl bg-surface-container-lowest shadow-soft p-6 space-y-6">
          <h2 className="font-heading text-2xl font-bold text-primary-gold">
            {editingId ? "Edit Template" : "New Template"}
          </h2>
          <div className="grid grid-cols-2 gap-6">
            <div>
              <Label className="text-label text-on-surface-variant mb-2 block">Name</Label>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border-outline-variant/30"
              />
            </div>
            <div>
              <Label className="text-label text-on-surface-variant mb-2 block">Category</Label>
              <Select value={category} onValueChange={(v) => v !== null && setCategory(v as Category)}>
                <SelectTrigger className="rounded-xl border-outline-variant/30 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat.charAt(0).toUpperCase() + cat.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-label text-on-surface-variant mb-2 block">Subject</Label>
            <Input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="rounded-xl border-outline-variant/30"
              placeholder="Use {{firstName}}, {{agentName}}, etc."
            />
          </div>
          <div>
            <Label className="text-label text-on-surface-variant mb-2 block">Body</Label>
            <RichTextEditor content={body} onChange={setBody} />
          </div>
          <div className="text-xs text-on-surface-variant">
            Variables: {Object.keys(TEMPLATE_VARIABLES).join(", ")}
          </div>

          {/* Preview toggle */}
          <Button
            onClick={() => setShowPreview(!showPreview)}
            className="rounded-full bg-surface-container-high text-primary-gold"
          >
            {showPreview ? (
              <><EyeOff className="mr-2 h-4 w-4" /> Hide Preview</>
            ) : (
              <><Eye className="mr-2 h-4 w-4" /> Show Preview</>
            )}
          </Button>

          {showPreview && (
            <div className="rounded-xl bg-surface-container-low p-6">
              <p className="text-sm font-medium text-on-surface-variant">
                Subject: {previewSubject}
              </p>
              {/* NOTE: previewBody is generated from user-authored template content, not external input */}
              <div
                className="mt-3 prose prose-sm max-w-none"
                dangerouslySetInnerHTML={{ __html: previewBody }}
              />
            </div>
          )}

          <div className="flex gap-3">
            <Button
              onClick={handleSave}
              className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg"
            >
              {editingId ? "Update" : "Create"}
            </Button>
            <Button
              onClick={resetForm}
              className="rounded-full bg-surface-container-high text-primary-gold"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Template Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {filtered?.map((template: any) => (
          <div
            key={template._id}
            className="rounded-xl bg-surface-container-lowest shadow-soft p-5 flex flex-col justify-between transition-shadow hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span
                  className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${
                    CATEGORY_COLORS[(template.category as Category) ?? "general"]
                  }`}
                >
                  {template.category ?? "general"}
                </span>
              </div>
              <h3 className="font-heading text-lg font-bold text-primary-gold">
                {template.name}
              </h3>
              <p className="mt-1 text-sm text-on-surface-variant line-clamp-2">
                {template.subject}
              </p>
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                size="sm"
                onClick={() => handleEdit(template)}
                className="rounded-full bg-surface-container-high text-primary-gold"
              >
                <Pencil className="mr-1.5 h-3 w-3" />
                Edit
              </Button>
              <Button
                size="sm"
                onClick={() => handleDelete(template._id)}
                className="rounded-full bg-surface-container-high text-on-surface-variant hover:bg-error-container hover:text-error"
              >
                <Trash2 className="mr-1.5 h-3 w-3" />
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>

      {filtered?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20">
          <FileText className="h-12 w-12 text-on-surface-variant/40" />
          <h3 className="font-heading text-2xl font-bold text-primary-gold mt-4">
            No templates yet
          </h3>
          <p className="mt-2 text-on-surface-variant">
            Create your first email template to get started.
          </p>
        </div>
      )}
    </div>
  );
}
