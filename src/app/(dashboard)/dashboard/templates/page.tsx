"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { TEMPLATE_VARIABLES } from "../../../../../convex/templates";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"

type Category = "drip" | "newsletter" | "alert" | "general";
const CATEGORIES: Category[] = ["drip", "newsletter", "alert", "general"];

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
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Email Templates</h1>
        <Button onClick={() => setShowCreate(true)}>
          New Template
        </Button>
      </div>

      {/* Filter */}
      <div className="mt-4 flex gap-2">
        <Button
          size="sm"
          variant={filterCategory === "all" ? "default" : "outline"}
          onClick={() => setFilterCategory("all")}
        >
          All
        </Button>
        {CATEGORIES.map((cat) => (
          <Button
            key={cat}
            size="sm"
            variant={filterCategory === cat ? "default" : "outline"}
            onClick={() => setFilterCategory(cat)}
          >
            {cat.charAt(0).toUpperCase() + cat.slice(1)}
          </Button>
        ))}
      </div>

      {/* Create/Edit Form */}
      {showCreate && (
        <div className="mt-6 rounded-lg border p-4 space-y-4">
          <h2 className="text-lg font-semibold">
            {editingId ? "Edit Template" : "New Template"}
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Name</Label>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Category</Label>
              <Select value={category} onValueChange={(v) => v !== null && setCategory(v as Category)}>
                <SelectTrigger className="mt-1 w-full">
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
            <Label>Subject</Label>
            <Input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1"
              placeholder="Use {{firstName}}, {{agentName}}, etc."
            />
          </div>
          <div>
            <Label>Body</Label>
            <RichTextEditor content={body} onChange={setBody} />
          </div>
          <div className="text-xs text-muted-foreground">
            Variables: {Object.keys(TEMPLATE_VARIABLES).join(", ")}
          </div>

          {/* Preview toggle */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowPreview(!showPreview)}
          >
            {showPreview ? "Hide Preview" : "Show Preview"}
          </Button>

          {showPreview && (
            <div className="rounded border bg-muted/20 p-4">
              <p className="text-sm font-medium">
                Subject: {previewSubject}
              </p>
              <div
                className="mt-2 prose prose-sm max-w-none"
                dangerouslySetInnerHTML={{ __html: previewBody }}
              />
            </div>
          )}

          <div className="flex gap-2">
            <Button onClick={handleSave}>
              {editingId ? "Update" : "Create"}
            </Button>
            <Button variant="ghost" onClick={resetForm}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Template List */}
      <div className="mt-6 space-y-2">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {filtered?.map((template: any) => (
          <div
            key={template._id}
            className="flex items-center justify-between rounded-lg border p-3"
          >
            <div>
              <p className="font-medium">{template.name}</p>
              <p className="text-sm text-muted-foreground">
                {template.subject}
              </p>
              <span className="text-xs text-muted-foreground">
                {template.category ?? "general"}
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleEdit(template)}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleDelete(template._id)}
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
        {filtered?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No templates yet. Create your first one above.
          </p>
        )}
      </div>
    </div>
  );
}
