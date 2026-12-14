import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";
import type * as Readiness from "@/lib/feature-readiness";

/**
 * Today with Deals on: a fifth card under "Your workspace" leads to Deals, and "Due this week" comes before "Getting set
 * up". With Deals off, the four cards are exactly as they were.
 */

const state = vi.hoisted(() => ({ on: true }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof Readiness>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "transactions" ? state.on : real.featureOn(key)) };
});
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list" || name === "properties:list") return [];
    // Not set up yet, so "Getting set up" shows.
    if (name === "contacts:setupProgress") return { hasContacts: false, hasTagged: false };
    return undefined;
  },
}));

beforeEach(() => void (state.on = true));
afterEach(cleanup);

const FOUR = [
  ["Properties", "/dashboard/properties"],
  ["Contacts & households", "/dashboard/contacts"],
  ["Import contacts", "/dashboard/contacts/import"],
  ["Follow-up tasks", "/dashboard/tasks"],
];
const cards = () =>
  within(screen.getByRole("region", { name: "Your workspace" }))
    .getAllByRole("link")
    .map((link) => [link.querySelector("h3")?.textContent, link.getAttribute("href")]);

it("with Deals on, a fifth card leads to Deals and says what is there; it spans the row, so the grid has no gap", () => {
  render(<TestWorkspaceHome />);
  expect(cards()).toEqual([...FOUR, ["Deals", "/dashboard/transactions"]]);
  const deals = screen.getByRole("link", { name: /^Deals/ });
  expect(deals).toHaveTextContent("Each sale under contract: its checklist, dates, documents and the people on it.");
  expect(deals.parentElement).toHaveClass("sm:col-span-2");
});

it("with Deals off, the four cards are exactly as they were, none spanning the row", () => {
  state.on = false;
  render(<TestWorkspaceHome />);
  expect(cards()).toEqual(FOUR);
  expect(screen.queryByRole("link", { name: /^Deals/ })).not.toBeInTheDocument();
  for (const link of within(screen.getByRole("region", { name: "Your workspace" })).getAllByRole("link")) {
    expect(link.parentElement).not.toHaveClass("sm:col-span-2");
  }
});

// "To get back to" stays just above "Due this week" (today-follow-ups.test), so it moves up with it.
it("'Due this week' comes before 'Getting set up', with Deals on or off", () => {
  for (const on of [true, false]) {
    state.on = on;
    const view = render(<TestWorkspaceHome />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings.indexOf("Due this week")).toBeGreaterThanOrEqual(0);
    expect(headings.indexOf("Due this week")).toBeLessThan(headings.indexOf("Getting set up"));
    view.unmount();
  }
});
