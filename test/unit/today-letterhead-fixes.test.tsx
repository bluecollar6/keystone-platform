import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";
import { TODAY_SHEET } from "@/components/dashboard/today-look";

/**
 * From the lead's look at Today: with nothing due, the sentence's own hairline doubled the sheet's edge; and the
 * eyebrow, greeting, date and title should read as one letterhead, the title close under the date.
 */
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner", name: "Sam Lee" };
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list" || name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: true };
    return undefined;
  },
}));

afterEach(cleanup);

it("with nothing due, the sentence is the sheet's last line and draws no hairline of its own there", () => {
  render(<TestWorkspaceHome />);
  const sheet = screen.getByRole("region", { name: "Due this week" });
  const sentence = screen.getByText(/Nothing is due in the next seven days\./);
  expect(sheet.lastElementChild).toBe(sentence);
  expect(TODAY_SHEET).toContain("[&>:last-child]:border-b-0");
  expect(sheet).toHaveClass("[&>:last-child]:border-b-0");
});

it("sets eyebrow, greeting, date and title close together as one letterhead", () => {
  render(<TestWorkspaceHome />);
  const greeting = document.getElementById("today-greeting")!;
  expect(greeting).toHaveClass("mt-3");
  const title = screen.getByRole("heading", { level: 1, name: "Today" });
  expect(title).toHaveClass("mt-1");
  expect(title).not.toHaveClass("mt-4");
});
