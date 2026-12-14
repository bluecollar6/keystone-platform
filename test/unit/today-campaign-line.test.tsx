import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";
import type * as Readiness from "@/lib/feature-readiness";

/**
 * Today, for a workspace with no campaign yet: one quiet line pointing to Campaigns, for someone who can make one, and
 * only where Campaigns is switched on. Gone once a campaign exists; never shown while the list is still loading.
 */

const LINE = /Send follow-up emails automatically/;
const state = vi.hoisted(() => ({
  campaigns: undefined as unknown,
  role: "owner",
  on: true,
  asked: [] as unknown[],
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: state.role === "owner" ? "owner" : "someone" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
// Today asks for the deals' dates once Deals is switched on: none here, so switching it on changes nothing in these tests.
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof Readiness>();
  return {
    ...real,
    featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "campaigns" ? state.on : real.featureOn(key)),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "campaigns:list") {
      if (args === "skip") return undefined;
      state.asked.push(args);
      return state.campaigns;
    }
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list" || name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: true };
    return undefined;
  },
}));

beforeEach(() => {
  Object.assign(state, { campaigns: undefined, role: "owner", on: true, asked: [] });
});
afterEach(cleanup);

it("with no campaign yet, one line under the page's sentence links to making the first one", () => {
  state.campaigns = [];
  render(<TestWorkspaceHome />);
  const line = screen.getByText(LINE);
  expect(line.textContent).toBe("Send follow-up emails automatically: set up a campaign.");
  expect(screen.getByRole("link", { name: "set up a campaign" })).toHaveAttribute("href", "/dashboard/campaigns/new");
  // In the page's header, right under its sentence.
  expect(line.closest("header")).toHaveTextContent("What needs you first, then the rest of your workspace.");
});

it("is gone once a campaign exists", () => {
  state.campaigns = [{ _id: "c1", name: "New buyers" }];
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
});

it("is not shown while the list is still loading, so it never flashes", () => {
  state.campaigns = undefined;
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
});

it("is not shown to a look-only member, who cannot make a campaign, and their list is not read for it", () => {
  Object.assign(state, { campaigns: [], role: "assistant" });
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
  expect(state.asked).toEqual([]);
});

it("is shown to an editor, who can make one", () => {
  Object.assign(state, { campaigns: [], role: "agent" });
  render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE)).toBeInTheDocument();
});

it("with Campaigns switched off: no line, and the list is never read", () => {
  Object.assign(state, { campaigns: [], on: false });
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
  expect(state.asked).toEqual([]);
});
