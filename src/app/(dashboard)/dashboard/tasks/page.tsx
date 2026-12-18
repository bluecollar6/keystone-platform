"use client";

import { useCanEdit } from "@/hooks/use-can-edit";
import { toast } from "sonner";
import { featureOn } from "@/lib/feature-readiness";
import { serverMessage } from "@/lib/server-message";
import { DEAL_PICK_MAX, DEAL_STATUS_WORDS } from "../../../../../convex/lib/deals";
import { moreTasksLine } from "../../../../../convex/lib/tasks";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DUE_FILTERS, matchesDueFilter, type DueFilter } from "@/lib/task-due-filter";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { ContactSearchPicker, type PickList, type PickedContact } from "@/components/dashboard/contact-search-picker";
import type { Doc, Id } from "../../../../../convex/_generated/dataModel";
import { api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DashboardPage, LIST_SHEET } from "@/components/dashboard/page-shell";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  ArrowLeft,
  CheckSquare,
  User,
  Building2,
  Trash2,
} from "lucide-react";

type Task = Doc<"tasks"> & {
  contactName?: string;
  transactionAddress?: string;
};

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "pending", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Done" },
];

const PRIORITY_FILTERS = [
  { value: "all", label: "All" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const STATUS_LABELS: Record<string, string> = {
  pending: "To do",
  in_progress: "In progress",
  completed: "Done",
};
const PRIORITY_LABELS: Record<string, string> = {
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
};

const PRIORITY_STYLES: Record<string, string> = {
  high: "bg-error-container text-error",
  medium: "bg-warning-container text-warning",
  low: "bg-surface-container-highest text-on-surface-variant",
};

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-info-container text-info",
  in_progress: "bg-warning-container text-warning",
  completed: "bg-success-container text-success",
};

// Filters read as quiet text tabs: the chosen one is ink with a gold line under it.
const FILTER_GROUP =
  "relative flex flex-wrap items-center gap-x-5 gap-y-1 pl-[4.75rem] lg:pl-0";
const FILTER_LABEL =
  "absolute left-0 top-3.5 text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground lg:static";
const filterClass = (active: boolean) =>
  `relative inline-flex min-h-11 items-center text-sm transition-colors after:absolute after:inset-x-0 after:bottom-2 after:h-px after:transition-colors ${
    active
      ? "font-medium text-foreground after:bg-gold"
      : "text-muted-foreground after:bg-transparent hover:text-foreground"
  }`;
const CHIP =
  "inline-flex h-5 items-center rounded-3xl px-2.5 text-[0.6875rem] font-medium";

function formatDate(ts?: number) {
  return ts
    ? new Date(ts).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "—";
}

// The page reads its address (?new) as Next gives it, which needs a Suspense boundary.
export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-sm text-muted-foreground">
          Loading your tasks…
        </p>
      }
    >
      <TasksScreen />
    </Suspense>
  );
}

