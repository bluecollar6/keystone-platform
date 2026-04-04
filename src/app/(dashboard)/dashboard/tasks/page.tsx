"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type StatusFilter = "all" | "pending" | "in_progress" | "completed";
type PriorityFilter = "all" | "low" | "medium" | "high";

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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const tasks = useAuthedQuery(api.tasksCrud.list, {
    status: statusFilter !== "all" ? statusFilter : undefined,
    priority: priorityFilter !== "all" ? priorityFilter : undefined,
    search: search || undefined,
  });

  const updateTask = useMutation(api.tasksCrud.update);
  const removeTask = useMutation(api.tasksCrud.remove);

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "--";

  const [now] = useState(() => Date.now());

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isOverdue = (task: any) =>
    task.status !== "completed" && task.dueDate && task.dueDate < now;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks..."
          className="flex-1 min-w-[200px]"
        />
        <Select value={statusFilter} onValueChange={(v) => v !== null && setStatusFilter(v as StatusFilter)}>
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={(v) => v !== null && setPriorityFilter(v as PriorityFilter)}>
          <SelectTrigger>
            <SelectValue placeholder="All priorities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="low">Low</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Task list */}
      <div className="mt-4 space-y-2">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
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
            <Checkbox
              id={`task-${task._id}`}
              checked={task.status === "completed"}
              onCheckedChange={(checked) =>
                updateTask({
                  id: task._id,
                  status: checked === true ? "completed" : "pending",
                })
              }
              className="shrink-0"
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
              <Select
                value={task.status}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onValueChange={(v) => v !== null && updateTask({ id: task._id, status: v as any })}
              >
                <SelectTrigger size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            )}

            {/* Delete */}
            <Button
              variant="link"
              size="sm"
              onClick={() => removeTask({ id: task._id })}
              className="text-red-500 shrink-0"
            >
              Delete
            </Button>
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
      <Card className="mt-8 p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Calendar View
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Monthly calendar view with color-coded deadlines and tasks coming
          soon. Google Calendar integration is planned for Phase 9.
        </p>
      </Card>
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
  const [linkedContactId, setLinkedContactId] = useState("none");
  const [linkedTransactionId, setLinkedTransactionId] = useState("none");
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
        linkedContactId: linkedContactId !== "none"
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? (linkedContactId as any)
          : undefined,
        linkedTransactionId: linkedTransactionId !== "none"
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? (linkedTransactionId as any)
          : undefined,
      });
      onSave();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
        <Label className="mb-1">Title *</Label>
        <Input
     type="text"
     value={title}
     onChange={(e) => setTitle(e.target.value)}
     
          placeholder="Task title..."
          required
        />
      </div>

      <div>
        <Label className="mb-1">Description</Label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={3}
          placeholder="Optional description..."
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label className="mb-1">Due Date</Label>
          <Input
      type="date"
      value={dueDate}
      onChange={(e) => setDueDate(e.target.value)}
      
          />
        </div>
        <div>
          <Label className="mb-1">Priority</Label>
          <Select value={priority} onValueChange={(v) => v !== null && setPriority(v as "low" | "medium" | "high")}>
            <SelectTrigger className="w-full">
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

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label className="mb-1">
            Link to Contact
          </Label>
          <Select value={linkedContactId} onValueChange={(v) => v !== null && setLinkedContactId(v)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {contacts?.map((c: any) => (
                <SelectItem key={c._id} value={c._id}>
                  {c.primaryName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="mb-1">
            Link to Transaction
          </Label>
          <Select value={linkedTransactionId} onValueChange={(v) => v !== null && setLinkedTransactionId(v)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {transactions?.map((t: any) => (
                <SelectItem key={t._id} value={t._id}>
                  {t.propertyAddress}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
