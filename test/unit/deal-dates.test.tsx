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
  /** What follows the "?" of the Deals page's address, and what it was replaced with. */
  address: "",
  replaced: [] as string[],
  listeners: new Set<() => void>(),
}));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listen = (heard: () => void) => {
    state.listeners.add(heard);
    return () => void state.listeners.delete(heard);
  };
  return {
    useRouter: () => ({
      push: vi.fn(),
      replace: (to: string) => {
        state.replaced.push(to);
        state.address = to.split("?")[1] ?? "";
        state.listeners.forEach((heard) => heard());
      },
    }),
    usePathname: () => "/dashboard/transactions",
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(listen, () => state.address)),
  };
});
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
  Object.assign(state, { items: () => ({ results: [], status: "Exhausted" }), closings: () => ({ closings: [], more: false }), loads: [], asked: [], role: "owner", address: "", replaced: [] });
});

const item = (title: string, day: string) => ({ _id: title, itemId: title.toLowerCase().replace(/ /g, "-"), title, day, transactionId: "t1", propertyAddress: "1 Palm St", contactName: "Dana" });
const closing = (day: string, transactionId = "t2") => ({ transactionId, day, propertyAddress: "2 Bay Rd", contactName: "Lee" });
const late = (stretch: Stretch) => stretch.from === undefined;
const show = () => render(<DealDates today="2026-12-10" />);
const days = () => screen.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
const months = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

