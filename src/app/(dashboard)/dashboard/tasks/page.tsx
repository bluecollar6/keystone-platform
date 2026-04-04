"use client";

import { useState, useMemo } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type StatusFilter = "" | "pending" | "in_progress" | "completed";
type PriorityFilter = "" | "low" | "medium" | "high";

const PRIORITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-700",
  medium: "bg-yellow-100 text-yellow-700",
  low: "bg-gray-100 text-gray-600",
};

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-blue-100 text-blue-700",
  in_progress: "bg-yellow-100 text-yellow-700",
  completed: "bg-green-100 text-green-700",
};

export default function TasksPage() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const tasks = useAuthedQuery(api.tasksCrud.list, {
    status: statusFilter || undefined,
    priority: priorityFilter || undefined,
    search: search || undefined,
  });

  const updateTask = useMutation(api.tasksCrud.update);
  const removeTask = useMutation(api.tasksCrud.remove);

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "--";

  const now = Date.now();

  const isOverdue = (task: any) =>
    task.status !== "completed" && task.dueDate && task.dueDate < now;

  const isDueSoon = (task: any) =>
    task.status !== "completed" &&
    task.dueDate &&
    task.dueDate >= now &&
    task.dueDate < now + 3 * 24 * 60 * 60 * 1000;

  if (showCreate) {
    return (
      <div className="max-w-2xl">
        <TaskForm
          onSave={() => setShowCreate(false)}
          onCancel={() => setShowCreate(false)}
        />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Tasks</h1>
        <Button onClick={() => setShowCreate(true)}>New Task</Button>
      </div>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks..."
          className="flex-1 min-w-[200px] rounded-md border px-3 py-2 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="rounded-md border px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) =>
            setPriorityFilter(e.target.value as PriorityFilter)
          }
          className="rounded-md border px-3 py-2 text-sm"
        >
          <option value="">All priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {/* Task list */}
      <div className="mt-4 space-y-2">
        {tasks?.map((task: any) => (
          <div
            key={task._id}
            className={`flex items-center gap-3 rounded-lg border px-4 py-3 ${
              isOverdue(task)
                ? "border-red-200 bg-red-50/50"
                : isDueSoon(task)
                  ? "border-yellow-200 bg-yellow-50/50"
                  : ""
            }`}
          >
            {/* Completion checkbox */}
            <input
              type="checkbox"
              checked={task.status === "completed"}
              onChange={() =>
                updateTask({
                  id: task._id,
                  status:
                    task.status === "completed" ? "pending" : "completed",
                })
              }
              className="h-4 w-4 shrink-0"
            />

            {/* Task content */}
            <div className="flex-1 min-w-0">
              <div
                className={`text-sm font-medium ${
                  task.status === "completed"
                    ? "line-through text-muted-foreground"
                    : ""
                }`}
              >
                {task.title}
              </div>
              {task.description && (
                <div className="text-xs text-muted-foreground truncate">
                  {task.description}
                </div>
              )}
              <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                {task.contactName && <span>Contact: {task.contactName}</span>}
                {task.transactionAddress && (
                  <span>Transaction: {task.transactionAddress}</span>
                )}
              </div>
            </div>

            {/* Badges */}
            <div className="flex items-center gap-2 shrink-0">
              {task.priority && (
                <span
                  className={`rounded px-2 py-0.5 text-xs font-medium ${PRIORITY_COLORS[task.priority] ?? ""}`}
                >
                  {task.priority}
                </span>
              )}
              <span
                className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[task.status] ?? ""}`}
              >
                {task.status.replace("_", " ")}
              </span>
            </div>

            {/* Due date */}
            <div className="shrink-0 text-right">
              {task.dueDate && (
                <div
                  className={`text-xs ${
                    isOverdue(task)
                      ? "text-red-600 font-medium"
                      : isDueSoon(task)
                        ? "text-yellow-600"
                        : "text-muted-foreground"
                  }`}
                >
                  {formatDate(task.dueDate)}
                  {isOverdue(task) && " (overdue)"}
                </div>
              )}
            </div>

            {/* Quick status change */}
            {task.status !== "completed" && (
              <select
                value={task.status}
                onChange={(e) =>
                  updateTask({ id: task._id, status: e.target.value as any })
                }
                className="text-xs border rounded px-1 py-0.5"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            )}

            {/* Delete */}
            <button
              onClick={() => removeTask({ id: task._id })}
              className="text-xs text-red-500 hover:text-red-700 shrink-0"
            >
              Delete
            </button>
          </div>
        ))}

        {tasks?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No tasks found. Create one to get started.
          </p>
        )}
        {tasks === undefined && (
          <p className="py-8 text-center text-muted-foreground">Loading...</p>
        )}
      </div>

      {/* Placeholder for calendar view */}
      <div className="mt-8 rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Calendar View
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Monthly calendar view with color-coded deadlines and tasks coming
          soon. Google Calendar integration is planned for Phase 9.
        </p>
      </div>
    </div>
  );
}

// ─── Inline Task Creation Form ────────────────────────────────────────────────

function TaskForm({
  onSave,
  onCancel,
}: {
  onSave: () => void;
  onCancel: () => void;
}) {
  const contacts = useAuthedQuery(api.contacts.list, {});
  const transactions = useAuthedQuery(api.transactions.list, {});
  const createTask = useMutation(api.tasksCrud.create);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">(
    "medium"
  );
  const [linkedContactId, setLinkedContactId] = useState("");
  const [linkedTransactionId, setLinkedTransactionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await createTask({
        title: title.trim(),
        description: description || undefined,
        dueDate: dueDate ? new Date(dueDate).getTime() : undefined,
        priority,
        linkedContactId: linkedContactId
          ? (linkedContactId as any)
          : undefined,
        linkedTransactionId: linkedTransactionId
          ? (linkedTransactionId as any)
          : undefined,
      });
      onSave();
    } catch (err: any) {
      setError(err.message ?? "Failed to create task");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h1 className="text-2xl font-bold">New Task</h1>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-1">Title *</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-md border px-3 py-2 text-sm"
          placeholder="Task title..."
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={3}
          placeholder="Optional description..."
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Due Date</label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Priority</label>
          <select
            value={priority}
            onChange={(e) =>
              setPriority(e.target.value as "low" | "medium" | "high")
            }
            className="w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">
            Link to Contact
          </label>
          <select
            value={linkedContactId}
            onChange={(e) => setLinkedContactId(e.target.value)}
            className="w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">None</option>
            {contacts?.map((c: any) => (
              <option key={c._id} value={c._id}>
                {c.primaryName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">
            Link to Transaction
          </label>
          <select
            value={linkedTransactionId}
            onChange={(e) => setLinkedTransactionId(e.target.value)}
            className="w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">None</option>
            {transactions?.map((t: any) => (
              <option key={t._id} value={t._id}>
                {t.propertyAddress}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Creating..." : "Create Task"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
