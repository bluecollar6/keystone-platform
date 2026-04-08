"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];

const PRIORITY_FILTERS = [
  { value: "all", label: "All" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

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

function formatDate(ts?: number) {
  return ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—";
}

export default function TasksPage() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [now] = useState(() => Date.now());

  const tasks = useAuthedQuery(api.tasksCrud.list, {
    status: statusFilter !== "all" ? statusFilter : undefined,
    priority: priorityFilter !== "all" ? priorityFilter : undefined,
    search: search || undefined,
  });

  const updateTask = useMutation(api.tasksCrud.update);
  const removeTask = useMutation(api.tasksCrud.remove);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isOverdue = (task: any) => task.status !== "completed" && task.dueDate && task.dueDate < now;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isDueSoon = (task: any) => task.status !== "completed" && task.dueDate && task.dueDate >= now && task.dueDate < now + 3 * 86400000;

  if (showCreate || editingTask) {
    return (
      <div className="mx-auto max-w-2xl">
        <button type="button" onClick={() => { setShowCreate(false); setEditingTask(null); }} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary-gold">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Tasks
        </button>
        <TaskForm task={editingTask} onSave={() => { setShowCreate(false); setEditingTask(null); }} onCancel={() => { setShowCreate(false); setEditingTask(null); }} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">Task Manager</h2>
          <p className="mt-1 text-on-surface-variant">Stay on top of deadlines and follow-ups.</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg gap-2">
          <Plus className="h-4 w-4" strokeWidth={2} /> New Task
        </Button>
      </div>

      {/* Filters */}
      <div className="space-y-4 rounded-xl bg-surface-container-low p-6">
        {/* Search */}
        <Input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks..." className="w-full rounded-full border-none bg-surface-container-lowest pl-4 pr-4 py-2.5 text-sm focus:ring-2 focus:ring-primary-gold" />

        {/* Pills row */}
        <div className="flex flex-wrap items-center gap-6">
          {/* Status pills */}
          <div className="flex flex-wrap gap-2">
            <span className="text-label text-on-surface-variant mr-1 self-center">Status</span>
            {STATUS_FILTERS.map((f) => (
              <button key={f.value} type="button" onClick={() => setStatusFilter(f.value)}
                className={`rounded-full px-5 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${statusFilter === f.value ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}>
                {f.label}
              </button>
            ))}
          </div>

          {/* Priority pills */}
          <div className="flex flex-wrap gap-2">
            <span className="text-label text-on-surface-variant mr-1 self-center">Priority</span>
            {PRIORITY_FILTERS.map((f) => (
              <button key={f.value} type="button" onClick={() => setPriorityFilter(f.value)}
                className={`rounded-full px-5 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${priorityFilter === f.value ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {tasks?.map((task: any) => (
          <div key={task._id}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('button, [role="checkbox"], [data-slot="select"], [data-slot="select-trigger"]')) return;
              setEditingTask(task);
            }}
            className={`group flex cursor-pointer items-center gap-4 rounded-xl border px-6 py-4 transition-colors ${
              isOverdue(task) ? "border-error/30 bg-error-container/20" : isDueSoon(task) ? "border-warning/30 bg-warning-container/20" : "border-outline-variant/15 bg-surface-container-lowest hover:bg-surface-container-low/50"
            }`}>
            {/* Checkbox */}
            <Checkbox
              id={`task-${task._id}`}
              checked={task.status === "completed"}
              onCheckedChange={(checked) => updateTask({ id: task._id, status: checked === true ? "completed" : "pending" })}
              className="shrink-0"
            />

            {/* Content */}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-semibold ${task.status === "completed" ? "line-through text-on-surface-variant/50" : "text-on-surface"}`}>
                {task.title}
              </p>
              {task.description && (
                <p className="mt-0.5 text-xs text-on-surface-variant truncate">{task.description}</p>
              )}
              <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-on-surface-variant">
                {task.contactName && (
                  <span className="flex items-center gap-1">
                    <User className="h-3 w-3" strokeWidth={1.5} /> {task.contactName}
                  </span>
                )}
                {task.transactionAddress && (
                  <span className="flex items-center gap-1">
                    <Building2 className="h-3 w-3" strokeWidth={1.5} /> {task.transactionAddress}
                  </span>
                )}
              </div>
            </div>

            {/* Badges */}
            <div className="flex items-center gap-2 shrink-0">
              {task.priority && (
                <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${PRIORITY_STYLES[task.priority] ?? ""}`}>
                  {task.priority}
                </span>
              )}
              <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[task.status] ?? ""}`}>
                {task.status.replace("_", " ")}
              </span>
            </div>

            {/* Due date */}
            {task.dueDate && (
              <div className={`shrink-0 text-right ${isOverdue(task) ? "text-error" : isDueSoon(task) ? "text-warning" : "text-on-surface-variant"}`}>
                <p className="text-label">{formatDate(task.dueDate)}</p>
                {isOverdue(task) && <p className="text-[10px] font-bold">OVERDUE</p>}
              </div>
            )}

            {/* Quick status & delete */}
            {task.status !== "completed" && (
              <Select value={task.status} onValueChange={(v) => v !== null && updateTask({ id: task._id, status: v as string })}>
                <SelectTrigger className="w-28 shrink-0 rounded-lg border-outline-variant/20 bg-surface-container-lowest text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Button variant="ghost" size="sm" onClick={() => removeTask({ id: task._id })} className="shrink-0 opacity-0 group-hover:opacity-100 text-error/60 hover:text-error rounded-full p-2">
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </div>
        ))}

        {tasks?.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            <CheckSquare className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
            <h3 className="font-heading text-2xl font-bold text-primary-gold">All Clear</h3>
            <p className="mt-2 text-on-surface-variant">No tasks found. Create one to get started.</p>
          </div>
        )}
        {tasks === undefined && <p className="py-12 text-center text-on-surface-variant">Loading...</p>}
      </div>
    </div>
  );
}

// ─── Inline Task Form ─────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function TaskForm({ task, onSave, onCancel }: { task?: any; onSave: () => void; onCancel: () => void }) {
  const contacts = useAuthedQuery(api.contacts.list, {});
  const transactions = useAuthedQuery(api.transactions.list, {});
  const createTask = useMutation(api.tasksCrud.create);
  const updateTask = useMutation(api.tasksCrud.update);

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [dueDate, setDueDate] = useState(task?.dueDate ? new Date(task.dueDate).toISOString().split("T")[0] : "");
  const [priority, setPriority] = useState<"low" | "medium" | "high">(task?.priority ?? "medium");
  const [linkedContactId, setLinkedContactId] = useState(task?.linkedContactId ?? "none");
  const [linkedTransactionId, setLinkedTransactionId] = useState(task?.linkedTransactionId ?? "none");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!task;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError("Title is required."); return; }
    setSaving(true); setError("");
    try {
      if (isEdit) {
        await updateTask({
          id: task._id,
          title: title.trim(),
          description: description || undefined,
          dueDate: dueDate ? new Date(dueDate).getTime() : undefined,
          priority,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          linkedContactId: linkedContactId !== "none" ? (linkedContactId as any) : undefined,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          linkedTransactionId: linkedTransactionId !== "none" ? (linkedTransactionId as any) : undefined,
        });
      } else {
        await createTask({
          title: title.trim(), description: description || undefined,
          dueDate: dueDate ? new Date(dueDate).getTime() : undefined, priority,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          linkedContactId: linkedContactId !== "none" ? (linkedContactId as any) : undefined,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          linkedTransactionId: linkedTransactionId !== "none" ? (linkedTransactionId as any) : undefined,
        });
      }
      onSave();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) { setError(err.message ?? `Failed to ${isEdit ? "update" : "create"} task`); }
    finally { setSaving(false); }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <h1 className="font-heading text-3xl font-bold italic text-primary-gold">{isEdit ? "Edit Task" : "New Task"}</h1>
      {error && <div className="rounded-xl border-l-4 border-error bg-error-container p-4 text-sm text-on-error-container">{error}</div>}
      <div><Label className="text-label text-on-surface-variant mb-2 block">Title *</Label><Input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Task title..." required className="rounded-xl border-outline-variant/30" /></div>
      <div><Label className="text-label text-on-surface-variant mb-2 block">Description</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Optional..." className="rounded-xl border-outline-variant/30" /></div>
      <div className="grid grid-cols-2 gap-4">
        <div><Label className="text-label text-on-surface-variant mb-2 block">Due Date</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="rounded-xl border-outline-variant/30" /></div>
        <div><Label className="text-label text-on-surface-variant mb-2 block">Priority</Label>
          <Select value={priority} onValueChange={(v) => v !== null && setPriority(v as "low" | "medium" | "high")}>
            <SelectTrigger className="rounded-xl border-outline-variant/30"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="high">High</SelectItem></SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div><Label className="text-label text-on-surface-variant mb-2 block">Link Contact</Label>
          <Select value={linkedContactId} onValueChange={(v) => v !== null && setLinkedContactId(v)}>
            <SelectTrigger className="rounded-xl border-outline-variant/30"><SelectValue placeholder="None" /></SelectTrigger>
            <SelectContent><SelectItem value="none">None</SelectItem>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {contacts?.map((c: any) => <SelectItem key={c._id} value={c._id}>{c.primaryName}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div><Label className="text-label text-on-surface-variant mb-2 block">Link Transaction</Label>
          <Select value={linkedTransactionId} onValueChange={(v) => v !== null && setLinkedTransactionId(v)}>
            <SelectTrigger className="rounded-xl border-outline-variant/30"><SelectValue placeholder="None" /></SelectTrigger>
            <SelectContent><SelectItem value="none">None</SelectItem>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {transactions?.map((t: any) => <SelectItem key={t._id} value={t._id}>{t.propertyAddress}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex gap-3">
        <Button type="submit" disabled={saving} className="rounded-full gold-leaf-gradient px-8 py-3 text-on-primary shadow-lg">{saving ? (isEdit ? "Updating..." : "Creating...") : (isEdit ? "Update Task" : "Create Task")}</Button>
        <Button type="button" variant="ghost" onClick={onCancel} className="rounded-full px-6 py-3">Cancel</Button>
      </div>
    </form>
  );
}
