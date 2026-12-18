import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";

/**
 * Today's greeting and date, above the title: "Good morning" (afternoon, evening) with ", {first name}" only when the
 * name is known, then "{Weekday}, {Month} {day}" from the agent's own clock. Set only in the browser after it starts,
 * in a slot of fixed height, so nothing moves; neither is a heading, and "Today" stays the page's only h1.
 */
const state = vi.hoisted(() => ({ me: { role: "owner", name: "Sam Lee" } as Record<string, unknown> | undefined }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return state.me;
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list" || name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: true };
    return undefined;
  },
}));

beforeEach(() => {
  state.me = { role: "owner", name: "Sam Lee" };
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const at = (hour: number) => vi.setSystemTime(new Date(2026, 11, 18, hour, 5));
const slot = () => document.getElementById("today-greeting")!;

it.each([
  [9, "Good morning, Sam"],
  [14, "Good afternoon, Sam"],
  [19, "Good evening, Sam"],
])("at %i o'clock says %s, then the date", (hour, greeting) => {
  at(hour);
  render(<TestWorkspaceHome />);
  const lines = [...slot().children].map((line) => line.textContent);
  // 18 December 2026 is a Friday.
  expect(lines).toEqual([greeting, "Friday, December 18"]);
});

it.each([
  ["no name", { role: "owner" }],
  ["an empty name", { role: "owner", name: "" }],
  ["a name of spaces", { role: "owner", name: "   " }],
  ["the person not loaded yet", undefined],
])("with %s, the greeting has no comma and no blank", (_case, me) => {
  at(9);
  state.me = me;
  render(<TestWorkspaceHome />);
  expect(slot().children[0].textContent).toBe("Good morning");
  expect(slot().textContent).not.toMatch(/undefined|null|,\s*$/);
});

it("sits between the eyebrow and the title; neither line is a heading, and Today is the only h1", () => {
  at(9);
  render(<TestWorkspaceHome />);
  const title = screen.getByRole("heading", { level: 1 });
  expect(title).toHaveTextContent("Today");
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  const header = title.closest("header")!;
  expect(within(header).getByText("At a glance").compareDocumentPosition(slot()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(slot().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(slot().closest("h1, h2, h3, h4, h5, h6")).toBeNull();
  expect(within(slot()).queryAllByRole("heading")).toEqual([]);
  expect(slot().children[0]).toHaveClass("text-display-md");
});

it("is empty on the server and keeps its height, so nothing moves when the browser fills it in", () => {
  at(9);
  const html = renderToString(<TestWorkspaceHome />);
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const empty = holder.querySelector("#today-greeting")!;
  expect(empty).not.toBeNull();
  expect(empty.textContent).toBe("");
  for (const line of empty.children) expect(line).toHaveClass("block", "h-8");
  expect(empty.children).toHaveLength(2);
  render(<TestWorkspaceHome />);
  for (const line of slot().children) expect(line).toHaveClass("block", "h-8");
});
