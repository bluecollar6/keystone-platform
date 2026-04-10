"use client";

import Link from "next/link";
import { type LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel: string;
  actionHref?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="rounded-2xl bg-surface-container-low p-4 mb-4">
        <Icon className="h-8 w-8 text-on-surface-variant" />
      </div>
      <h3 className="font-heading text-lg font-semibold text-on-surface mb-1">
        {title}
      </h3>
      <p className="text-sm text-on-surface-variant max-w-sm mb-6">
        {description}
      </p>
      {actionHref ? (
        <Link
          href={actionHref}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary hover:bg-primary/90 transition-colors"
        >
          {actionLabel}
        </Link>
      ) : onAction ? (
        <button
          onClick={onAction}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary hover:bg-primary/90 transition-colors"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
