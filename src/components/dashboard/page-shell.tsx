import type { ReactNode, Ref } from "react";
import { AREA_LABELS, type AreaKey } from "@/lib/area-labels";

/**
 * Every dashboard tool page sits in this shell. One content width, capped at 1280 and never centred, so every page
 * starts at the same left edge as the logo (the layout's <main> is the only centred box). At the top, the page's own
 * words on letterhead: a gold eyebrow naming its area in the menu's words, the page's h1, a gold rule that draws once,
 * the page's one line, and its main action at the right. Each page passes its own words; nothing here is new text.
 */
export function DashboardPage({
  area,
  eyebrow,
  title,
  titleAs = "h1",
  titleSize = "page",
  titleLabel,
  headingRef,
  beside,
  description,
  action,
  children,
}: {
  area?: AreaKey;
  /** A page that already had its own eyebrow keeps its words (Tasks: "Follow-ups") in place of the area's. */
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Settings' title stays an h2 over each tab's own h1, so a page never has two h1s. */
  titleAs?: "h1" | "h2";
  /** "label" sets the title small, as an eyebrow: Settings over a tab that has its own large h1. */
  titleSize?: "page" | "label";
  /** What a screen reader says for the title, when its shown words run together (Notifications: "Notifications, 3 unread"). */
  titleLabel?: string;
  /** A page that puts the reader on its h1 after an action (Showings, after Done) passes its ref; the h1 can then take focus. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** A quiet note on the title's line, outside the h1 so the heading's name stays the title (Contacts: its count). */
  beside?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const over = eyebrow ?? (area ? AREA_LABELS[area] : null);
  const Title = titleAs;
  const size = titleSize === "label" ? "eyebrow" : "text-display-lg";
  const heading = headingRef ? (
    <Title ref={headingRef} tabIndex={-1} aria-label={titleLabel} className={`${size} outline-none`}>
      {title}
    </Title>
  ) : (
    <Title aria-label={titleLabel} className={size}>{title}</Title>
  );
  return (
    <div className="w-full min-w-0 max-w-[1280px]">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 sm:flex-nowrap sm:items-start">
        <div className="min-w-0 max-w-3xl">
          {/* The eyebrow repeats the menu's word above the h1, so it is shown, not read out. */}
          {over ? <p aria-hidden="true" className="eyebrow mb-3">{over}</p> : null}
          {beside ? (
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              {heading}
              {beside}
            </div>
          ) : (
            heading
          )}
          {/* A small label (Settings over a tab) has no rule under it: it would sit there on its own. */}
          {titleSize === "label" ? null : <span aria-hidden="true" className="gold-rule rule-draw mt-5" />}
          {/* A sentence is one paragraph; a page with more than one line (Campaigns) passes its own paragraphs. */}
          {description ? (
            typeof description === "string" ? (
              <p className="mt-5 text-sm leading-6 text-muted-foreground">{description}</p>
            ) : (
              <div className="mt-5 space-y-1 text-sm leading-6 text-muted-foreground">{description}</div>
            )
          ) : null}
        </div>
        {/* From sm up, one spot on every page: past the eyebrow, centred on the title's own line (.text-display-lg's
            size and line height), however long the description. On a phone, under the words. */}
        {action ? (
          <div
            className={`flex w-full shrink-0 flex-wrap items-center gap-3 sm:w-auto sm:min-h-[calc(1.15*clamp(1.875rem,3.4vw,2.75rem))] sm:items-center ${over ? "sm:mt-7" : ""}`}
          >
            {action}
          </div>
        ) : null}
      </header>
      <div className="mt-8 sm:mt-10">{children}</div>
    </div>
  );
}

/**
 * The paper sheet a page's list sits on (DESIGN.md cards: paper, 10px corners, hairline ring, soft shadow). It clips
 * to its corners, so what is focusable inside draws its focus ring inward (LIST_FOCUS) to stay whole.
 */
export const LIST_SHEET = "overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]";
export const LIST_FOCUS = "focus-visible:-outline-offset-2";
/** One row of a list on a LIST_SHEET: hairlines between rows, none under the last, as the sheet's edge ends it. */
export const LIST_ROW = "border-b px-4 py-5 last:border-b-0 sm:px-6";
/** A row that opens as a whole answers the pointer, calmly; rows that only hold controls do not. */
export const LIST_ROW_HOVER = "transition-colors hover:bg-linen/60";
/** The linen strip at the head of a list sheet (DESIGN.md tables: linen header). */
export const LIST_HEAD = "border-b bg-linen";
