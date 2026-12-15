import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import ShowingsPage from "@/app/(dashboard)/dashboard/showings/page";

const state = vi.hoisted(() => ({ found: undefined as unknown, asked: [] as unknown[] }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    state.asked.push([getFunctionName(ref), args]);
    // A function answers per view, as the server does for each.
    return typeof state.found === "function" ? state.found(args) : state.found;
  },
}));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => false }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
afterEach(() => {
  cleanup();
  state.found = undefined;
  state.asked = [];
});

const base = { priceCameUp: false, conditionCameUp: false, followUp: false };
const rows = [
  { ...base, _id: "s1", propertyId: "p1", address: "12 Palm Way", date: "2026-12-06", time: "14:00", interest: "interested", feedback: "Loved the lanai.\nAsked about the roof.", showingAgent: "Sam Lee", brokerage: "Gulf Realty", followUp: true },
  { ...base, _id: "s2", propertyId: "p2", address: "9 Bay St", date: "2026-12-02", time: "10:30", priceCameUp: true },
];

it("loads, then lists each showing as logged, with its house one press away and nothing to change here", () => {
  const { rerender, container } = render(<ShowingsPage />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading the showings…");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Showings on all your properties");
  state.found = { showings: rows, older: false };
  rerender(<ShowingsPage />);
  const [first, second] = within(screen.getByRole("list", { name: "Showings, newest first" })).getAllByRole("listitem");
  expect(within(first).getByRole("link", { name: "12 Palm Way: open its showings (December 6, 2026, 2:00 PM)" })).toHaveAttribute("href", "/dashboard/properties/p1?show=showings");
  expect(first).toHaveTextContent("Interested");
  expect(first).toHaveTextContent("Loved the lanai. Asked about the roof.");
  expect(first).toHaveTextContent("Get back to them");
  expect(first).toHaveTextContent("Shown by Sam Lee, Gulf Realty");
  expect(second).toHaveTextContent("Interest not said · Price came up");
  expect(second).toHaveTextContent("No feedback written.");
  expect(second).not.toHaveTextContent(/Get back to them|Shown by/);
  // Only the two views are buttons.
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["All", "To get back to"]);
  expect(container.querySelectorAll("input, textarea, [placeholder]")).toHaveLength(0);
  expect(screen.queryByText(/Only the newest/)).toBeNull();
});

it("To get back to asks the server for those only; each empty view says what would show in it", () => {
  state.found = { showings: [], older: false };
  render(<ShowingsPage />);
  expect(state.asked.at(-1)).toEqual(["propertyShowings:acrossProperties", { toGetBackTo: false }]);
  expect(screen.getByText("No showings to list")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Properties" })).toHaveAttribute("href", "/dashboard/properties");
  fireEvent.click(screen.getByRole("button", { name: "To get back to" }));
  expect(state.asked.at(-1)).toEqual(["propertyShowings:acrossProperties", { toGetBackTo: true }]);
  expect(screen.getByRole("button", { name: "To get back to" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
  // Archived properties are not looked through, so it cannot say there is nobody at all (walk 24).
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Nobody to get back to on your properties that are not archived");
});

it("never says there are none when older ones were not looked at", () => {
  state.found = { showings: [], older: true };
  render(<ShowingsPage />);
  for (const view of ["All", "To get back to"]) {
    fireEvent.click(screen.getByRole("button", { name: view }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("None among the newest showings");
    expect(screen.getByText(/there may be older ones\. Look under Showings on each property/)).toBeInTheDocument();
    expect(screen.queryByText(/Nobody to get back to|No showings to list/)).toBeNull();
    expect(screen.getByRole("link", { name: "Properties" })).toHaveAttribute("href", "/dashboard/properties");
  }
});

it("says when older ones are left out, and where they are", () => {
  state.found = { showings: rows, older: true };
  render(<ShowingsPage />);
  expect(screen.getByText("Only the newest are listed here. Any older ones are under Showings on each property.")).toBeInTheDocument();
});

it("switching view says it is loading until that view's list comes, and never shows the other view's list meanwhile", () => {
  const answers: Record<string, unknown> = { false: { showings: rows, older: false } };
  state.found = (args: { toGetBackTo: boolean }) => answers[String(args.toGetBackTo)];
  const { rerender } = render(<ShowingsPage />);
  expect(screen.getByRole("list", { name: "Showings, newest first" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "To get back to" }));
  expect(screen.getByRole("status")).toHaveTextContent("Loading the showings…");
  expect(screen.queryByRole("list", { name: "Showings, newest first" })).toBeNull();
  expect(screen.queryByText(/Nobody to get back to|No showings to list/)).toBeNull();
  answers.true = { showings: [rows[0]], older: false };
  rerender(<ShowingsPage />);
  expect(within(screen.getByRole("list", { name: "Showings, newest first" })).getAllByRole("listitem")).toHaveLength(1);
  expect(screen.queryByRole("status")).toBeNull();
});
