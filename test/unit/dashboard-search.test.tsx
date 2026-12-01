import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardSearch } from "@/components/dashboard/dashboard-search";

const mocks = vi.hoisted(() => ({ query: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: true }), useQuery: (...args: unknown[]) => mocks.query(...args) }));

const latestArgs = () => mocks.query.mock.calls.slice(-2).map((call) => call[1]);
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

it("subscribes only after debounce and unsubscribes when the dropdown closes or text changes", () => {
  vi.useFakeTimers();
  mocks.query.mockReturnValue([]);
  render(<DashboardSearch />);
  const input = screen.getByPlaceholderText("Search contacts...");
  expect(latestArgs()).toEqual(["skip", "skip"]);
  fireEvent.change(input, { target: { value: "Jane" } });
  expect(latestArgs()).toEqual(["skip", "skip"]);
  act(() => vi.advanceTimersByTime(300));
  expect(latestArgs()[0]).toEqual({ search: "Jane", limit: 5 });
  expect(latestArgs()[1]).toBe("skip");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(latestArgs()).toEqual(["skip", "skip"]);
  expect(screen.queryByText(/No results for/)).toBeNull();
  fireEvent.focus(input);
  expect(latestArgs()[0]).toEqual({ search: "Jane", limit: 5 });
  fireEvent.change(input, { target: { value: "Alex" } });
  expect(latestArgs()).toEqual(["skip", "skip"]);
  act(() => vi.advanceTimersByTime(300));
  expect(latestArgs()[0]).toEqual({ search: "Alex", limit: 5 });
});
