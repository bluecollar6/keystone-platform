"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { BRAND_WIDTH, Brand } from "@/components/shared/brand";
import { MobileNavigation } from "@/components/dashboard/mobile-navigation";
import { WORD_CLASS, WorkspaceNavigation } from "@/components/dashboard/workspace-navigation";
import {
  NAVIGATION_AREAS,
  UTILITY_LINKS,
  areaOf,
  isNavigationActive,
  type AreaKey,
  type NavigationArea,
} from "@/lib/navigation";

// Rows 1 and 2 share this container, so their left edges are the same at every width.
// The main's width and padding (layout.tsx), and from sm up the rows end where the page's content ends: the main's
// 2rem padding plus the page shell's 1280 (page-shell.tsx), so the account button sits over the page's action.
const ROW_CONTAINER = "mx-auto flex max-w-[1600px] px-4 sm:px-8 sm:pr-[max(2rem,calc(min(100%,1600px)-1312px))]";
// How long another word must stay hovered before a showing peek switches to it.
const HOVER_SWITCH_MS = 150;

/**
 * The dashboard's top bar. Row 1 (forest, sticky): the logo, the four area words, and Personalize, Settings and
 * `tools` (the bell and account button) at the right. Row 2 (paper, in the page's flow, so it scrolls away): the
 * current area's screens. A peek at another area lies over the page from the bar's bottom edge, exactly where
 * row 2 sits at the top of the page, so nothing moves; while it shows, row 2 is out of sight and out of reach.
 */
export function DashboardTopBar({ tools }: { tools: ReactNode }) {
  const pathname = usePathname();
  const current = areaOf(pathname);
  const active: AreaKey | null = pathname === "/dashboard" ? "today" : current;
  const [peek, setPeek] = useState<AreaKey | null>(null);
  // A new page ends any peek.
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setPeek(null);
  }
  // Focus that comes from a press (a tap or click) or from Escape putting it back does not peek.
  const pressing = useRef(false);
  const quiet = useRef(false);
  // A switch from one peek to another waits for the pointer to stay on the new word (see hoverWord).
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingKey = useRef<AreaKey | null>(null);
  const lastY = useRef<number | null>(null);
  const movedDown = useRef(false);
  const cancelPending = () => {
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = null;
    pendingKey.current = null;
  };
  useEffect(() => cancelPending, []);

  // Whether the page's own row is in sight below the bar; once it has scrolled away, the area's own word can peek it.
  const header = useRef<HTMLElement>(null);
  const ownRow = useRef<HTMLDivElement>(null);
  const [rowInView, setRowInView] = useState(true);

  const withScreens = (key: AreaKey | null) =>
    NAVIGATION_AREAS.find((area) => area.key === key && area.screens.length > 0) ?? null;
  const currentArea = withScreens(current);
  const peekArea = peek !== null && (peek !== current || !rowInView) ? withScreens(peek) : null;

  useEffect(() => {
    const row = ownRow.current;
    if (!row || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setRowInView(entry.isIntersecting), {
      rootMargin: `-${header.current?.offsetHeight ?? 0}px 0px 0px 0px`,
    });
    observer.observe(row);
    return () => observer.disconnect();
  }, [currentArea?.key]);

  const schedule = (key: AreaKey) => {
    cancelPending();
    pendingKey.current = key;
    pending.current = setTimeout(() => {
      pending.current = null;
      pendingKey.current = null;
      setPeek(key);
    }, HOVER_SWITCH_MS);
  };

  // Menu aim. A word takes the row only when the pointer is not heading down to a row: while it travels downward,
  // a word it enters must hold it for HOVER_SWITCH_MS, and every move with any downward travel starts the wait
  // again (see trackPointer), so a diagonal from "Marketing" to "Blog", or from "People" to "Email templates" on
  // the Contacts page, never flips the row however slowly it crosses "Properties". This holds for the first peek
  // too. Reaching the peek, or leaving the bar into the page's own row, cancels the wait. Entered level, upward,
  // or straight from outside the bar (coming down from the browser's top edge: there is no row to protect yet,
  // and the person is aiming at the word itself), the first peek shows at once.
  const hoverWord = (key: AreaKey, clientY: number) => {
    const headingDown = lastY.current !== null && (movedDown.current || clientY - lastY.current >= 1);
    cancelPending();
    if (peekArea === null && !headingDown) setPeek(key);
    else if (key !== peek) schedule(key);
  };

  const trackPointer = (clientY: number) => {
    const dy = lastY.current === null ? 0 : clientY - lastY.current;
    lastY.current = clientY;
    movedDown.current = dy >= 1;
    if (dy >= 1 && pendingKey.current !== null) schedule(pendingKey.current);
  };

  const endPeek = () => {
    cancelPending();
    setPeek(null);
  };

  const backToWord = (key: AreaKey) => {
    quiet.current = true;
    document.getElementById(`top-word-${key}`)?.focus();
    quiet.current = false;
    endPeek();
  };

  const wordKeys = (key: AreaKey, event: KeyboardEvent<HTMLAnchorElement>) => {
    if (event.key === "Escape") {
      endPeek();
    } else if (event.key === "ArrowDown") {
      const rowId = peekArea?.key === key ? "area-tabs-peek" : key === current ? "area-tabs" : null;
      const first = rowId ? document.getElementById(rowId)?.querySelector("a") : null;
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <>
      <header
        ref={header}
        className="surface-forest sticky top-0 z-30 shadow-md"
        onPointerOver={(event) => trackPointer(event.clientY)}
        onPointerMove={(event) => trackPointer(event.clientY)}
        onPointerLeave={() => {
          lastY.current = null;
          movedDown.current = false;
          endPeek();
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) endPeek();
        }}
        onFocus={(event) => {
          // Focus on anything in the bar but an area word or the peek's own tabs (the logo, Personalize,
          // Settings, the bell, the account button) puts the page's own row back.
          const target = event.target as HTMLElement;
          if (!target.id.startsWith("top-word-") && !target.closest("#area-tabs-peek")) endPeek();
        }}
      >
        <div className={`${ROW_CONTAINER} h-18 items-center justify-between gap-4`}>
          <div className="flex h-full min-w-0 items-center gap-10">
            <div className="flex shrink-0 items-center gap-3">
              <MobileNavigation />
              <Brand href="/dashboard" tone="dark" />
            </div>
            <WorkspaceNavigation
              active={active}
              onPeek={hoverWord}
              onPointerDown={() => {
                pressing.current = true;
              }}
              onFocus={(key) => {
                const fromPress = pressing.current || quiet.current;
                pressing.current = false;
                if (!fromPress) {
                  // The keyboard switches at once.
                  cancelPending();
                  setPeek(key);
                }
              }}
              onKeyDown={wordKeys}
            />
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            {UTILITY_LINKS.length > 0 && (
              <nav aria-label="Account" className="hidden items-center gap-5 pr-2 lg:flex">
                {UTILITY_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isNavigationActive(pathname, item.href) ? "page" : undefined}
                    className="inline-flex h-11 items-center border-b-2 border-transparent pt-0.5 text-xs font-medium tracking-wide text-cream/70 transition-colors hover:text-cream aria-[current=page]:border-gold-bright aria-[current=page]:text-cream"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            )}
            {tools}
          </div>
        </div>
        <div aria-hidden="true" className="gold-hairline opacity-70" />
        {peekArea && (
          <div className="absolute inset-x-0 top-full hidden border-b border-sand bg-paper shadow-md lg:block" onPointerEnter={cancelPending}>
            <AreaTabs id="area-tabs-peek" area={peekArea} pathname={pathname} onEscape={() => backToWord(peekArea.key)} />
          </div>
        )}
      </header>
      {currentArea && (
        <div ref={ownRow} className={`hidden border-b border-sand bg-paper lg:block ${peekArea ? "invisible" : ""}`} inert={peekArea !== null}>
          <AreaTabs id="area-tabs" area={currentArea} pathname={pathname} onEscape={() => backToWord(currentArea.key)} />
        </div>
      )}
    </>
  );
}

