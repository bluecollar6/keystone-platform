import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import TasksPage from "@/app/(dashboard)/dashboard/tasks/page";

/**
 * Tasks' filters as the other lists' switchers are: full-size targets on a linen strip, and every filter says
 * whether it is the one chosen (Status and Priority as Due already did).
 */
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:board") return { tasks: [], more: { open: false, done: false } };
    return undefined;
  },
}));

afterEach(cleanup);

const filters = () => [...document.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.closest(".bg-linen"));

it("sets the three filter groups on one linen strip, each filter a full-size target", () => {
  render(<TasksPage />);
  const all = filters();
  expect(all.length).toBeGreaterThanOrEqual(9);
  for (const button of all) expect(button).toHaveClass("min-h-11");
});

it("says which Status, Priority and Due filter is chosen", () => {
  render(<TasksPage />);
  for (const button of filters()) expect(button).toHaveAttribute("aria-pressed");
  expect(filters().filter((button) => button.getAttribute("aria-pressed") === "true")).toHaveLength(3);
});
