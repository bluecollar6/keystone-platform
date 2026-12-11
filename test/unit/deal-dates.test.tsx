import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import DealsPage from "@/app/(dashboard)/dashboard/transactions/page";
import { DealDates } from "@/components/dashboard/deal-dates";

type Stretch = { from?: string; to: string };
type Items = { results: unknown[]; status: string };
type Closings = { closings: unknown[]; more: boolean } | undefined;
const state = vi.hoisted(() => ({
  items: (_: Stretch): Items => ({ results: [], status: "Exhausted" }),
  closings: (_: Stretch): Closings => ({ closings: [], more: false }),
  loads: [] as string[],
  asked: [] as Stretch[],
  role: "owner",
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: (ref: Parameters<typeof getFunctionName>[0], args: Stretch | "skip") => {
    if (args === "skip" || getFunctionName(ref) !== "transactions:openItemDates") return { results: [], status: "Exhausted", loadMore: () => {} };
    state.asked.push(args);
    return { ...state.items(args), loadMore: () => state.loads.push(args.to) };
  },
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: Stretch | "skip") =>
    args !== "skip" && getFunctionName(ref) === "transactions:openClosings" ? state.closings(args) : undefined,
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    return undefined;
  },
}));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Evening on the agent's clock: already the 11th in UTC when they are behind it.
  vi.setSystemTime(new Date(2026, 11, 10, 22, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.assign(state, { items: () => ({ results: [], status: "Exhausted" }), closings: () => ({ closings: [], more: false }), loads: [], asked: [], role: "owner" });
});

const item = (title: string, day: string) => ({ _id: title, title, day, transactionId: "t1", propertyAddress: "1 Palm St", contactName: "Dana" });
const closing = (day: string, transactionId = "t2") => ({ transactionId, day, propertyAddress: "2 Bay Rd", contactName: "Lee" });
const late = (stretch: Stretch) => stretch.from === undefined;
const show = () => render(<DealDates today="2026-12-10" />);
const days = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

