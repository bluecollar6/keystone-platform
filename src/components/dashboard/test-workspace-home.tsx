"use client";

import Link from "next/link";
import { TodayFollowUps } from "@/components/dashboard/today-follow-ups";
import { TodayPlannedPosts } from "@/components/dashboard/today-planned-posts";
import { TODAY_ROWS, TODAY_SHEET, TODAY_SHEET_HEAD } from "@/components/dashboard/today-look";
import { useState, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { ArrowRight, CalendarDays, Check } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useCanEdit } from "@/hooks/use-can-edit";
import { useDealDates } from "@/hooks/use-deal-dates";
import { localToday, useLocalToday } from "@/hooks/use-local-today";
import { dayOf } from "@/lib/deal-words";
import { featureOn } from "@/lib/feature-readiness";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import { STAGE_LABELS } from "../../../convex/lib/propertyStages";

type PropertyRow = FunctionReturnType<typeof api.properties.list>[number];
const MAX_PROPERTIES_ON_TODAY = 5;

const DAY = 24 * 60 * 60 * 1000;

/** "Overdue by 2 days", "Due today", "Due Friday": how a person would say it. */
export function describeDue(dueDate: number, now: number): { label: string; overdue: boolean } {
  const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((startOfDay(dueDate) - startOfDay(now)) / DAY);
  if (days < 0) {
    return { label: `Overdue by ${-days} ${days === -1 ? "day" : "days"}`, overdue: true };
  }
  if (days === 0) return { label: "Due today", overdue: false };
  if (days === 1) return { label: "Due tomorrow", overdue: false };
  return {
    label: `Due ${new Date(dueDate).toLocaleDateString(undefined, { weekday: "long" })}`,
    overdue: false,
  };
}

type DealDateRow = ReturnType<typeof useDealDates>["rows"][number];
/** The deal dates "Due this week" shows; `looking` while they are still being looked through. */
type DueDealDates = { rows: DealDateRow[]; looking: boolean; more: boolean };
const NO_DEAL_DATES: DueDealDates = { rows: [], looking: false, more: false };
/** The most deal dates shown of each stretch (late, and coming): the rest are on the Dates list. */
const DEAL_DATES_SHOWN = 10;
/** How hard each stretch looks on its own: a few pages at most, as Today is opened often. */
const DEAL_DATES_ASK = { wanted: DEAL_DATES_SHOWN, turns: 2 };

/** The deals' dates for "Due this week", from the agent's own today: kept by the day, so a new day looks afresh. */
function WithDealDates({ children }: { children: (deals: DueDealDates) => React.ReactNode }) {
  const today = useLocalToday();
  return (
    <DealDatesFrom key={today} today={today}>
      {children}
    </DealDatesFrom>
  );
}

/** Late (before today, latest first) and coming (today through a week on, soonest first): a few of each. */
function DealDatesFrom({ today, children }: { today: string; children: (deals: DueDealDates) => React.ReactNode }) {
  const late = useDealDates({ to: dayOf(Date.parse(today) - DAY) }, DEAL_DATES_ASK);
  const coming = useDealDates({ from: today, to: dayOf(Date.parse(today) + 7 * DAY) }, DEAL_DATES_ASK);
  const shown = [...late.rows.slice(0, DEAL_DATES_SHOWN), ...coming.rows.slice(0, DEAL_DATES_SHOWN)];
  const more = [late, coming].some((dates) => dates.more || dates.moreClosings || dates.rows.length > DEAL_DATES_SHOWN);
  return <>{children({ rows: shown, looking: late.looking || coming.looking, more })}</>;
}

// Today's look (today-look.ts): paper sheets for what needs the agent; the first thing due gets real weight.
const SHEET = TODAY_SHEET;
const SHEET_HEAD = TODAY_SHEET_HEAD;
const ROWS = TODAY_ROWS;
const FIRST_TITLE = "font-display text-xl leading-snug";
const TITLE = "text-sm font-medium";

