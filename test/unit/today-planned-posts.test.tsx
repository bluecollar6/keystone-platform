import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";
import { localToday } from "@/hooks/use-local-today";
import type * as Readiness from "@/lib/feature-readiness";

/**
 * Today, when a planned post is due today or late: one quiet line in the header, under the campaigns line, linking to
 * Planned posts. Late by Planned posts' own rule (a day before today, still to be put up). Only while Planned posts is
 * switched on; coming, undated and posted ones are not counted; never while loading.
 */

const LINE = /to put up today|is late|are late/;
const state = vi.hoisted(() => ({
  planned: undefined as unknown,
  campaigns: [] as unknown,
  on: true,
  asked: [] as unknown[],
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof Readiness>();
  return {
    ...real,
    featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "social" ? state.on : real.featureOn(key)),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "campaigns:list") return args === "skip" ? undefined : state.campaigns;
    if (name === "social:planned") {
      if (args === "skip") return undefined;
      state.asked.push(args);
      return state.planned;
    }
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list" || name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: true };
    return undefined;
  },
}));

/** A calendar day `days` from today, "YYYY-MM-DD", on this device's clock. */
const dayFrom = (days: number) => {
  const at = new Date();
  at.setHours(12, 0, 0, 0);
  at.setDate(at.getDate() + days);
  return localToday(at);
};
/** Noon on that day, on this device's clock. */
const noonOf = (day: string) => new Date(`${day}T12:00:00`).getTime();

let made = 0;
const post = (day: string | null, at: number | null = null) => ({
  _id: `p${++made}`,
  words: "Just listed",
  places: ["facebook"],
  day,
  at,
  property: null,
  sourceChanged: false,
  posted: null,
});
const planned = (toPost: unknown[], posted: unknown[] = []) => ({ toPost, posted, morePosted: false, full: false });

beforeEach(() => {
  Object.assign(state, { planned: undefined, campaigns: [], on: true, asked: [] });
});
afterEach(cleanup);

it("one post due today: one line in the header, after the campaigns line, linking to Planned posts", () => {
  state.planned = planned([post(dayFrom(0))]);
  render(<TestWorkspaceHome />);
  const line = screen.getByText(LINE);
  expect(line.textContent).toBe("1 post to put up today: Planned posts.");
  expect(screen.getByRole("link", { name: "Planned posts" })).toHaveAttribute("href", "/dashboard/social");
  expect(line.closest("header")).not.toBeNull();
  const campaigns = screen.getByText(/Send follow-up emails automatically/);
  expect(campaigns.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(line.className).toBe(campaigns.className);
});

it("two due today say posts", () => {
  state.planned = planned([post(dayFrom(0)), post(dayFrom(0))]);
  render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE).textContent).toBe("2 posts to put up today: Planned posts.");
});

it("one that has only a time counts on this device's day, as on Planned posts", () => {
  state.planned = planned([post(null, noonOf(dayFrom(0))), post(null, noonOf(dayFrom(-1))), post(null, noonOf(dayFrom(1)))]);
  render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE).textContent).toBe("1 post is late and 1 to put up today: Planned posts.");
});

it("coming, undated and already-posted ones are not counted: with none late or due today there is no line", () => {
  const postedToday = { ...post(dayFrom(0)), posted: { day: dayFrom(0), at: null, byYou: true } };
  // Put up, it is never late, whatever day it was planned for.
  const postedLate = { ...post(dayFrom(-3)), posted: { day: dayFrom(-1), at: null, byYou: true } };
  state.planned = planned([post(dayFrom(1)), post(null)], [postedToday, postedLate]);
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
  expect(screen.queryByRole("link", { name: "Planned posts" })).toBeNull();
});

it("is not shown while the posts are still loading, so it never flashes", () => {
  state.planned = undefined;
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
});

it("with Planned posts switched off there is no line, and the posts are not read for it", () => {
  Object.assign(state, { on: false, planned: planned([post(dayFrom(0))]) });
  render(<TestWorkspaceHome />);
  expect(screen.queryByText(LINE)).toBeNull();
  expect(state.asked).toEqual([]);
});

it("late ones are counted, in their own words, by Planned posts' rule: a day before today, still to be put up", () => {
  state.planned = planned([post(dayFrom(-1))]);
  const view = render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE).textContent).toBe("1 post is late: Planned posts.");
  expect(screen.getByRole("link", { name: "Planned posts" })).toHaveAttribute("href", "/dashboard/social");
  view.unmount();
  state.planned = planned([post(dayFrom(-1)), post(dayFrom(-9)), post(null)]);
  render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE).textContent).toBe("2 posts are late: Planned posts.");
});

it("late and due today together make one line", () => {
  state.planned = planned([post(dayFrom(-1)), post(dayFrom(0)), post(dayFrom(0))]);
  const view = render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE).textContent).toBe("1 post is late and 2 to put up today: Planned posts.");
  view.unmount();
  state.planned = planned([post(dayFrom(-1)), post(dayFrom(-2)), post(dayFrom(0))]);
  render(<TestWorkspaceHome />);
  expect(screen.getByText(LINE).textContent).toBe("2 posts are late and 1 to put up today: Planned posts.");
  expect(screen.getAllByText(LINE)).toHaveLength(1);
});
