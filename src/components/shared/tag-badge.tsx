"use client";

import { getTagBadgeClasses } from "@/lib/tag-colors";

export function TagBadge({ name }: { name: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getTagBadgeClasses(name)}`}
    >
      {name}
    </span>
  );
}
