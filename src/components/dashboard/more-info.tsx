import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * An explanation that stays shut until it is asked for. The screen shows the
 * controls; the reading is one press away for whoever wants it.
 */
export function MoreInfo({ label = "How this works", children, className = "" }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <details className={`group ${className}`}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-sm text-xs font-medium tracking-wide text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 max-w-prose space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </details>
  );
}