describe("the dates of every open deal", () => {
  it("lists a month day by day, closings with items, each with its deal, and says which are late", () => {
    state.items = (stretch) => ({ status: "Exhausted", results: late(stretch) ? [] : [item("Order inspection", "2026-12-04"), item("Open escrow", "2026-12-10"), item("Walkthrough", "2026-12-20")] });
    state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [] : [closing("2026-12-20"), closing("2026-12-09", "t3")] });
    show();
    expect(days()).toEqual(["Fri, Dec 4", "Wed, Dec 9", "Thu, Dec 10 (today)", "Sun, Dec 20"]);
    const on = (label: string) => within(screen.getByRole("region", { name: label }));
    expect(on("Fri, Dec 4").getByText("Late: was due Dec 4, 2026 (6 days ago)")).toBeInTheDocument();
    expect(on("Wed, Dec 9").getByText("The closing date, Dec 9, 2026, has passed")).toBeInTheDocument();
    // Today is not late, in the evening either.
    expect(on("Thu, Dec 10 (today)").getByRole("listitem")).toHaveTextContent(/^Open escrow1 Palm St · Dana$/);
    const last = on("Sun, Dec 20").getAllByRole("listitem");
    expect(last.map((row) => row.textContent)).toEqual(["Closing2 Bay Rd · Lee", "Walkthrough1 Palm St · Dana"]);
    expect(within(last[0]).getByRole("link", { name: "2 Bay Rd" })).toHaveAttribute("href", "/dashboard/transactions/t2");
    expect(screen.getByText(/Only dates entered on a deal are here: an item with no date is not\./)).toBeInTheDocument();
    expect(screen.queryByText("Late from earlier months")).toBeNull();
    expect(screen.queryByRole("button", { name: /Show more/ })).toBeNull();
  });

  it("asks for a month by its first and last day, and for the late ones up to the day before this month", () => {
    show();
    expect(state.asked).toEqual(expect.arrayContaining([{ to: "2026-11-30" }, { from: "2026-12-01", to: "2026-12-31" }]));
    state.asked = [];
    fireEvent.click(screen.getByRole("button", { name: "Month after" }));
    fireEvent.click(screen.getByRole("button", { name: "Month after" }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("February 2027");
    expect(state.asked).toEqual(expect.arrayContaining([{ from: "2027-02-01", to: "2027-02-28" }]));
    // The late ones belong above this month only.
    expect(state.asked.some(late)).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "This month" }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("December 2026");
    fireEvent.click(screen.getByRole("button", { name: "Month before" }));
    expect(state.asked).toEqual(expect.arrayContaining([{ from: "2026-11-01", to: "2026-11-30" }]));
  });

  it("says there are none only once everything was read, and keeps late ones of earlier months above", () => {
    show();
    expect(screen.getByRole("status")).toHaveTextContent("No open dates in December 2026.");
    expect(screen.getByRole("status")).toHaveTextContent("Add dates on a deal’s page: its closing date, and a date on any checklist item.");
    cleanup();
    for (const [items, closings] of [
      ["LoadingFirstPage", { closings: [], more: false }],
      ["LoadingMore", { closings: [], more: false }],
      ["CanLoadMore", { closings: [], more: false }],
      ["Exhausted", undefined],
    ] as const) {
      state.items = () => ({ status: items, results: [] });
      state.closings = () => closings as Closings;
      show();
      expect(screen.queryByText(/No open dates/)).toBeNull();
      cleanup();
    }
    state.items = (stretch) => ({ status: "Exhausted", results: late(stretch) ? [item("Newer", "2026-11-30"), item("Older", "2026-10-01")] : [] });
    state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [closing("2026-11-02")] : [] });
    show();
    const rows = within(screen.getByRole("region", { name: "Late from earlier months" })).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("p")!.textContent)).toEqual(["Newer", "Closing", "Older"]);
    expect(rows[0]).toHaveTextContent("Late: was due Nov 30, 2026 (10 days ago)");
    expect(screen.getByText("No open dates in December 2026.")).toBeInTheDocument();
  });

  it("shows no closing past the last day the items have come to, and says where more may be", async () => {
    const many = Array.from({ length: 25 }, (_, n) => ({ ...item("Call", "2026-12-12"), _id: `i${n}` }));
    state.items = (stretch) => (late(stretch) ? { status: "Exhausted", results: [] } : { status: "CanLoadMore", results: many });
    state.closings = (stretch) => ({ more: true, closings: late(stretch) ? [] : [closing("2026-12-11"), closing("2026-12-20", "t3")] });
    show();
    expect(days()).toEqual(["Fri, Dec 11", "Sat, Dec 12"]);
    expect(screen.getByText("There may be more on Dec 12, 2026 and after it.")).toBeInTheDocument();
    expect(screen.getAllByText("There are more closing dates than fit here. Every open deal is under Open, above.").length).toBeGreaterThan(0);
    expect(state.loads).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Show more dates" }));
    await waitFor(() => expect(state.loads).toContain("2026-12-31"));
  });

  it("goes on by itself past pages with nothing to show, though not without end", async () => {
    state.items = (stretch) => ({ status: late(stretch) ? "CanLoadMore" : "Exhausted", results: [] });
    show();
    const more = await screen.findByRole("button", { name: "Show more late dates" });
    expect(state.loads).toEqual(Array(8).fill("2026-11-30"));
    expect(screen.getByText("None found yet, and not every date has been looked through.")).toBeInTheDocument();
    fireEvent.click(more);
    await waitFor(() => expect(state.loads).toHaveLength(16));
  });

  it("is a choice on the Deals page, without the search, also for someone who may only look", () => {
    state.role = "assistant";
    state.items = (stretch) => ({ status: "Exhausted", results: late(stretch) ? [] : [item("Open escrow", "2026-12-12")] });
    render(<DealsPage />);
    fireEvent.click(within(screen.getByRole("group", { name: "What to show" })).getByRole("button", { name: "Dates" }));
    expect(screen.getByText("Open escrow")).toBeInTheDocument();
    expect(screen.getByLabelText("Search by address or client").closest(".hidden")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "No open deals" })).toBeNull();
  });
});
