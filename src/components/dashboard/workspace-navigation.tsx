"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import {
  CORE_NAVIGATION,
  NAVIGATION_GROUPS,
  isNavigationActive,
} from "@/lib/navigation";

export function WorkspaceNavigation() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main navigation"
      className="hidden h-full items-center gap-6 lg:flex xl:gap-8"
    >
      {CORE_NAVIGATION.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={
            isNavigationActive(pathname, item.href) ? "page" : undefined
          }
          className="inline-flex h-full items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground transition-colors hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
        >
          {item.label}
        </Link>
      ))}
      {NAVIGATION_GROUPS.map((group) => (
        <details
          key={group.label}
          className="group relative h-full"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary
            className={`flex h-full list-none items-center gap-1.5 border-b-2 text-sm font-medium [&::-webkit-details-marker]:hidden ${group.links.some((item) => isNavigationActive(pathname, item.href)) ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}
          >
            {group.label}
            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
          </summary>
          <div
            className="absolute left-0 top-full z-50 mt-2 w-56 rounded-lg border bg-popover p-2 shadow-md"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) {
                const details = event.currentTarget.closest("details");
                if (details) details.open = false;
              }
            }}
          >
            {group.links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="block rounded-md px-3 py-2.5 text-sm text-foreground hover:bg-accent focus-visible:bg-accent"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </details>
      ))}
    </nav>
  );
}
