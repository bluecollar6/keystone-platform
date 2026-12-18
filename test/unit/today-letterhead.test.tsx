import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";

/**
 * Today as a morning brief on letterhead: the title large with a gold rule that draws once, then what needs the agent
 * in one column of paper sheets with the first thing due given weight, and "Your workspace" in a quiet side column.
 * Words, links and order are as before; only the composition is new.
 */
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
const DAY = 24 * 60 * 60 * 1000;
const TASKS = [
  { _id: "t1", title: "Call the Lees about the offer", dueDate: Date.now() - 2 * DAY, priority: "high", status: "pending" },
  { _id: "t2", title: "Send the Hart flyer", dueDate: Date.now() + DAY, priority: "medium", status: "pending" },
];
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list") return TASKS;
    if (name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: false };
    return undefined;
  },
}));

afterEach(cleanup);

const region = (name: string) => screen.getByRole("region", { name });

it("sets the title on letterhead: eyebrow, the title large, a gold rule that draws once, then the line under it", () => {
  render(<TestWorkspaceHome />);
  const title = screen.getByRole("heading", { level: 1, name: "Today" });
  expect(title).toHaveClass("text-display-xl");
  const header = title.closest("header")!;
  expect(header).toHaveClass("settle");
  const rule = header.querySelector(".gold-rule")!;
  expect(rule).toHaveAttribute("aria-hidden", "true");
  expect(rule).toHaveClass("rule-draw");
  const line = within(header).getByText("What needs you first, then the rest of your workspace.");
  expect(title.compareDocumentPosition(rule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(rule.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(header).getByText("At a glance").compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("reads top to bottom in one column, with Your workspace in a quiet column beside it on wide screens", () => {
  render(<TestWorkspaceHome />);
  const due = region("Due this week");
  const setup = region("Getting set up");
  const properties = region("Next on your properties");
  const workspace = region("Your workspace");
  expect(setup.parentElement).toBe(due.parentElement);
  expect(properties.parentElement).toBe(due.parentElement);
  expect(workspace.parentElement).not.toBe(due.parentElement);
  const grid = due.parentElement!.parentElement!;
  expect(workspace.parentElement!.parentElement).toBe(grid);
  expect(grid.className).toMatch(/lg:grid-cols-\[minmax\(0,1fr\)_/);
  // Reading order is unchanged: the main column comes first.
  expect(due.compareDocumentPosition(workspace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("sets what needs the agent on paper sheets; Your workspace stays quiet, with no sheet", () => {
  render(<TestWorkspaceHome />);
  for (const name of ["Due this week", "Getting set up", "Next on your properties"]) {
    expect(region(name)).toHaveClass("bg-card", "shadow-soft", "rounded-xl");
  }
  expect(region("Your workspace")).not.toHaveClass("bg-card");
});

it("gives the first thing due real weight; the rest stay plain", () => {
  render(<TestWorkspaceHome />);
  const items = within(region("Due this week")).getAllByRole("listitem");
  const first = within(items[0]).getByText("Call the Lees about the offer");
  const second = within(items[1]).getByText("Send the Hart flyer");
  expect(first).toHaveClass("font-display");
  expect(second).not.toHaveClass("font-display");
  expect(second).toHaveClass("text-sm", "font-medium");
});

it("sets the setup count in display figures, still read as one phrase", () => {
  render(<TestWorkspaceHome />);
  const setup = region("Getting set up");
  // The count is the phrase's first figure, set in the display face through ::first-letter, so the words stay one run.
  const count = within(setup).getByText("2 of 4 done");
  expect(count).toHaveClass("tabular-nums", "first-letter:font-display", "first-letter:text-2xl");
});

it("the side column's odd last card does not span two columns there", () => {
  render(<TestWorkspaceHome />);
  const cards = within(region("Your workspace")).getAllByRole("link");
  const last = cards[cards.length - 1];
  if (cards.length % 2 === 1) expect(last.parentElement).toHaveClass("sm:col-span-2", "lg:col-span-1");
  expect(region("Your workspace").querySelector(".grid")).toHaveClass("lg:grid-cols-1");
});
