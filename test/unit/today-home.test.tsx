import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { TestWorkspaceHome, describeDue } from "@/components/dashboard/test-workspace-home";

const DAY = 24 * 60 * 60 * 1000;
const state = vi.hoisted(() => ({
  tasks: undefined as unknown,
  role: "owner",
  update: vi.fn(async () => null),
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => state.update }));
// Today asks for the deals' dates once Deals is switched on: none here, so switching it on changes nothing in these tests.
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "tasksCrud:listUpcoming") return state.tasks;
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.tasks = undefined;
  state.role = "owner";
});

describe("describeDue", () => {
  const noon = new Date(2026, 11, 1, 12).getTime();
  it("says how late an overdue task is", () => {
    expect(describeDue(noon - DAY, noon)).toEqual({ label: "Overdue by 1 day", overdue: true });
    expect(describeDue(noon - 3 * DAY, noon)).toEqual({ label: "Overdue by 3 days", overdue: true });
  });
  it("treats any time today as due today, even an hour that has passed", () => {
    expect(describeDue(new Date(2026, 11, 1, 8).getTime(), noon)).toEqual({ label: "Due today", overdue: false });
    expect(describeDue(new Date(2026, 11, 1, 23).getTime(), noon).label).toBe("Due today");
  });
  it("names tomorrow and then the weekday", () => {
    expect(describeDue(noon + DAY, noon).label).toBe("Due tomorrow");
    expect(describeDue(noon + 3 * DAY, noon).label).toBe("Due Friday");
  });
});

describe("Today home", () => {
  it("shows a loading line until tasks arrive, and keeps the workspace links", () => {
    render(<TestWorkspaceHome />);
    expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByText("Loading your tasks…")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Contacts & households/ })).toHaveAttribute("href", "/dashboard/contacts");
    expect(screen.getByRole("link", { name: /Import contacts/ })).toHaveAttribute("href", "/dashboard/contacts/import");
  });

  it("says so when nothing is due", () => {
    state.tasks = [];
    render(<TestWorkspaceHome />);
    expect(screen.getByText(/Nothing is due in the next seven days/)).toBeInTheDocument();
  });

  it("lists due tasks and marks one done", async () => {
    state.tasks = [
      { _id: "t1", title: "Call the Parkers", dueDate: Date.now() - 2 * DAY, priority: "high", status: "pending" },
      { _id: "t2", title: "Send comps", dueDate: Date.now(), priority: "low", status: "pending" },
    ];
    render(<TestWorkspaceHome />);
    expect(screen.getByText(/Overdue by 2 days · High priority/)).toBeInTheDocument();
    expect(screen.getByText("Due today")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mark done: Call the Parkers" }));
    await waitFor(() =>
      expect(state.update).toHaveBeenCalledWith({ id: "t1", status: "completed" }),
    );
  });

  it("does not let a read-only assistant mark tasks done", () => {
    state.role = "assistant";
    state.tasks = [{ _id: "t1", title: "Call the Parkers", dueDate: Date.now(), status: "pending" }];
    render(<TestWorkspaceHome />);
    const box = screen.getByRole("checkbox", { name: "Mark done: Call the Parkers" });
    fireEvent.click(box);
    expect(state.update).not.toHaveBeenCalled();
  });
});