// A deliberate overestimate of a letter's width in the words (13px) and tabs (14px), so a fit is never claimed
// that the page cannot give; the gaps are the classes' own (gap-8 between words, gap-x-7 and px-0.5 for tabs).
const LETTER_PX = 8;
const WORD_GAP_PX = 32;
const TAB_GAP_PX = 28;
const TAB_PADDING_PX = 4;
// The narrowest desktop width (lg, 1024) less the row's padding (2 × 32), the logo and the gap after it (40).
const ROOM_AT_LG = 1024 - 64 - BRAND_WIDTH - 40;

/**
 * Whether an area's tabs start under its own word (true) or fall back to under Today (false). Decided without
 * measuring: the words before it plus its tabs, at a generous letter width, must fit the row at its narrowest.
 * With everything on, every area fits today (People's six tabs come to about 724 of 784 px).
 */
export function tabsStartUnderWord(key: AreaKey, areas: NavigationArea[]): boolean {
  const at = areas.findIndex((area) => area.key === key);
  if (at < 0) return false;
  const before = areas.slice(0, at).reduce((sum, area) => sum + area.label.length * LETTER_PX + WORD_GAP_PX, 0);
  const screens = areas[at].screens;
  const tabs =
    screens.reduce((sum, screen) => sum + screen.label.length * LETTER_PX + TAB_PADDING_PX, 0) +
    Math.max(0, screens.length - 1) * TAB_GAP_PX;
  return before + tabs <= ROOM_AT_LG;
}

function AreaTabs({
  id,
  area,
  pathname,
  onEscape,
}: {
  id: string;
  area: NavigationArea;
  pathname: string;
  onEscape: () => void;
}) {
  // Row 2 repeats row 1's structure without measuring anything: the same container and gap, a space the logo's
  // fixed width, then invisible copies of the words before this area's own word (same classes, so the same
  // widths), so the tabs start under that word and the way down from it is short and straight.
  const at = NAVIGATION_AREAS.findIndex((each) => each.key === area.key);
  const copies = tabsStartUnderWord(area.key, NAVIGATION_AREAS) ? NAVIGATION_AREAS.slice(0, Math.max(0, at)) : [];
  return (
    <div className={`${ROW_CONTAINER} h-11 gap-10`}>
      <div aria-hidden="true" className="shrink-0" style={{ width: `${BRAND_WIDTH}px` }} />
      <div className="flex h-full min-w-0 items-center gap-8">
        {copies.map((copy) => (
          <span key={copy.key} aria-hidden="true" inert className={`${WORD_CLASS} invisible`}>
            {copy.label}
          </span>
        ))}
        <nav
          id={id}
          aria-label={`${area.label} screens`}
          className="flex min-w-0 gap-x-7 overflow-x-auto"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onEscape();
            }
          }}
        >
          {area.screens.map((screen) => (
            <Link
              key={screen.href}
              href={screen.href}
              aria-current={isNavigationActive(pathname, screen.href) ? "page" : undefined}
              className="inline-flex h-11 shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-0.5 text-sm font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-[current=page]:border-gold aria-[current=page]:text-foreground"
            >
              {screen.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
