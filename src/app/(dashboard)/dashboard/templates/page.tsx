"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { FileText, Plus, Pencil, Trash2 } from "lucide-react";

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
  const removeTemplate = useMutation(api.templates.remove);

  const [filterCategory, setFilterCategory] = useState<Category | "all">("all");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleDelete = async (id: any) => {
    try {
      await removeTemplate({ id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    }
  };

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
        <Link
          href="/dashboard/templates/new"
          className="inline-flex items-center gap-2 rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg font-semibold text-sm transition-all hover:scale-105 active:scale-95"
        >
          <Plus className="h-4 w-4" />
          New Template
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl bg-surface-container-low p-6">
        <div className="flex flex-wrap gap-2">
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
      </div>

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
              <Link
                href={`/dashboard/templates/${template._id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-high px-4 py-1.5 text-xs font-semibold text-primary-gold transition-colors hover:bg-surface-container-highest"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </Link>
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
