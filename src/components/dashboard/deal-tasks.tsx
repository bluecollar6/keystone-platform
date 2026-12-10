"use client";

import Link from "next/link";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { localToday } from "@/hooks/use-local-today";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";

const SHOWN = 5;
const LINK = "inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline";

/**
 * The unfinished tasks linked to a deal, soonest first. They are changed on the Tasks screen. `canAdd` is false for
 * someone who can only look and on a finished deal, which the task form does not offer.
 */
export function DealTasks({ dealId, today, canAdd }: { dealId: Id<"transactions">; today: string; canAdd: boolean }) {
  const tasks = useAuthedQuery(api.tasksCrud.list, { linkedTransactionId: dealId }) as Doc<"tasks">[] | undefined;
  const left = tasks?.filter((task) => task.status !== "completed");
  const more = left ? left.length - SHOWN : 0;

  return (
    <section aria-labelledby="deal-tasks" className="space-y-2 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
      <h2 id="deal-tasks" className="font-display text-xl font-normal">
        Tasks
      </h2>
      <p className="text-xs text-muted-foreground">Reminders linked to this deal. The checklist is separate.</p>
      {left === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the tasks…
        </p>
      ) : left.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing left to do.</p>
      ) : (
        <ul aria-labelledby="deal-tasks" className="divide-y divide-border">
          {left.slice(0, SHOWN).map((task) => {
            // A task's date is a moment on the agent's own clock, the end of its day.
            const late = task.dueDate !== undefined && localToday(new Date(task.dueDate)) < today;
            return (
              <li key={task._id} className="py-2 text-sm">
                <p className="break-words">{task.title}</p>
                {task.dueDate === undefined ? null : (
                  <p className={`text-xs ${late ? "font-medium text-error" : "text-muted-foreground"}`}>
                    {late ? "Overdue: " : "Due "}
                    {new Date(task.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {more > 0 ? <p className="text-sm text-muted-foreground">And {more} more, on the Tasks screen.</p> : null}
      <div className="flex flex-wrap gap-x-5">
        {canAdd ? (
          <Link href={`/dashboard/tasks?new=true&deal=${dealId}`} className={LINK}>
            Add a task
          </Link>
        ) : null}
        <Link href="/dashboard/tasks" className={LINK}>
          Go to Tasks
        </Link>
      </div>
    </section>
  );
}
