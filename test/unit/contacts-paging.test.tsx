import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
import TagManagerPage from "@/app/(dashboard)/dashboard/settings/tags/page";
import type * as Hook from "@/hooks/use-contact-pages";

const state = vi.hoisted(() => ({
  params: "",
  tags: { tags: [{ name: "Buyer", count: 37 }], complete: true } as unknown,
  // What the stand-in for the paged list returns.
  list: { results: [] as unknown[], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false },
  calls: [] as Record<string, unknown>[],
  // The real hook's view of the server.
  paged: { results: [] as unknown[], status: "CanLoadMore", loadMore: vi.fn() } as { results: unknown[]; status: string; loadMore: ReturnType<typeof vi.fn> },
  pagedArgs: [] as unknown[],
  authenticated: true,
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.params),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/dashboard/contact-details", () => ({ ContactDetails: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: state.authenticated }),
  usePaginatedQuery: (_ref: unknown, args: unknown) => {
    state.pagedArgs.push(args);
    return state.paged;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tags:list") return state.tags;
    return undefined;
  },
}));
// The screen tests stand in for the hook; the hook's own tests below use the real one.
const realHook = vi.hoisted(() => ({ use: false }));
vi.mock("@/hooks/use-contact-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof Hook>();
  return {
    useContactPages: (args: Parameters<typeof actual.useContactPages>[0]) => {
      if (realHook.use) return actual.useContactPages(args);
      state.calls.push(args);
      return state.list;
    },
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  state.params = "";
  state.tags = { tags: [{ name: "Buyer", count: 37 }], complete: true };
  state.list = { results: [], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false };
  state.calls = [];
  state.paged = paged([], "CanLoadMore");
  state.pagedArgs = [];
  state.authenticated = true;
  realHook.use = false;
});

/** The server's side of the paged list: asking for more makes it busy until the test says the page came back. */
function paged(results: unknown[], status: string) {
  const value = { results, status, loadMore: vi.fn(() => { value.status = "LoadingMore"; }) };
  return value;
}
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ _id: `c${i}`, _creationTime: i, primaryName: `Person ${i + 1}` }));
const heading = () => screen.getByRole("heading", { name: "Contacts" }).parentElement!;
const index = () => within(screen.getByRole("complementary", { name: "Contact index" }));

describe("the Contacts list counts and pages truthfully", () => {
  it("gives exact numbers once everyone has been looked through", () => {
    state.list = { ...state.list, results: people(214) };
    render(<ContactWorkspace />);
    expect(heading()).toHaveTextContent("214 contacts");
    expect(index().getByText("1–25 of 214")).toBeInTheDocument();
    expect(screen.queryByText(/Showing the first 500/)).not.toBeInTheDocument();
  });

  it("says more than 2,000 when it stopped there with more to come", () => {
    state.list = { results: people(2001), status: "CanLoadMore", exhausted: false, overCeiling: true, stillLooking: false };
    render(<ContactWorkspace />);
    expect(heading()).toHaveTextContent("More than 2,000 contacts");
    expect(index().getByText("1–25 of more than 2,000")).toBeInTheDocument();
    expect(index().getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("says how many were found so far for a filter that stopped short of everyone", () => {
    state.params = "tag=Buyer";
    state.list = { results: people(30), status: "CanLoadMore", exhausted: false, overCeiling: true, stillLooking: false };
    render(<ContactWorkspace />);
    expect(heading()).toHaveTextContent("30 found so far");
    expect(index().getByText("1–25 of 30 found so far")).toBeInTheDocument();
  });

  it("keeps looking before it ever says nobody matches", () => {
    state.params = "search=zelda";
    state.list = { results: [], status: "LoadingMore", exhausted: false, overCeiling: false, stillLooking: true };
    render(<ContactWorkspace />);
    expect(index().getByRole("status")).toHaveTextContent("Still looking through your contacts…");
    expect(screen.queryByText("Nobody matches that search or filter.")).not.toBeInTheDocument();
    expect(heading()).not.toHaveTextContent(/contacts?$|found so far/);
    cleanup();

    state.list = { results: [], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false };
    render(<ContactWorkspace />);
    expect(screen.getByText("Nobody matches that search or filter.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear search and filters" })).toBeInTheDocument();
  });

  it("asks for the next page when Next goes past what is loaded, and says it is loading", () => {
    state.list = { results: people(25), status: "CanLoadMore", exhausted: false, overCeiling: true, stillLooking: false };
    const { rerender } = render(<ContactWorkspace />);
    expect(state.calls.at(-1)).toMatchObject({ needed: 25 });
    fireEvent.click(index().getByRole("button", { name: "Next" }));
    expect(state.calls.at(-1)).toMatchObject({ needed: 50 });
    state.list = { ...state.list, status: "LoadingMore", overCeiling: false, stillLooking: true };
    rerender(<ContactWorkspace />);
    expect(index().getByRole("status")).toHaveTextContent("Loading more contacts…");
  });

  it("sends the sort, its direction and the unsubscribed filter to the server", () => {
    render(<ContactWorkspace />);
    expect(state.calls.at(-1)).toMatchObject({ sort: "name", descending: false, unsubscribedOnly: false });
    fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value: "createdAt" } });
    fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
    fireEvent.change(screen.getByLabelText("Email status"), { target: { value: "unsubscribed" } });
    expect(state.calls.at(-1)).toMatchObject({ sort: "createdAt", descending: true, unsubscribedOnly: true });
  });

  it("loads enough for the page in the link (page numbers count from 0, so ?page=3 is the fourth page)", () => {
    state.params = "page=3";
    state.list = { results: [], status: "LoadingMore", exhausted: false, overCeiling: false, stillLooking: true };
    render(<ContactWorkspace />);
    expect(state.calls.at(-1)).toMatchObject({ needed: 100 });
  });

  it("shows tag numbers only when they are complete", () => {
    render(<ContactWorkspace />);
    expect(within(screen.getByLabelText("Contact tag")).getByRole("option", { name: "Buyer (37)" })).toBeInTheDocument();
    cleanup();
    state.tags = { tags: [{ name: "Buyer", count: 37 }], complete: false };
    render(<ContactWorkspace />);
    expect(within(screen.getByLabelText("Contact tag")).getByRole("option", { name: "Buyer" })).toBeInTheDocument();
  });
});

