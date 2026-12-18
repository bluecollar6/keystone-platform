"use client";
import Link from "next/link";
import type { KeyboardEvent, PointerEvent } from "react";
import { NAVIGATION_AREAS, type AreaKey } from "@/lib/navigation";

// One word's look. Row 2 uses the same classes for its invisible copies, so the copies are exactly as wide.
// The focus ring (the usual ring colour) is drawn just inside the word, so the bar does not cut off its top and
// bottom; -mx-1.5 px-1.5 gives it room without moving the words.
export const WORD_CLASS =
  "-mx-1.5 inline-flex h-full shrink-0 items-center border-b-2 px-1.5 focus-visible:-outline-offset-2 border-transparent pt-0.5 text-[0.8125rem] font-medium tracking-wide text-cream/70 transition-colors hover:text-cream aria-[current=page]:border-gold-bright aria-[current=page]:text-cream";

/**
 * The top bar's four words. No menus: hovering a word with a mouse, or reaching it by keyboard, peeks at its
 * area's row (the top bar does the showing); a click or tap goes to the area's first screen.
 */
export function WorkspaceNavigation({
  active,
  onPeek,
  onPointerDown,
  onFocus,
  onKeyDown,
}: {
  active: AreaKey | null;
  onPeek: (area: AreaKey, clientY: number) => void;
  onPointerDown: () => void;
  onFocus: (area: AreaKey) => void;
  onKeyDown: (area: AreaKey, event: KeyboardEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <nav aria-label="Main navigation" className="hidden h-full min-w-0 items-center gap-8 lg:flex">
      {NAVIGATION_AREAS.map((area) => (
        <Link
          key={area.key}
          id={`top-word-${area.key}`}
          href={area.href}
          aria-current={active === area.key ? "page" : undefined}
          onPointerEnter={(event: PointerEvent<HTMLAnchorElement>) => {
            if (event.pointerType === "mouse") onPeek(area.key, event.clientY);
          }}
          onPointerDown={onPointerDown}
          onFocus={() => onFocus(area.key)}
          onKeyDown={(event) => onKeyDown(area.key, event)}
          className={WORD_CLASS}
        >
          {area.label}
        </Link>
      ))}
    </nav>
  );
}