/**
 * "Good morning, Sam" over "Thursday, December 18", from the agent's own clock. Filled in only in the browser once it
 * has started (the server's clock and time zone are not the agent's); each line has a fixed height, so the empty slot
 * the server sends takes the same room and nothing moves. Not headings: "Today" stays the page's only h1.
 */
function TodayGreeting() {
  const me = useAuthedQuery(api.users.getCurrent, {}) as { name?: string } | null | undefined;
  // The server's answer is empty; the browser's is read from its clock, again each minute and on coming back to the tab.
  const clock = useSyncExternalStore(watchClock, readClock, () => "");
  const [greeting = "", date = ""] = clock ? clock.split("|") : [];
  const firstName = (typeof me?.name === "string" ? me.name : "").trim().split(/\s+/)[0] ?? "";
  return (
    <p id="today-greeting" className="mt-3 text-foreground">
      <span className="block h-8 truncate text-display-md leading-8">{greeting ? `${greeting}${firstName ? `, ${firstName}` : ""}` : ""}</span>
      <span className="block h-8 truncate text-display-md leading-8 text-muted-foreground">{date}</span>
    </p>
  );
}

/** The greeting and the date on the agent's clock, as one string, so the same minute gives the same answer. */
function readClock(): string {
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return `${greeting}|${now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`;
}

function watchClock(change: () => void): () => void {
  const timer = window.setInterval(change, 60_000);
  window.addEventListener("focus", change);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", change);
  };
}