describe("the dates of every open deal", () => {
  it("lists what is coming up under each month and day, late ones first, each linking to its own line on the deal", () => {
    state.items = (stretch) => ({
      status: "Exhausted",
      results: late(stretch) ? [item("Order inspection", "2026-12-04")] : [item("Open escrow", "2026-12-10"), item("Walkthrough", "2026-12-20"), item("Order appraisal", "2027-01-04")],
    });
    state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [closing("2026-12-09", "t3")] : [closing("2026-12-20")] });
    show();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Coming up");
    // Nothing is behind a month to step to.
    expect(screen.queryByRole("button", { name: /Month/ })).toBeNull();
    expect(months()).toEqual(["Late", "December 2026", "January 2027"]);
    expect(days()).toEqual(["Thu, Dec 10 (today)", "Sun, Dec 20", "Mon, Jan 4, 2027"]);
    const lateRows = within(screen.getByRole("region", { name: "Late" })).getAllByRole("listitem");
    expect(lateRows.map((row) => row.querySelector("p")!.textContent)).toEqual(["Closing", "Order inspection"]);
    expect(lateRows[0]).toHaveTextContent("The closing date, Dec 9, 2026, has passed");
    expect(lateRows[1]).toHaveTextContent("Late: was due Dec 4, 2026 (6 days ago)");
    const on = (label: string) => within(screen.getByRole("region", { name: label }));
    // Today is not late, in the evening either.
    expect(on("Thu, Dec 10 (today)").getByRole("listitem")).toHaveTextContent(/^Open escrow1 Palm St · Dana$/);
    const last = on("Sun, Dec 20").getAllByRole("listitem");
    expect(last.map((row) => row.textContent)).toEqual(["Closing2 Bay Rd · Lee", "Walkthrough1 Palm St · Dana"]);
    expect(within(last[0]).getByRole("link", { name: "2 Bay Rd" })).toHaveAttribute("href", "/dashboard/transactions/t2#deal-closing");
    expect(within(last[1]).getByRole("link", { name: "1 Palm St" })).toHaveAttribute("href", "/dashboard/transactions/t1#deal-item-walkthrough");
    expect(screen.getByRole("region", { name: "January 2027" })).toHaveTextContent("Order appraisal");
    expect(screen.getByText(/Only dates entered on a deal are here: an item with no date is not\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Show more/ })).toBeNull();
  });

  it("flags a date that comes after its deal's closing date", () => {
    state.items = (stretch) => ({
      status: "Exhausted",
      results: late(stretch) ? [] : [{ ...item("Order survey", "2027-01-20"), afterClosing: true }, item("Open escrow", "2027-01-21")],
    });
    show();
    const [after, plain] = screen.getAllByRole("listitem").filter((row) => /Order survey|Open escrow/.test(row.textContent ?? ""));
    expect(within(after).getByText("After this deal's closing date")).toBeInTheDocument();
    expect(within(plain).queryByText(/closing date/)).toBeNull();
  });

  it("asks for the late ones up to yesterday, and for everything from today on", () => {
    show();
    expect(state.asked).toEqual(expect.arrayContaining([{ to: "2026-12-09" }, { from: "2026-12-10", to: "2100-12-31" }]));
    expect(state.asked.every((stretch) => stretch.to === "2026-12-09" || stretch.from === "2026-12-10")).toBe(true);
  });

  it("says there are none only once everything was read, and keeps late ones of earlier months above", () => {
    show();
    expect(screen.getByRole("status")).toHaveTextContent("No dates coming up.");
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
      expect(screen.queryByText(/No dates coming up/)).toBeNull();
      // Nor a heading for late ones that may turn out not to be there.
      expect(screen.queryByRole("heading", { name: "Late" })).toBeNull();
      cleanup();
    }
    state.items = (stretch) => ({ status: "Exhausted", results: late(stretch) ? [item("Newer", "2026-11-30"), item("Older", "2026-10-01")] : [] });
    state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [closing("2026-11-02")] : [] });
    show();
    const rows = within(screen.getByRole("region", { name: "Late" })).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("p")!.textContent)).toEqual(["Newer", "Closing", "Older"]);
    expect(rows[0]).toHaveTextContent("Late: was due Nov 30, 2026 (10 days ago)");
    expect(screen.getByText("No dates coming up.")).toBeInTheDocument();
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
    await waitFor(() => expect(state.loads).toContain("2100-12-31"));
  });

  it("goes on by itself past pages with nothing to show, though not without end", async () => {
    state.items = (stretch) => ({ status: late(stretch) ? "CanLoadMore" : "Exhausted", results: [] });
    show();
    const more = await screen.findByRole("button", { name: "Show more late dates" });
    expect(state.loads).toEqual(Array(8).fill("2026-12-09"));
    expect(screen.getByText("No late dates found yet. Not every checklist date has been looked through.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Late" })).toBeNull();
    fireEvent.click(more);
    await waitFor(() => expect(state.loads).toHaveLength(16));
    cleanup();
    // A late closing already known is shown, and not called "none".
    state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [closing("2026-11-02")] : [] });
    show();
    expect(await screen.findByText("The closing date, Nov 2, 2026, has passed")).toBeInTheDocument();
    expect(screen.getByText("Not every checklist date has been looked through.")).toBeInTheDocument();
  });

  describe("pressed to go on, it keeps what was on the screen, and the keyboard's place", () => {
    const button = (name: string) => screen.getByRole("button", { name });
    /** Press, and look at once, while the read hangs, and when it is over. */
    const press = (name: string) => {
      button(name).focus();
      fireEvent.click(button(name));
    };
    const known = "The closing date, Nov 2, 2026, has passed";

    it("with a late closing already shown", async () => {
      const read = (status: string, results: unknown[] = []) => {
        state.items = (stretch) => (late(stretch) ? { status, results } : { status: "Exhausted", results: [] });
      };
      read("CanLoadMore");
      state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [closing("2026-11-02")] : [] });
      const { rerender } = show();
      const again = () => rerender(<DealDates today="2026-12-10" />);
      await screen.findByText(known);
      press("Show more late dates");
      const looking = () => {
        expect(screen.getByRole("heading", { name: "Late" })).toBeInTheDocument();
        expect(screen.getByText(known)).toBeInTheDocument();
        expect(screen.getByText("Looking for more dates…")).toBeInTheDocument();
        expect(button("Show more late dates")).toHaveFocus();
        expect(button("Show more late dates")).toHaveAttribute("aria-disabled", "true");
      };
      looking();
      // A read that never ends leaves it so; and pressing again asks for nothing more.
      read("LoadingMore");
      again();
      looking();
      const loads = state.loads.length;
      fireEvent.click(button("Show more late dates"));
      await new Promise((done) => setTimeout(done, 20));
      expect(state.loads).toHaveLength(loads);
      // Items newer than the closing come in: it is not taken away for being older than they go.
      read("LoadingMore", [item("Call", "2026-11-20")]);
      again();
      looking();
      expect(screen.getByText("Call")).toBeInTheDocument();
      read("Exhausted", [item("Call", "2026-11-20")]);
      again();
      expect(screen.getByText(known)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Show more late dates" })).toBeNull();
      expect(screen.getByText("Every date has been looked through.")).toHaveFocus();
    });

    it("with nothing late found yet, or in the end", async () => {
      state.items = (stretch) => ({ status: late(stretch) ? "CanLoadMore" : "Exhausted", results: [] });
      const { rerender } = show();
      await screen.findByText(/^No late dates found yet/);
      press("Show more late dates");
      expect(screen.getByText("Looking for late dates…")).toBeInTheDocument();
      expect(button("Show more late dates")).toHaveFocus();
      expect(screen.queryByRole("heading", { name: "Late" })).toBeNull();
      state.items = () => ({ status: "Exhausted", results: [] });
      rerender(<DealDates today="2026-12-10" />);
      expect(screen.getByText("Every earlier date has been looked through. None is late.")).toHaveFocus();
    });

    it("coming up: its closings stay, and it is called empty only at the end", async () => {
      state.items = (stretch) => ({ status: late(stretch) ? "Exhausted" : "CanLoadMore", results: [] });
      state.closings = (stretch) => ({ more: false, closings: late(stretch) ? [] : [closing("2026-12-20")] });
      show();
      await screen.findByText("Sun, Dec 20");
      press("Show more dates");
      expect(days()).toEqual(["Sun, Dec 20"]);
      expect(button("Show more dates")).toHaveFocus();
      expect(screen.getByText("Looking for more dates…")).toBeInTheDocument();
      cleanup();
      state.closings = () => ({ more: false, closings: [] });
      const { rerender } = show();
      await screen.findByText("No dates found yet. Not every checklist date has been looked through.");
      press("Show more dates");
      expect(screen.queryByText(/No dates coming up/)).toBeNull();
      state.items = () => ({ status: "Exhausted", results: [] });
      rerender(<DealDates today="2026-12-10" />);
      expect(screen.getByText("No dates coming up.")).toBeInTheDocument();
    });
  });

  it("is a choice on the Deals page, without the search, also for someone who may only look", () => {
    state.role = "assistant";
    state.items = (stretch) => ({ status: "Exhausted", results: late(stretch) ? [] : [item("Open escrow", "2026-12-12")] });
    render(<DealsPage />);
    fireEvent.click(within(screen.getByRole("group", { name: "What to show" })).getByRole("button", { name: "Dates" }));
    expect(screen.getByText("Open escrow")).toBeInTheDocument();
    expect(screen.getByLabelText("Search by address or client").closest(".hidden")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "No open deals" })).toBeNull();
    // Kept in the address, so Back from a deal comes back to the dates.
    expect(state.replaced).toEqual(["/dashboard/transactions?view=dates"]);
    cleanup();
    state.address = "view=dates";
    render(<DealsPage />);
    expect(within(screen.getByRole("group", { name: "What to show" })).getByRole("button", { name: "Dates" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Open escrow")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "What to show" })).getByRole("button", { name: "Open" }));
    expect(state.replaced.at(-1)).toBe("/dashboard/transactions");
  });
});
