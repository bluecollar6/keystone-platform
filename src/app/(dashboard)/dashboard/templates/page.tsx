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
import { serverMessage } from "@/lib/server-message";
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
      toast.error(serverMessage(err, "Failed to delete"));
    }
  };

  const filtered =
    filterCategory === "all"
      ? templates
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      : templates?.filter((t: any) => t.category === filterCategory);

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">
            Email Templates
          </h1>
          <p className="mt-1.5 text-sm text-on-surface-variant">
            Design and manage reusable email templates for campaigns and drips.
          </p>
        </div>
        <Link
          href="/dashboard/templates/new"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          New Template
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="border-b border-border">
        <div className="flex flex-wrap gap-x-7 gap-y-1">
          <button
            onClick={() => setFilterCategory("all")}
            className={`-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors ${
              filterCategory === "all"
                ? "border-gold text-primary"
                : "border-transparent text-on-surface-variant hover:text-primary"
            }`}
          >
            All
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors ${
                filterCategory === cat
                  ? "border-gold text-primary"
                  : "border-transparent text-on-surface-variant hover:text-primary"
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
            className="flex flex-col justify-between rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] transition-shadow hover:shadow-md"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <span
                  className={`inline-flex h-5 items-center rounded-md px-2 text-[11px] font-medium capitalize ${
                    CATEGORY_COLORS[(template.category as Category) ?? "general"]
                  }`}
                >
                  {template.category ?? "general"}
                </span>
              </div>
              <h3 className="font-display text-lg font-normal text-primary">
                {template.name}
              </h3>
              <p className="mt-1 text-sm text-on-surface-variant line-clamp-2">
                {template.subject}
              </p>
            </div>
            <div className="mt-4 flex gap-2">
              <Link
                href={`/dashboard/templates/${template._id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-[0.8rem] font-medium text-primary transition-colors hover:border-gold/60 hover:bg-muted"
              >
                <Pencil className="h-3 w-3" strokeWidth={1.5} />
                Edit
              </Link>
              <Button
                size="sm"
                onClick={() => handleDelete(template._id)}
                className="border-border bg-card text-on-surface-variant shadow-none hover:bg-error-container hover:text-error hover:shadow-none"
              >
                <Trash2 className="mr-1.5 h-3 w-3" strokeWidth={1.5} />
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>

      {filtered?.length === 0 && (
        <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
          <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50"><FileText className="h-7 w-7 text-gold-deep" strokeWidth={1.25} /></div>
          <h3 className="font-display text-xl font-normal text-on-surface">
            No templates yet
          </h3>
          <p className="mt-1.5 max-w-sm text-sm text-on-surface-variant">
            Create your first email template to get started.
          </p>
        </div>
      )}
    </div>
  );
}
