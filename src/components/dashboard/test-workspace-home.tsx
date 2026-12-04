"use client";

import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { ArrowRight, Check, Upload } from "lucide-react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../convex/_generated/api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Contact = { _id: string; tags?: string[] };
type Task = { _id: string; title: string; status: string; dueDate?: number };

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function dueLabel(dueDate?: number) {
  if (!dueDate) return "No due date";
  const days = Math.floor(
    (new Date(dueDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) /
      86_400_000,
  );
  if (days < 0) return "Overdue";
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due ${new Date(dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export function TestWorkspaceHome() {
  const { user } = useUser();
  const me = useAuthedQuery(api.users.getCurrent) as
    | { name?: string }
    | null
    | undefined;
  const contacts = useAuthedQuery(api.contacts.list, {}) as
    | Contact[]
    | undefined;
  const tasks = useAuthedQuery(api.tasksCrud.list, {}) as Task[] | undefined;

  const firstName = (me?.name || user?.firstName || "").trim().split(/\s+/)[0];
  const loading = contacts === undefined || tasks === undefined;
  const contactCount = contacts?.length ?? 0;
  const openTasks = (tasks ?? [])
    .filter((task) => task.status !== "completed")
    .sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));

  const steps = [
    {
      done: contactCount > 0,
      title: "Bring in your contacts",
      detail:
        "Drop in an Excel or CSV file. We match the columns and you review everything before it is saved.",
      href: "/dashboard/contacts/import",
      action: "Import a file",
    },
    {
      done: (contacts ?? []).some((contact) => contact.tags?.length),
      title: "Tag someone",
      detail:
        "Tags are labels like Buyer or Past Client. Open a contact and add one so you can find groups of people fast.",
      href: "/dashboard/contacts",
      action: "Open contacts",
    },
    {
      done: (tasks ?? []).length > 0,
      title: "Set your first follow-up",
      detail:
        "A follow-up is a reminder to call, write, or visit. Give it a date and it shows up here when it is due.",
      href: "/dashboard/tasks?new=true",
      action: "Add a follow-up",
    },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const nextStep = steps.find((step) => !step.done);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold tracking-tight">
        {greeting()}
        {firstName ? `, ${firstName}` : ""}.
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {loading
          ? "Getting your workspace ready…"
          : contactCount === 0
            ? "Your workspace is ready. The fastest way to start is to bring in the people you already know."
            : `You have ${plural(contactCount, "contact")} and ${plural(openTasks.length, "open follow-up")}.`}
      </p>

      {!loading && contactCount === 0 && (
        <section className="mt-8 rounded-xl border bg-accent/40 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">Start with your contact list</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
            Export your contacts from your phone, your email, or the system you
            use now, and drop the file in. Nothing is sent to anyone.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Link
              href="/dashboard/contacts/import"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Upload aria-hidden="true" className="h-4 w-4" />
              Import my contacts
            </Link>
            <Link
              href="/dashboard/contacts?new=true"
              className="text-sm font-medium text-primary hover:underline"
            >
              or add one person by hand
            </Link>
          </div>
        </section>
      )}

      {!loading && nextStep && (
        <section className="mt-8" aria-labelledby="setup-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="setup-heading" className="text-base font-semibold">
              Getting set up
            </h2>
            <p className="text-sm tabular-nums text-muted-foreground">
              {doneCount} of {steps.length} done
            </p>
          </div>
          <ol className="mt-3 border-y">
            {steps.map((step) => (
              <li
                key={step.title}
                className="flex items-start gap-4 border-b px-2 py-5 last:border-0"
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    step.done
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/40"
                  }`}
                >
                  {step.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
                <div className="min-w-0 flex-1">
                  <h3
                    className={`text-sm font-semibold ${step.done ? "text-muted-foreground line-through" : ""}`}
                  >
                    {step.title}
                    <span className="sr-only">
                      {step.done ? " (done)" : " (not done yet)"}
                    </span>
                  </h3>
                  {!step.done && (
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {step.detail}
                    </p>
                  )}
                </div>
                {!step.done && (
                  <Link
                    href={step.href}
                    className={`inline-flex h-9 shrink-0 items-center rounded-md px-3 text-sm font-medium ${
                      step === nextStep
                        ? "bg-primary text-primary-foreground hover:bg-primary/90"
                        : "border text-primary hover:bg-accent"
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

      {!loading && openTasks.length > 0 && (
        <section className="mt-8" aria-labelledby="followups-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="followups-heading" className="text-base font-semibold">
              Next follow-ups
            </h2>
            <Link
              href="/dashboard/tasks"
              className="text-sm font-medium text-primary hover:underline"
            >
              See all
            </Link>
          </div>
          <ul className="mt-3 border-y">
            {openTasks.slice(0, 4).map((task) => (
              <li
                key={task._id}
                className="flex items-center justify-between gap-4 border-b px-2 py-4 last:border-0"
              >
                <span className="min-w-0 truncate text-sm font-medium">
                  {task.title}
                </span>
                <span
                  className={`shrink-0 text-sm ${dueLabel(task.dueDate) === "Overdue" ? "font-medium text-error" : "text-muted-foreground"}`}
                >
                  {dueLabel(task.dueDate)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 border-y" aria-label="Go to">
        {[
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
              "Bring in an Excel or CSV file and review it before anything is saved.",
          },
          {
            href: "/dashboard/tasks",
            title: "Follow-up tasks",
            description:
              "Create a reminder, set a due date, and mark work complete.",
          },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group flex items-center justify-between gap-5 border-b px-2 py-6 last:border-0 hover:bg-accent/50"
          >
            <div>
              <h2 className="text-base font-semibold">{item.title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {item.description}
              </p>
            </div>
            <ArrowRight
              aria-hidden="true"
              className="h-5 w-5 shrink-0 text-primary"
            />
          </Link>
        ))}
      </section>
    </div>
  );
}
