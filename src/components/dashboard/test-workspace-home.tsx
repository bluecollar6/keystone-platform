"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { ArrowRight } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useCanEdit } from "@/hooks/use-can-edit";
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
  const updateTask = useMutation(api.tasksCrud.update);
  const canEdit = useCanEdit();
  const [now] = useState(() => Date.now());
  const [finishing, setFinishing] = useState<Id<"tasks"> | null>(null);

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

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        What needs you first, then the rest of your workspace.
      </p>

      <section aria-labelledby="due-heading" className="mt-8">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="due-heading" className="text-base font-semibold">
            Due this week
          </h2>
          <Link
            href="/dashboard/tasks"
            className="text-sm font-medium text-primary hover:underline"
          >
            All tasks
          </Link>
        </div>
        {tasks === undefined ? (
          <p className="mt-3 border-y px-2 py-6 text-sm text-muted-foreground">
            Loading your tasks…
          </p>
        ) : tasks.length === 0 ? (
          <p className="mt-3 border-y px-2 py-6 text-sm text-muted-foreground">
            Nothing is due in the next seven days.{" "}
            <Link
              href="/dashboard/tasks"
              className="font-medium text-primary hover:underline"
            >
              Add a follow-up
            </Link>{" "}
            so it shows up here when it matters.
          </p>
        ) : (
          <ul className="mt-3 border-y">
            {tasks.map((task) => {
              const due = describeDue(task.dueDate as number, now);
              return (
                <li
                  key={task._id}
                  className="flex items-center gap-4 border-b px-2 py-4 last:border-0"
                >
                  <Checkbox
                    aria-label={`Mark done: ${task.title}`}
                    checked={false}
                    disabled={!canEdit || finishing === task._id}
                    onCheckedChange={() => void complete(task)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{task.title}</p>
                    <p
                      className={`mt-0.5 text-xs ${due.overdue ? "font-semibold text-error" : "text-muted-foreground"}`}
                    >
                      {due.label}
                      {task.priority === "high" ? " · High priority" : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="properties-heading" className="mt-10">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="properties-heading" className="text-base font-semibold">
            Next on your properties
          </h2>
          <Link
            href="/dashboard/properties"
            className="text-sm font-medium text-primary hover:underline"
          >
            All properties
          </Link>
        </div>
        {properties === undefined ? (
          <p className="mt-3 border-y px-2 py-6 text-sm text-muted-foreground">
            Loading your properties…
          </p>
        ) : properties.length === 0 ? (
          <p className="mt-3 border-y px-2 py-6 text-sm text-muted-foreground">
            No properties yet.{" "}
            <Link
              href="/dashboard/properties"
              className="font-medium text-primary hover:underline"
            >
              Add the first one
            </Link>{" "}
            and its next step will show up here.
          </p>
        ) : (
          <ul className="mt-3 border-y">
            {properties.slice(0, MAX_PROPERTIES_ON_TODAY).map((property) => (
              <li key={property._id} className="border-b last:border-0">
                <Link
                  href={`/dashboard/properties/${property._id}`}
                  className="flex items-center justify-between gap-4 px-2 py-4 hover:bg-accent/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {property.nextStep
                        ? property.nextStep.label
                        : `Ready to move on from ${STAGE_LABELS[property.stage]}`}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {property.address} · {STAGE_LABELS[property.stage]}
                    </span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-primary"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="workspace-heading" className="mt-10">
        <h2 id="workspace-heading" className="text-base font-semibold">
          Your workspace
        </h2>
        <div className="mt-3 border-y">
          {SHORTCUTS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-center justify-between gap-5 border-b px-2 py-6 last:border-0 hover:bg-accent/50"
            >
              <div>
                <h3 className="text-base font-semibold">{item.title}</h3>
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
        </div>
      </section>
    </div>
  );
}
