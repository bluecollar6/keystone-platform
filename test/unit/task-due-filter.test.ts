import { expect, it } from "vitest";
import { matchesDueFilter } from "@/lib/task-due-filter";

const now = new Date(2026, 11, 3, 14, 0).getTime();
const at = (day: number, hour = 23) => new Date(2026, 11, day, hour, 59).getTime();
const task = (dueDate?: number, status = "pending") => ({ dueDate, status });

it("keeps every task when no due filter is chosen", () => {
  expect(matchesDueFilter(task(), "all", now)).toBe(true);
  expect(matchesDueFilter(task(at(1)), "all", now)).toBe(true);
});

it("shows only undated tasks under No date", () => {
  expect(matchesDueFilter(task(), "none", now)).toBe(true);
  expect(matchesDueFilter(task(at(3)), "none", now)).toBe(false);
});

it("treats a finished task as not overdue", () => {
  expect(matchesDueFilter(task(at(2)), "overdue", now)).toBe(true);
  expect(matchesDueFilter(task(at(2), "completed"), "overdue", now)).toBe(false);
  expect(matchesDueFilter(task(at(3)), "overdue", now)).toBe(false);
});

it("matches today by the local calendar day, including earlier today", () => {
  expect(matchesDueFilter(task(at(3, 9)), "today", now)).toBe(true);
  expect(matchesDueFilter(task(at(4)), "today", now)).toBe(false);
});

it("covers today through the sixth day after under Next 7 days", () => {
  expect(matchesDueFilter(task(at(3)), "week", now)).toBe(true);
  expect(matchesDueFilter(task(at(9)), "week", now)).toBe(true);
  expect(matchesDueFilter(task(at(10)), "week", now)).toBe(false);
  expect(matchesDueFilter(task(at(2)), "week", now)).toBe(false);
  expect(matchesDueFilter(task(), "week", now)).toBe(false);
});
