"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { NAVIGATION_AREAS, UTILITY_LINKS, areaOf, isNavigationActive, type AreaKey } from "@/lib/navigation";

const LINK =
  "flex min-h-11 items-center rounded-md px-3 text-sm text-foreground hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-primary";

/** The phone menu: Today, the same areas as the top bar with one group open at a time (the page's own first), then Personalize and Settings. */
export function SidebarNav() {
  const pathname = usePathname();
  const [openGroup, setOpenGroup] = useState<AreaKey | null>(() => areaOf(pathname));
  // Moving to another page opens that page's group.
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setOpenGroup(areaOf(pathname));
  }
  const current = (href: string) => (isNavigationActive(pathname, href) ? "page" : undefined);
  return (
    <nav aria-label="Mobile navigation" className="space-y-1 px-4">
      {NAVIGATION_AREAS.map((area) =>
        area.screens.length === 0 ? (
          <Link key={area.key} href={area.href} aria-current={current(area.href)} className={LINK}>
            {area.label}
          </Link>
        ) : (
          <div key={area.key}>
            <button
              type="button"
              aria-expanded={openGroup === area.key}
              aria-controls={`mobile-group-${area.key}`}
              onClick={() => setOpenGroup(openGroup === area.key ? null : area.key)}
              className="flex min-h-11 w-full items-center justify-between rounded-md px-3 text-sm font-medium text-foreground hover:bg-accent"
            >
              {area.label}
              <ChevronDown
                aria-hidden="true"
                strokeWidth={1.5}
                className={`h-4 w-4 transition-transform ${openGroup === area.key ? "rotate-180" : ""}`}
              />
            </button>
            <div id={`mobile-group-${area.key}`} className="grid grid-cols-1 gap-1 pl-3 sm:grid-cols-2">
              {openGroup === area.key &&
                area.screens.map((screen) => (
                  <Link key={screen.href} href={screen.href} aria-current={current(screen.href)} className={LINK}>
                    {screen.label}
                  </Link>
                ))}
            </div>
          </div>
        ),
      )}
      {UTILITY_LINKS.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-sand pt-2">
          {UTILITY_LINKS.map((item) => (
            <Link key={item.href} href={item.href} aria-current={current(item.href)} className={LINK}>
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