describe("the paging hook", () => {
  /** Uses the real hook with a fixed sort, so its requests to the server can be read. */
  async function probe(sort: { sort: "name" | "createdAt"; descending: boolean; unsubscribedOnly: boolean }) {
    realHook.use = true;
    const { useContactPages } = await import("@/hooks/use-contact-pages");
    return function Probe({ needed, search = "" }: { needed: number; search?: string }) {
      useContactPages({ ...sort, search, needed });
      return null;
    };
  }

  it("loads in the background up to 2,000 contacts, asks the server for the sort and filters, and waits while signed out", async () => {
    const Probe = await probe({ sort: "createdAt", descending: true, unsubscribedOnly: true });
    state.paged = paged(people(500), "CanLoadMore");
    render(<Probe needed={25} />);
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "createdAt", descending: true, unsubscribedOnly: true });
    expect(state.paged.loadMore).toHaveBeenCalledWith(500);
    cleanup();

    state.authenticated = false;
    state.pagedArgs = [];
    render(<Probe needed={25} />);
    expect(state.pagedArgs.at(-1)).toBe("skip");
  });

  it("asks for more when the page shown needs more than has come back", async () => {
    const Probe = await probe({ sort: "name", descending: false, unsubscribedOnly: false });
    // 25 matches per page of 500: the background loading stops after 2,000 looked through (four more pages).
    state.paged = paged(people(25), "CanLoadMore");
    const { rerender } = render(<Probe needed={25} />);
    for (let i = 0; i < 6; i++) {
      state.paged.status = "CanLoadMore";
      rerender(<Probe needed={25} />);
    }
    expect(state.paged.loadMore).toHaveBeenCalledTimes(4);
    expect(state.paged.status).toBe("CanLoadMore");
    // Next to a page beyond what came back: it asks once more.
    rerender(<Probe needed={50} />);
    expect(state.paged.loadMore).toHaveBeenCalledTimes(5);
  });

  it("sends the search 300 ms after the last keystroke", async () => {
    vi.useFakeTimers();
    const Probe = await probe({ sort: "name", descending: false, unsubscribedOnly: false });
    state.paged = paged([], "Exhausted");
    const { rerender } = render(<Probe needed={25} search="" />);
    rerender(<Probe needed={25} search="zel" />);
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false });
    act(() => { vi.advanceTimersByTime(300); });
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, search: "zel" });
  });
});

describe("Settings → Tags", () => {
  it("says the counts are exact, or at least, with a note past 4,000 contacts", () => {
    render(<TagManagerPage />);
    expect(screen.getByText("37 contacts")).toBeInTheDocument();
    expect(screen.queryByText(/more than 4,000 contacts/)).not.toBeInTheDocument();
    cleanup();
    state.tags = { tags: [{ name: "Buyer", count: 37 }], complete: false };
    render(<TagManagerPage />);
    expect(screen.getByText("At least 37 contacts")).toBeInTheDocument();
    expect(
      screen.getByText(
        "You have more than 4,000 contacts, so these counts stop at the first 4,000 by name. A tag used only further down is not listed here.",
      ),
    ).toBeInTheDocument();
  });
});
