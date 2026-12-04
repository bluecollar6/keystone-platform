/** Due-date filter for the Tasks screen. Days are the viewer's local days. */
export type DueFilter = "all" | "overdue" | "today" | "week" | "none";

export const DUE_FILTERS: { value: DueFilter; label: string }[] = [
  { value: "all", label: "Any time" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Today" },
  { value: "week", label: "Next 7 days" },
  { value: "none", label: "No date" },
];

export function matchesDueFilter(
  task: { dueDate?: number; status: string },
  filter: DueFilter,
  now: number,
) {
  if (filter === "all") return true;
  if (filter === "none") return !task.dueDate;
  if (!task.dueDate) return false;
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const endOfToday = startOfToday + 86400000;
  if (filter === "overdue") return task.status !== "completed" && task.dueDate < now;
  if (filter === "today") return task.dueDate >= startOfToday && task.dueDate < endOfToday;
  return task.dueDate >= startOfToday && task.dueDate < startOfToday + 7 * 86400000;
}
