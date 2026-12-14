import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";
import type * as Readiness from "@/lib/feature-readiness";

/**
 * Today, once Deals is switched on: in "Due this week", the late and coming dates of open deals (closing dates, and
 * checklist items not ticked) among the tasks, each with its deal's address and leading to its own line. "Nothing is
 * due" only when there truly is nothing. With Deals off, Today is as it was, and no deal date is asked for.
 */

type Row = { key: string; transactionId: string; day: string; propertyAddress: string; contactName: string; title: string; closing: boolean; itemId?: string };
type Dates = { rows: Row[]; looking: boolean; more: boolean; moreClosings: boolean };
const none = (): Dates => ({ rows: [], looking: false, more: false, moreClosings: false });
const state = vi.hoisted(() => ({
  on: true,
  tasks: [] as unknown[],
  late: undefined as unknown as Dates,
  coming: undefined as unknown as Dates,
  asked: [] as { stretch: { from?: string; to: string }; ask: unknown }[],
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof Readiness>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "transactions" ? state.on : real.featureOn(key)) };
});
vi.mock("@/hooks/use-deal-dates", () => ({
  useDealDates: (stretch: { from?: string; to: string }, ask: unknown) => {
    state.asked.push({ stretch, ask });
    return stretch.from === undefined ? state.late : state.coming;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:listUpcoming") return state.tasks;
    if (name === "tasksCrud:list" || name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: true };
    return undefined;
  },
}));

beforeEach(() => {
  // Monday, Dec 14, 2026, in the morning.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 14, 10, 0));
  Object.assign(state, { on: true, tasks: [], late: none(), coming: none(), asked: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const item = (day: string, title: string, address = "12 Palm St", id = title): Row => ({
  key: id, transactionId: "t1", day, propertyAddress: address, contactName: "Dana", title, closing: false, itemId: id,
});
const closing = (day: string, address: string): Row => ({ key: `closing-${address}`, transactionId: "t2", day, propertyAddress: address, contactName: "Sam", title: "Closing", closing: true });
const task = (id: string, title: string, day: number) => ({ _id: id, title, dueDate: new Date(2026, 11, day, 9, 0).getTime(), status: "pending", priority: "medium" });
const due = () => within(screen.getByRole("region", { name: "Due this week" }));
const NOTHING = "Nothing is due in the next seven days.";

it("with Deals off, asks for no deal date and is as it was", () => {
  state.on = false;
  render(<TestWorkspaceHome />);
  expect(state.asked).toEqual([]);
  expect(due().getByText(NOTHING, { exact: false })).toBeInTheDocument();
});

it("shows a deal's date a week away, with its address, leading to its own line; nothing else is said to be due", () => {
  state.coming = { ...none(), rows: [item("2026-12-21", "Inspection", "12 Palm St", "i1")] };
  render(<TestWorkspaceHome />);
  const link = due().getByRole("link", { name: /Inspection · 12 Palm St/ });
  expect(link).toHaveAttribute("href", "/dashboard/transactions/t1#deal-item-i1");
  expect(link).toHaveTextContent("Due Monday");
  expect(due().queryByText(NOTHING, { exact: false })).toBeNull();
  // No tick box on a deal's date: it is ticked on the deal.
  expect(due().queryByRole("checkbox")).toBeNull();
  // What is late before today, and what comes from today through a week on, a few of each.
  expect(state.asked).toContainEqual({ stretch: { to: "2026-12-13" }, ask: { wanted: 10, turns: 2 } });
  expect(state.asked).toContainEqual({ stretch: { from: "2026-12-14", to: "2026-12-21" }, ask: { wanted: 10, turns: 2 } });
});

it("says a late item and a closing date gone by are overdue, in red; the closing leads to the deal's closing line", () => {
  state.late = { ...none(), rows: [item("2026-12-12", "Order survey"), closing("2026-12-10", "9 Bay Rd")] };
  render(<TestWorkspaceHome />);
  const survey = due().getByRole("link", { name: /Order survey · 12 Palm St/ });
  expect(within(survey).getByText("Overdue by 2 days")).toHaveClass("text-destructive");
  const close = due().getByRole("link", { name: /Closing · 9 Bay Rd/ });
  expect(close).toHaveAttribute("href", "/dashboard/transactions/t2#deal-closing");
  expect(within(close).getByText("Overdue by 4 days")).toHaveClass("text-destructive");
});

it("puts tasks and deal dates together by day, what is overdue first; on one day, tasks first", () => {
  state.tasks = [task("a", "Call the Smiths", 13), task("b", "Send the CMA", 16)];
  state.late = { ...none(), rows: [item("2026-12-11", "Order survey")] };
  state.coming = { ...none(), rows: [item("2026-12-16", "Appraisal"), item("2026-12-15", "Inspection")] };
  render(<TestWorkspaceHome />);
  expect(due().getAllByRole("listitem").map((row) => row.textContent)).toEqual([
    "Order survey · 12 Palm StOverdue by 3 days",
    "Call the SmithsOverdue by 1 day",
    "Inspection · 12 Palm StDue tomorrow",
    "Send the CMADue Wednesday",
    "Appraisal · 12 Palm StDue Wednesday",
  ]);
  expect(due().getAllByRole("checkbox")).toHaveLength(2);
});

it("says nothing is due only once the deal dates have been looked through, and there are none", () => {
  state.late = { ...none(), looking: true };
  const { rerender } = render(<TestWorkspaceHome />);
  // The tasks are in; only the deal dates are still being looked through.
  expect(due().getByText("Loading what is due this week…")).toBeInTheDocument();
  expect(due().queryByText(NOTHING, { exact: false })).toBeNull();
  state.late = none();
  rerender(<TestWorkspaceHome />);
  expect(due().getByText(NOTHING, { exact: false })).toBeInTheDocument();
});

it("shows a few of each, and says where the rest are", () => {
  state.coming = { ...none(), rows: Array.from({ length: 12 }, (_, n) => item("2026-12-15", `Item ${n + 1}`)) };
  render(<TestWorkspaceHome />);
  expect(due().getAllByRole("link", { name: /^Item \d+ · 12 Palm St/ })).toHaveLength(10);
  const more = due().getByText(/There may be more deal dates on the/);
  expect(more.textContent).toBe("There may be more deal dates on the Dates list.");
  expect(within(more).getByRole("link", { name: "Dates list" })).toHaveAttribute("href", "/dashboard/transactions?view=dates");
  cleanup();
  // More still to read, though all that came are shown.
  state.coming = { ...none(), rows: [item("2026-12-15", "Inspection")] };
  state.late = { ...none(), more: true };
  render(<TestWorkspaceHome />);
  expect(due().getByText(/There may be more deal dates on the/)).toBeInTheDocument();
  cleanup();
  state.late = none();
  render(<TestWorkspaceHome />);
  expect(due().queryByText(/There may be more deal dates on the/)).toBeNull();
});

it("with nothing found yet but more still to read, says so under the sentence", () => {
  state.late = { ...none(), more: true };
  render(<TestWorkspaceHome />);
  expect(due().getByText(NOTHING, { exact: false })).toBeInTheDocument();
  const more = due().getByText(/There may be more deal dates on the/);
  expect(within(more).getByRole("link", { name: "Dates list" })).toHaveAttribute("href", "/dashboard/transactions?view=dates");
});