function TasksScreen() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [dueFilter, setDueFilter] = useState<DueFilter>("all");
  const [search, setSearch] = useState("");
  // "?new=true" opens the form directly, so links elsewhere can start a task in one click. Read from Next, not the
  // browser's address: following a link in the app, the address bar changes only after this page first draws.
  const params = useSearchParams();
  const [showCreate, setShowCreate] = useState(() => params.get("new") === "true");

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [now] = useState(() => Date.now());

  const board = useAuthedQuery(api.tasksCrud.board, {
    status: statusFilter !== "all" ? statusFilter : undefined,
    priority: priorityFilter !== "all" ? priorityFilter : undefined,
    search: search || undefined,
  }) as { tasks: Task[]; more: { open: boolean; done: boolean } } | undefined;
  const tasks = board?.tasks.filter((task) =>
    matchesDueFilter(task, dueFilter, now),
  );
  const leftOut = board ? moreTasksLine(board.more) : null;
  const filtered =
    Boolean(search) || statusFilter !== "all" || priorityFilter !== "all" || dueFilter !== "all";

  const canEdit = useCanEdit();
  const [pending, setPending] = useState(false);
  const saveChange = async (work: () => Promise<unknown>, done?: string) => {
    setPending(true);
    try {
      await work();
      if (done) toast.success(done);
    } catch {
      toast.error("The task could not be updated. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const updateTask = useMutation(api.tasksCrud.update);
  const removeTask = useMutation(api.tasksCrud.remove);

  const isOverdue = (task: Task) =>
    task.status !== "completed" && task.dueDate && task.dueDate < now;

  const isDueSoon = (task: Task) =>
    task.status !== "completed" &&
    task.dueDate &&
    task.dueDate >= now &&
    task.dueDate < now + 3 * 86400000;

  if (showCreate || editingTask) {
    return (
      <div className="w-full max-w-2xl">
        <button
          type="button"
          onClick={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
          className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Tasks
        </button>
        <TaskForm
          task={editingTask ?? undefined}
          // "Add a task" on a deal's page brings the deal along.
          startDeal={editingTask ? undefined : (params.get("deal") ?? undefined)}
          onSave={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
          onCancel={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
        />
      </div>
    );
  }

  return (
    <DashboardPage
      area="people"
      eyebrow="Follow-ups"
      title="Tasks"
      description="Stay on top of deadlines and follow-ups."
      action={
        <Button
          disabled={!canEdit || pending}
          onClick={() => setShowCreate(true)}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} /> New Task
        </Button>
      }
    >
      {/* Filters */}
      <div>
        {/* Search */}
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks..."
          className="w-full sm:max-w-sm"
        />

        {/* The filters on one linen strip, as the other lists' switchers sit. */}
        <div className="mt-6 flex flex-col gap-y-1 rounded-xl bg-linen px-4 py-2 sm:px-6 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-10">
          {/* Status pills */}
          <div className={FILTER_GROUP}>
            <span className={FILTER_LABEL}>
              Status
            </span>
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={statusFilter === f.value}
                onClick={() => setStatusFilter(f.value)}
                className={filterClass(statusFilter === f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Priority pills */}
          <div className={FILTER_GROUP}>
            <span className={FILTER_LABEL}>
              Priority
            </span>
            {PRIORITY_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={priorityFilter === f.value}
                onClick={() => setPriorityFilter(f.value)}
                className={filterClass(priorityFilter === f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Due pills */}
          <div className={FILTER_GROUP}>
            <span className={FILTER_LABEL}>
              Due
            </span>
            {DUE_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={dueFilter === f.value}
                onClick={() => setDueFilter(f.value)}
                className={filterClass(dueFilter === f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {leftOut && (
        <p className="mt-6 text-sm leading-6 text-muted-foreground">{leftOut}</p>
      )}

      {/* Task list */}
      <div className={`mt-6 sm:mt-8 ${LIST_SHEET}`}>
        {tasks?.map((task: Task) => (
          <div
            key={task._id}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (
                target.closest(
                  'button, [role="checkbox"], [data-slot="select"], [data-slot="select-trigger"], [data-slot="select-content"], [data-slot="select-item"]',
                )
              )
                return;
              if (canEdit) setEditingTask(task);
            }}
            className={`group flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-5 transition-colors last:border-b-0 sm:flex-nowrap sm:px-6 ${
              isOverdue(task)
                ? "bg-error-container/40 hover:bg-error-container/60"
                : "hover:bg-linen/60"
            }`}
          >
            {/* Checkbox */}
            <Checkbox
              id={`task-${task._id}`}
              aria-label={`Complete ${task.title}`}
              checked={task.status === "completed"}
              disabled={!canEdit || pending}
              onCheckedChange={(checked) =>
                void saveChange(
                  () =>
                    updateTask({
                      id: task._id,
                      status: checked === true ? "completed" : "pending",
                    }),
                  checked === true ? "Marked as done" : "Moved back to To do",
                )
              }
              className="mx-1 shrink-0"
            />

            {/* Content */}
            <div className="min-w-0 basis-[calc(100%-3.5rem)] sm:flex-1 sm:basis-auto">
              <p
                className={`text-sm font-medium ${task.status === "completed" ? "text-muted-foreground line-through decoration-muted-foreground/50" : "text-foreground"}`}
              >
                <button
                  type="button"
                  className="min-h-0 text-left underline-offset-4 hover:underline"
                  disabled={!canEdit}
                  onClick={() => setEditingTask(task)}
                >
                  {task.title}
                </button>
              </p>
              {task.description && (
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {task.description}
                </p>
              )}
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground empty:hidden">
                {task.contactName && (
                  <span className="flex items-center gap-1.5">
                    <User className="h-3 w-3" strokeWidth={1.5} />{" "}
                    {task.contactName}
                  </span>
                )}
                {task.transactionAddress && (
                  <span className="flex items-center gap-1.5">
                    <Building2 className="h-3 w-3" strokeWidth={1.5} />{" "}
                    {task.transactionAddress}
                  </span>
                )}
              </div>
            </div>

            {/* Badges */}
            <div className="ml-10 flex flex-1 items-center gap-2 empty:hidden sm:ml-0 sm:flex-none sm:shrink-0">
              {task.priority && (
                <span
                  className={`${CHIP} ${PRIORITY_STYLES[task.priority] ?? ""}`}
                >
                  {PRIORITY_LABELS[task.priority] ?? task.priority}
                </span>
              )}
              {task.status === "completed" && (
                <span
                  className={`${CHIP} ${STATUS_STYLES[task.status] ?? ""}`}
                >
                  {STATUS_LABELS[task.status]}
                </span>
              )}
            </div>

            {/* Due date */}
            {task.dueDate && (
              <div
                className={`shrink-0 text-right tabular-nums ${isOverdue(task) ? "text-destructive" : isDueSoon(task) ? "text-warning" : "text-muted-foreground"}`}
              >
                <p className="text-xs font-medium">
                  {formatDate(task.dueDate)}
                </p>
                {isOverdue(task) && (
                  <p className="text-[0.6875rem] font-medium">Overdue</p>
                )}
              </div>
            )}

            {/* Quick status & delete */}
            {task.status !== "completed" && (
              <Select
                disabled={!canEdit || pending}
                value={task.status}
                onValueChange={(v) =>
                  v !== null &&
                  void saveChange(() =>
                    updateTask({ id: task._id, status: v as Task["status"] }),
                  )
                }
              >
                <SelectTrigger
                  aria-label={`Status for ${task.title}`}
                  className="ml-auto w-32 shrink-0 text-xs sm:ml-0"
                >
                  <SelectValue>{STATUS_LABELS[task.status] ?? task.status}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">To do</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="completed">Done</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Button
              aria-label={`Delete ${task.title}`}
              variant="ghost"
              size="sm"
              disabled={!canEdit || pending}
              onClick={() => {
                if (window.confirm("Delete this task?"))
                  void saveChange(
                    () => removeTask({ id: task._id }),
                    "Task deleted",
                  );
              }}
              className="shrink-0 px-2 text-muted-foreground hover:bg-error-container hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </div>
        ))}

        {tasks?.length === 0 && (
          <div className="flex flex-col items-center px-4 py-16 text-center sm:py-20">
            <span
              aria-hidden="true"
              className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep"
            >
              <CheckSquare className="h-6 w-6" strokeWidth={1.25} />
            </span>
            <h3 className="text-2xl">
              {filtered
                ? "Nothing matches"
                : "No follow-ups yet"}
            </h3>
            <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
              {filtered
                ? "No task matches your search or filters."
                : "A task is a reminder to call, write, or visit someone. Give it a date and you will see it when it is due."}
            </p>
            {filtered ? (
              <Button
                variant="outline"
                className="mt-7"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setPriorityFilter("all");
                  setDueFilter("all");
                }}
              >
                Clear search and filters
              </Button>
            ) : (
              // Outlined: New Task in the header is the page's one primary button.
              <Button
                variant="outline"
                className="mt-7"
                disabled={!canEdit}
                onClick={() => setShowCreate(true)}
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} /> Add your first task
              </Button>
            )}
          </div>
        )}
        {tasks === undefined && (
          <p className="px-4 py-8 text-sm text-muted-foreground sm:px-6">
            Loading...
          </p>
        )}
      </div>
    </DashboardPage>
  );
}

// ─── Inline Task Form ─────────────────────────

function TaskForm({
  task,
  startDeal,
  onSave,
  onCancel,
}: {
  task?: Task;
  /** The deal a new task starts linked to, if it is one of the open deals offered. */
  startDeal?: string;
  onSave: () => void;
  onCancel: () => void;
}) {
  const pickList = useAuthedQuery(api.contacts.pickList, {}) as PickList | undefined;
  // A contact found through "Search all your contacts", kept as an option once chosen.
  const [found, setFound] = useState<PickedContact | null>(null);
  const contacts = pickList && found && !pickList.contacts.some((c) => c._id === found._id)
    ? [found, ...pickList.contacts]
    : pickList?.contacts;
  const dealList = useAuthedQuery(
    api.transactions.pickList,
    featureOn("taskLinkTransaction") ? {} : "skip",
  ) as { deals: { _id: string; propertyAddress: string }[]; more: boolean } | undefined;
  // The list holds open deals only. The one this task already has may be closed or canceled, and is kept as a choice.
  const linkedDeal = task?.linkedTransactionId;
  const deals = [
    ...(linkedDeal && !dealList?.deals.some((deal) => deal._id === linkedDeal)
      ? [{ _id: linkedDeal as string, propertyAddress: task.transactionAddress ?? "A deal that was deleted" }]
      : []),
    ...(dealList?.deals ?? []),
  ];
  const createTask = useMutation(api.tasksCrud.create);
  const updateTask = useMutation(api.tasksCrud.update);

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [dueDate, setDueDate] = useState(
    task?.dueDate
      ? [
          new Date(task.dueDate).getFullYear(),
          String(new Date(task.dueDate).getMonth() + 1).padStart(2, "0"),
          String(new Date(task.dueDate).getDate()).padStart(2, "0"),
        ].join("-")
      : "",
  );
  const [priority, setPriority] = useState<"low" | "medium" | "high">(
    task?.priority ?? "medium",
  );
  const [linkedContactId, setLinkedContactId] = useState(
    task?.linkedContactId ?? "none",
  );
  // Null until the agent chooses: then it is the task's own deal, or the one the form was opened for once it is listed.
  const [chosenDeal, setLinkedTransactionId] = useState<string | null>(null);
  const linkedTransactionId =
    chosenDeal ?? linkedDeal ?? (startDeal && deals.some((deal) => deal._id === startDeal) ? startDeal : "none");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!task;
  // Saving before the list is in would leave the deal off without a word.
  const waitingForDeal = Boolean(startDeal) && featureOn("taskLinkTransaction") && dealList === undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (isEdit) {
        await updateTask({
          id: task._id,
          clearFields: [
            ...(!dueDate && task.dueDate !== undefined
              ? ["dueDate" as const]
              : []),
            ...(!description && task.description !== undefined
              ? ["description" as const]
              : []),
            ...(linkedContactId === "none" && task.linkedContactId
              ? ["linkedContactId" as const]
              : []),
            ...(linkedTransactionId === "none" && task.linkedTransactionId
              ? ["linkedTransactionId" as const]
              : []),
          ],
          title: title.trim(),
          description: description || undefined,
          dueDate: dueDate
            ? new Date(`${dueDate}T23:59:59`).getTime()
            : undefined,
          priority,

          // Only a link that was changed here is sent. What an old one points at may have been deleted since.
          linkedContactId:
            linkedContactId !== "none" && linkedContactId !== task.linkedContactId
              ? (linkedContactId as Id<"contacts">)
              : undefined,

          linkedTransactionId:
            linkedTransactionId !== "none" && linkedTransactionId !== task.linkedTransactionId
              ? (linkedTransactionId as Id<"transactions">)
              : undefined,
        });
      } else {
        await createTask({
          title: title.trim(),
          description: description || undefined,
          dueDate: dueDate
            ? new Date(`${dueDate}T23:59:59`).getTime()
            : undefined,
          priority,

          linkedContactId:
            linkedContactId !== "none"
              ? (linkedContactId as Id<"contacts">)
              : undefined,

          linkedTransactionId:
            linkedTransactionId !== "none"
              ? (linkedTransactionId as Id<"transactions">)
              : undefined,
        });
      }
      toast.success(isEdit ? "Task updated" : "Task added");
      onSave();
    } catch (err) {
      // The live service hides the server's own words, so the fallback names the one thing this form cannot check.
      const linked = featureOn("taskLinkTransaction") ? "contact or deal" : "contact";
      setError(
        serverMessage(err, `The task could not be saved. If you linked a ${linked}, check that it is still there, then try again.`),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <header className="border-b pb-8">
        <p className="eyebrow" aria-hidden="true">
          Follow-ups
        </p>
        <h1 className="mt-3 text-display-lg">
          {isEdit ? "Edit Task" : "New Task"}
        </h1>
      </header>
      {error && (
        <div className="rounded-lg border border-error/30 bg-error-container px-4 py-3 text-sm text-on-error-container">
          {error}
        </div>
      )}
      <div>
        <Label
          htmlFor="task-title"
          className="mb-2 block"
        >
          Title *
        </Label>
        <Input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          id="task-title"
          aria-describedby="task-title-hint"
          required
        />
        <p id="task-title-hint" className="mt-1.5 text-xs text-muted-foreground">For example: Call Pat about the new listing</p>
      </div>
      <div>
        <Label
          htmlFor="task-description"
          className="mb-2 block"
        >
          Description
        </Label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          id="task-description"
          aria-describedby="task-description-hint"
        />
        <p id="task-description-hint" className="mt-1.5 text-xs text-muted-foreground">Anything you want to remember. Optional.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-6">
        <div>
          <Label
            htmlFor="task-due"
            className="mb-2 block"
          >
            Due Date
          </Label>
          <Input
            id="task-due"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>
        <div>
          <Label className="mb-2 block">
            Priority
          </Label>
          <Select
            items={[
              { value: "low", label: "Low" },
              { value: "medium", label: "Medium" },
              { value: "high", label: "High" },
            ]}
            value={priority}
            onValueChange={(v) =>
              v !== null && setPriority(v as "low" | "medium" | "high")
            }
          >
            <SelectTrigger
              aria-label="Priority"
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="high">High</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-6">
        {(
          <div>
            <Label className="mb-2 block">
              Link Contact
            </Label>
            <Select
              items={[
                { value: "none", label: "None" },
                ...(contacts ?? []).map((c) => ({
                  value: c._id,
                  label: c.primaryName,
                })),
              ]}
              value={linkedContactId}
              onValueChange={(v) => v !== null && setLinkedContactId(v)}
            >
              <SelectTrigger
                id="task-link-contact"
                aria-label="Link contact"
                className="w-full"
              >
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>

                {contacts?.map((c) => (
                  <SelectItem key={c._id} value={c._id}>
                    {c.primaryName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Only past the first 500 by name, which is all the list above can offer. */}
            {pickList?.more ? (
              <ContactSearchPicker
                label="Search for a contact"
                returnFocusTo="task-link-contact"
                onPick={(contact) => {
                  setFound(contact);
                  setLinkedContactId(contact._id);
                }}
              />
            ) : null}
          </div>
        )}
        {featureOn("taskLinkTransaction") && (
          <div>
            <Label className="mb-2 block">
              Link deal
            </Label>
            <Select
              items={[
                { value: "none", label: "None" },
                ...deals.map((deal) => ({
                  value: deal._id,
                  label: deal.propertyAddress,
                })),
              ]}
              value={linkedTransactionId}
              onValueChange={(v) => v !== null && setLinkedTransactionId(v)}
            >
              <SelectTrigger
                aria-label="Link deal"
                aria-describedby="task-link-deal-hint"
                className="w-full"
              >
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>

                {deals.map((deal) => (
                  <SelectItem key={deal._id} value={deal._id}>
                    {deal.propertyAddress}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id="task-link-deal-hint" className="mt-1.5 text-xs text-muted-foreground">
              {dealList === undefined
                ? "Getting your open deals…"
                : dealList.more
                ? `Only your newest open deals are listed here, up to ${DEAL_PICK_MAX} ${DEAL_STATUS_WORDS.active.toLowerCase()} and ${DEAL_PICK_MAX} ${DEAL_STATUS_WORDS.pending.toLowerCase()}.`
                : dealList.deals.length === 0
                  ? "You have no open deals to link."
                  : "Your open deals are listed here."}
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row">
        <Button type="submit" disabled={saving || waitingForDeal}>
          {waitingForDeal ? "Loading the deal…" : saving
            ? isEdit
              ? "Updating..."
              : "Creating..."
            : isEdit
              ? "Update Task"
              : "Create Task"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
