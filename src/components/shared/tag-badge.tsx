"use client";

import { getTagBadgeClasses } from "@/lib/tag-colors";

export function TagBadge({ name }: { name: string }) {
  return (
    <span
      className={`inline-flex h-5 max-w-full items-center rounded-md px-2 text-xs font-medium leading-none ${getTagBadgeClasses(name)}`}
    >
      {name}
    </span>
  );
}