/** A deal's date in "Due this week": no tick box (it is ticked on the deal), and it leads to its own line there. */
function DealDateRow({ row, now, first }: { row: DealDateRow; now: number; first: boolean }) {
  const [year, month, day] = row.day.split("-").map(Number);
  const due = describeDue(new Date(year, month - 1, day).getTime(), now);
  const line = "itemId" in row && row.itemId ? `deal-item-${row.itemId}` : "deal-closing";
  return (
    <li className="border-b">
      <Link href={`/dashboard/transactions/${row.transactionId}#${line}`} className={`group flex items-center gap-4 ${first ? "py-6" : "py-5"}`}>
        <CalendarDays className="mx-1 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        <span className="block min-w-0 flex-1">
          <span className={`block truncate group-hover:text-primary group-hover:underline ${first ? FIRST_TITLE : TITLE}`}>{`${row.title} · ${row.propertyAddress}`}</span>
          <span className={`mt-1 block text-xs ${due.overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>{due.label}</span>
        </span>
      </Link>
    </li>
  );
}

const SHORTCUTS = [
  {
    href: "/dashboard/properties",
    title: "Properties",
    description:
      "Every listing you are working, its stage, photos and description.",
  },
  {
    href: "/dashboard/contacts",
    title: "Contacts & households",
    description:
      "Find a person, review both addresses, and keep notes and tags up to date.",
  },
  {
    href: "/dashboard/contacts/import",
    title: "Import contacts",
    description:
      "Review your Excel or CSV file, match fields, and choose how to handle duplicates.",
  },
  {
    href: "/dashboard/tasks",
    title: "Follow-up tasks",
    description: "Create a reminder, set a due date, and mark work complete.",
  },
];

/** Shown with the others only while Deals is switched on. */
const DEALS_SHORTCUT = {
  href: "/dashboard/transactions",
  title: "Deals",
  description: "Each sale under contract: its checklist, dates, documents and the people on it.",
};

/**
 * The home screen: what needs doing first, then the ways into the workspace.
 * Tasks shown are the unfinished ones that are overdue or due within a week.
 */
export function TestWorkspaceHome() {
  const tasks = useAuthedQuery(api.tasksCrud.listUpcoming, {}) as
    | Doc<"tasks">[]
    | undefined;
  const properties = useAuthedQuery(api.properties.list, {}) as
    | PropertyRow[]
    | undefined;
  // Only used to tick off the first-run steps below.
  const contacts = useAuthedQuery(api.contacts.setupProgress, {});
  const allTasks = useAuthedQuery(api.tasksCrud.list, {}) as
    | unknown[]
    | undefined;
  const updateTask = useMutation(api.tasksCrud.update);
  const canEdit = useCanEdit();
  // No campaign yet: one line points to making the first, for someone who can (the list Campaigns itself reads, bounded).
  const campaigns = useAuthedQuery(api.campaigns.list, featureOn("campaigns") && canEdit ? {} : "skip") as
    | unknown[]
    | undefined;
  const [now] = useState(() => Date.now());
  const [finishing, setFinishing] = useState<Id<"tasks"> | null>(null);
  const shortcuts = featureOn("transactions") ? [...SHORTCUTS, DEALS_SHORTCUT] : SHORTCUTS;

  async function complete(task: Doc<"tasks">) {
    setFinishing(task._id);
    try {
      await updateTask({ id: task._id, status: "completed" });
      toast.success(`Done: ${task.title}`);
    } catch {
      toast.error("That task could not be marked done. Try again.");
    } finally {
      setFinishing(null);
    }
  }

  const setupLoaded =
    contacts !== undefined && allTasks !== undefined && properties !== undefined;
  const steps = [
    {
      done: (properties?.length ?? 0) > 0,
      title: "Add your first property",
      detail:
        "Paste a listing link or type an address. Photos, a description and a flyer follow from it.",
      // Straight to the add form, as "Add a task" opens the task form.
      href: "/dashboard/properties?new=true",
      action: "Add a property",
    },
    {
      done: contacts?.hasContacts ?? false,
      title: "Bring in your contacts",
      detail:
        "Drop in an Excel or CSV file. We match the columns and you review everything before it is saved.",
      href: "/dashboard/contacts/import",
      action: "Import a file",
    },
    {
      done: contacts?.hasTagged ?? false,
      title: "Tag someone",
      detail:
        "Tags are labels like Buyer or Past Client. Open a contact and add one so you can find groups of people fast.",
      href: "/dashboard/contacts",
      action: "Open contacts",
    },
    {
      done: (allTasks?.length ?? 0) > 0,
      title: "Set your first follow-up",
      detail:
        "A follow-up is a reminder to call, write, or visit. Give it a date and it shows up here when it is due.",
      href: "/dashboard/tasks?new=true",
      action: "Add a follow-up",
    },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const nextStep = steps.find((step) => !step.done);

  /** What is due this week: the tasks, and once Deals is on, the deals' late and coming dates among them by day. */
  const dueList = (deals: DueDealDates) => {
    const taskRows = (tasks ?? []).map((task) => ({ day: localToday(new Date(task.dueDate as number)), task }));
    const dealRows = deals.rows.map((row) => ({ day: row.day, row }));
    // Tasks keep their own order; deal dates go among them by day, after the tasks of the same day.
    const entries =
      dealRows.length === 0
        ? taskRows
        : [...taskRows, ...dealRows].sort((a, b) => (a.day === b.day ? ("task" in a ? 0 : 1) - ("task" in b ? 0 : 1) : a.day < b.day ? -1 : 1));
    if (tasks === undefined || (entries.length === 0 && deals.looking)) {
      return (
        <p className="border-b py-8 text-sm text-muted-foreground">
          {tasks === undefined ? "Loading your tasks…" : "Loading what is due this week…"}
        </p>
      );
    }
    // Said where a lookup stopped with more to read: what is shown may not be all.
    const moreLine = deals.more ? (
      <p className="border-b py-4 text-sm text-muted-foreground">
        There may be more deal dates on the{" "}
        <Link href="/dashboard/transactions?view=dates" className="font-medium text-primary underline-offset-4 hover:underline">
          Dates list
        </Link>
        .
      </p>
    ) : null;
    if (entries.length === 0) {
      return (
        <>
          <p className="border-b py-8 text-sm leading-6 text-muted-foreground">
            Nothing is due in the next seven days.{" "}
            <Link
              href="/dashboard/tasks?new=true"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Add a follow-up
            </Link>{" "}
            so it shows up here when it matters.
          </p>
          {moreLine}
        </>
      );
    }
    return (
      <>
        <ul className={ROWS}>
          {entries.map((entry, index) => {
            if (!("task" in entry)) return <DealDateRow key={entry.row.key} row={entry.row} now={now} first={index === 0} />;
            const { task } = entry;
            const due = describeDue(task.dueDate as number, now);
            return (
              <li
                key={task._id}
                className={`flex items-center gap-4 border-b ${index === 0 ? "py-6" : "py-5"}`}
              >
                <Checkbox
                  aria-label={`Mark done: ${task.title}`}
                  checked={false}
                  disabled={!canEdit || finishing === task._id}
                  onCheckedChange={() => void complete(task)}
                  className="mx-1"
                />
                <div className="min-w-0 flex-1">
                  <p className={`truncate ${index === 0 ? FIRST_TITLE : TITLE}`}>{task.title}</p>
                  <p
                    className={`mt-1 text-xs ${due.overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}
                  >
                    {due.label}
                    {task.priority === "high" ? " · High priority" : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        {moreLine}
      </>
    );
  };

  return (
    // Left-aligned at the layout's edge (the logo's), like every page in the page shell; not centred.
    <div className="w-full max-w-6xl">
      {/* The letterhead: the title large, a gold rule that draws once, the page settling a few pixels on first paint. */}
      <header className="settle pb-10 sm:pb-12">
        <p className="eyebrow">At a glance</p>
        <TodayGreeting />
        {/* Eyebrow, greeting, date and title read as one letterhead: the title sits close under the date. */}
        <h1 className="mt-1 text-display-xl">Today</h1>
        <span aria-hidden="true" className="gold-rule rule-draw mt-6 w-16" />
        <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground">
          What needs you first, then the rest of your workspace.
        </p>
        {campaigns?.length === 0 && (
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
            Send follow-up emails automatically:{" "}
            <Link href="/dashboard/campaigns/new" className="font-medium text-primary underline-offset-4 hover:underline">
              set up a campaign
            </Link>
            .
          </p>
        )}
        <TodayPlannedPosts />
      </header>

      {/* One column that reads top to bottom (what needs the agent, on paper sheets), and on wide screens a quiet
          column beside it with the ways into the workspace. The reading order is the same at every width. */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-14 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-w-0 flex-col gap-8 sm:gap-10">
      {/* A13: showings and open houses to get back to; shown only when there are some. Just above what is due. */}
      <TodayFollowUps />

      {/* What is due comes before the first-run steps. */}
      <section aria-labelledby="due-heading" className={SHEET}>
        <div className={SHEET_HEAD}>
          <h2 id="due-heading" className="text-xl">
            Due this week
          </h2>
          <Link
            href="/dashboard/tasks"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            All tasks
          </Link>
        </div>
        {featureOn("transactions") ? <WithDealDates>{dueList}</WithDealDates> : dueList(NO_DEAL_DATES)}
      </section>

      {setupLoaded && nextStep && (
        <section className={SHEET} aria-labelledby="setup-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="setup-heading" className="text-xl">
              Getting set up
            </h2>
            {/* The count (one figure: 0 to 4) in display type, kept in one run of text so it reads as one phrase. */}
            <p className="text-sm tabular-nums text-muted-foreground first-letter:font-display first-letter:text-2xl first-letter:text-foreground">
              {doneCount} of {steps.length} done
            </p>
          </div>
          <div
            aria-hidden="true"
            className="mt-4 h-0.5 w-full overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full bg-gold transition-all duration-500"
              style={{ width: `${(doneCount / steps.length) * 100}%` }}
            />
          </div>
          <ol className={ROWS}>
            {steps.map((step) => (
              <li
                key={step.title}
                className="flex flex-wrap items-start gap-x-4 gap-y-3 border-b py-6 sm:flex-nowrap sm:items-center"
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border sm:mt-0 ${
                    step.done
                      ? "border-primary bg-primary text-primary-foreground"
                      : step === nextStep
                        ? "border-gold bg-gold-wash"
                        : "border-input"
                  }`}
                >
                  {step.done && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                </span>
                <div className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] sm:basis-auto">
                  <h3
                    className={`text-sm font-medium ${step.done ? "text-muted-foreground line-through decoration-muted-foreground/50" : ""}`}
                  >
                    {step.title}
                    <span className="sr-only">
                      {step.done ? " (done)" : " (not done yet)"}
                    </span>
                  </h3>
                  {!step.done && (
                    <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">
                      {step.detail}
                    </p>
                  )}
                </div>
                {!step.done && (
                  <Link
                    href={step.href}
                    className={`ml-10 inline-flex h-10 shrink-0 items-center rounded-lg px-4 text-sm font-medium transition-colors sm:ml-0 ${
                      step === nextStep
                        ? "bg-primary text-primary-foreground shadow-sm hover:bg-forest-soft"
                        : "border border-input bg-card text-foreground hover:border-gold/60 hover:bg-secondary-fixed"
                    }`}
                  >
                    {step.action}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="properties-heading" className={SHEET}>
        <div className={SHEET_HEAD}>
          <h2 id="properties-heading" className="text-xl">
            Next on your properties
          </h2>
          <Link
            href="/dashboard/properties"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            All properties
          </Link>
        </div>
        {properties === undefined ? (
          <p className="border-b py-8 text-sm text-muted-foreground">
            Loading your properties…
          </p>
        ) : properties.length === 0 ? (
          <p className="border-b py-8 text-sm leading-6 text-muted-foreground">
            No properties yet.{" "}
            <Link
              href="/dashboard/properties"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Add the first one
            </Link>{" "}
            and its next step will show up here.
          </p>
        ) : (
          <ul className={ROWS}>
            {properties.slice(0, MAX_PROPERTIES_ON_TODAY).map((property) => (
              <li key={property._id} className="border-b">
                <Link
                  href={`/dashboard/properties/${property._id}`}
                  className="group -mx-3 flex items-center justify-between gap-4 rounded-lg px-3 py-5 transition-colors hover:bg-accent/60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {property.nextStep
                        ? property.nextStep.label
                        : `Ready to move on from ${STAGE_LABELS[property.stage]}`}
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {property.address} · {STAGE_LABELS[property.stage]}
                    </span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className="h-4 w-4 shrink-0 text-gold-deep transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>

      {/* The quiet side column: no sheet, the ways into the workspace in one column on wide screens. */}
      <div className="min-w-0">
      <section aria-labelledby="workspace-heading" className="lg:pt-6">
        <h2 id="workspace-heading" className="border-b pb-4 text-xl">
          Your workspace
        </h2>
        <div className="grid sm:grid-cols-2 sm:gap-x-12 lg:grid-cols-1">
          {shortcuts.map((item, index) => (
            // An odd last card takes the whole row, so two columns never end with a gap beside it; in the side column there is one.
            <div key={item.href} className={index === shortcuts.length - 1 && shortcuts.length % 2 === 1 ? "border-b sm:col-span-2 lg:col-span-1" : "border-b"}>
            <Link
              href={item.href}
              className="group -mx-3 flex h-full items-start justify-between gap-5 rounded-lg px-3 py-5 transition-colors hover:bg-accent/60"
            >
              <div>
                <h3 className="text-lg">{item.title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {item.description}
                </p>
              </div>
              <ArrowRight
                aria-hidden="true"
                strokeWidth={1.5}
                className="mt-1.5 h-4 w-4 shrink-0 text-gold-deep transition-transform group-hover:translate-x-0.5"
              />
            </Link>
            </div>
          ))}
        </div>
      </section>
      </div>
      </div>
    </div>
  );
}
