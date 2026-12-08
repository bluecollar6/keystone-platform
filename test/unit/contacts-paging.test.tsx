import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
import TagManagerPage from "@/app/(dashboard)/dashboard/settings/tags/page";
import type * as Hook from "@/hooks/use-contact-pages";
import { contactSearchText } from "../../convex/lib/contactPaging";

const state = vi.hoisted(() => ({
  params: "",
  tags: { tags: [{ name: "Buyer", count: 37 }], complete: true } as unknown,
  // What the stand-in for the paged list returns.
  list: { results: [] as unknown[], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false },
  calls: [] as Record<string, unknown>[],
  // The real hook's view of the server.
  paged: { results: [] as unknown[], status: "CanLoadMore", loadMore: vi.fn() } as { results: unknown[]; status: string; loadMore: ReturnType<typeof vi.fn> },
  pagedArgs: [] as unknown[],
  // When set, the stand-in server answers by the arguments (as Convex does: new arguments start from the first page).
  serve: null as null | ((args: Record<string, unknown>) => { results: unknown[]; status: string; loadMore: ReturnType<typeof vi.fn> }),
  authenticated: true,
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.params),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/dashboard/contact-details", () => ({
  ContactDetails: ({ contactId }: { contactId: string }) => <p>Open contact: {contactId}</p>,
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: state.authenticated }),
  usePaginatedQuery: (_ref: unknown, args: unknown) => {
    state.pagedArgs.push(args);
    return state.serve && args !== "skip" ? state.serve(args as Record<string, unknown>) : state.paged;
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
      // Like the real hook: the search the rows were asked for, cut and trimmed, and no stale rows.
      return { search: contactSearchText(args.search), stale: false, staleEveryone: false, ...state.list };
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
  state.serve = null;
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

  it("puts commas in numbers past 999, and keeps Next off during the first load", () => {
    state.list = { ...state.list, results: people(2400) };
    render(<ContactWorkspace />);
    expect(heading()).toHaveTextContent("2,400 contacts");
    expect(index().getByText("1–25 of 2,400")).toBeInTheDocument();
    cleanup();

    state.list = { results: [], status: "LoadingFirstPage", exhausted: false, overCeiling: false, stillLooking: true };
    render(<ContactWorkspace />);
    expect(index().getByText("Loading contacts…")).toBeInTheDocument();
    expect(index().getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.queryByText("0 contacts")).not.toBeInTheDocument();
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
    return function Probe({ needed, search = "", order }: { needed: number; search?: string; order?: "name" | "createdAt" }) {
      useContactPages({ ...sort, ...(order ? { sort: order } : {}), search, needed });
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

  it("sends at most 200 characters of a search, typed or from a link", async () => {
    vi.useFakeTimers();
    const Probe = await probe({ sort: "name", descending: false, unsubscribedOnly: false });
    state.paged = paged([], "Exhausted");
    // From a link: the first request is already cut.
    const { rerender } = render(<Probe needed={25} search={"x".repeat(5000)} />);
    expect(state.pagedArgs[0]).toEqual({ sort: "name", descending: false, search: "x".repeat(200) });
    rerender(<Probe needed={25} search={"y".repeat(300)} />);
    act(() => { vi.advanceTimersByTime(300); });
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, search: "y".repeat(200) });
  });

  it("never cuts a long search through the middle of an emoji", async () => {
    const Probe = await probe({ sort: "name", descending: false, unsubscribedOnly: false });
    state.paged = paged([], "Exhausted");
    render(<Probe needed={25} search={`${"x".repeat(199)}😀y`} />);
    const sent = (state.pagedArgs[0] as { search: string }).search;
    expect(sent).toBe(`${"x".repeat(199)}😀`);
    expect(sent.isWellFormed()).toBe(true);
    expect(contactSearchText("😀".repeat(300))).toBe("😀".repeat(200));
  });

  it("starts counting again whenever the list starts again from its first page", async () => {
    const Probe = await probe({ sort: "name", descending: false, unsubscribedOnly: false });
    // Name order (A) has 500 contacts per page; Date added (B) is still on its way.
    let a = paged(people(500), "CanLoadMore");
    const b = paged([], "LoadingFirstPage");
    state.serve = (args) => (args.sort === "createdAt" ? b : a);
    const settle = (order?: "name" | "createdAt") => {
      for (let i = 0; i < 6; i++) {
        if (a.status === "LoadingMore") a.status = "CanLoadMore";
        rerender(<Probe needed={25} order={order} />);
      }
    };
    const { rerender } = render(<Probe needed={25} />);
    settle();
    expect(a.loadMore).toHaveBeenCalledTimes(4);

    // A, then B, then A again before B's first page came: Convex starts A from page 1, so the count starts again.
    rerender(<Probe needed={25} order="createdAt" />);
    a = paged([], "LoadingFirstPage");
    rerender(<Probe needed={25} />);
    a = paged(people(500), "CanLoadMore");
    settle();
    expect(a.loadMore).toHaveBeenCalledTimes(4);

    // Convex starting again by itself (an out-of-date cursor) with the same arguments: the same.
    a = paged([], "LoadingFirstPage");
    rerender(<Probe needed={25} />);
    a = paged(people(500), "CanLoadMore");
    settle();
    expect(a.loadMore).toHaveBeenCalledTimes(4);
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

describe("the Contacts list with the real paging hook", () => {
  const nobody = () => paged([], "Exhausted");

  it("opens from a link with a very long search without failing, and sends only 200 characters", () => {
    realHook.use = true;
    state.params = `search=${"x".repeat(5000)}`;
    state.serve = nobody;
    render(<ContactWorkspace />);
    expect(screen.getByText("Nobody matches that search or filter.")).toBeInTheDocument();
    expect(state.pagedArgs.at(-1)).toMatchObject({ search: "x".repeat(200) });
  });

  it("never says there are no contacts while clearing a search that found nobody", () => {
    realHook.use = true;
    state.params = "search=zzz";
    // The search finds nobody; everyone else is still on the way from the server.
    state.serve = (args) => (args.search ? nobody() : paged([], "LoadingFirstPage"));
    render(<ContactWorkspace />);
    expect(screen.getByText("Nobody matches that search or filter.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false });
    expect(screen.queryByText("No contacts yet.")).not.toBeInTheDocument();
    expect(screen.queryByText("0 contacts")).not.toBeInTheDocument();
    // The list's own phone-sized "Import my contacts" link belongs to an empty list only.
    expect(index().queryByRole("link", { name: "Import my contacts" })).not.toBeInTheDocument();
    expect(index().getByText("Loading contacts…")).toBeInTheDocument();
    cleanup();

    // Deleting the text does the same.
    render(<ContactWorkspace />);
    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "" } });
    expect(screen.queryByText("No contacts yet.")).not.toBeInTheDocument();
    expect(screen.queryByText("0 contacts")).not.toBeInTheDocument();
  });

  it("keeps the page from a link past the end, and its open contact, while the reversed order loads", () => {
    realHook.use = true;
    state.params = "page=10";
    const all = paged(people(30), "Exhausted");
    state.serve = (args) => (args.descending ? paged([], "LoadingFirstPage") : all);
    render(<ContactWorkspace />);
    expect(index().getByText("26–30 of 30")).toBeInTheDocument();
    expect(screen.getByText("Open contact: c25")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
    expect(index().getByRole("link", { name: /Person 26/ })).toBeInTheDocument();
    expect(screen.getByText("Open contact: c25")).toBeInTheDocument();
    expect(screen.queryByText("No contacts yet.")).not.toBeInTheDocument();
    expect(screen.queryByText("Your relationships start here")).not.toBeInTheDocument();
    expect(index().getByText("Loading…")).toBeInTheDocument();
  });

  it("says it is loading, not that nobody matches, when a search's page past the loaded rows changes order", () => {
    realHook.use = true;
    state.params = "search=smith&page=1";
    const ascending = paged(people(25), "LoadingMore");
    state.serve = (args) => (args.descending ? paged([], "LoadingFirstPage") : ascending);
    render(<ContactWorkspace />);
    expect(index().getByText("Still looking through your contacts…")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
    expect(index().getByText("Loading contacts…")).toBeInTheDocument();
    expect(screen.queryByText("Nobody matches that search or filter.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear search and filters" })).not.toBeInTheDocument();
  });

  it("ignores a source in the address that is not one of the list's sources", () => {
    realHook.use = true;
    state.params = "source=carrier-pigeon";
    state.serve = () => paged(people(3), "Exhausted");
    render(<ContactWorkspace />);
    expect(index().getByRole("link", { name: /Person 1/ })).toBeInTheDocument();
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false });
    expect(screen.getByLabelText("Contact source")).toHaveValue("all");
    cleanup();

    state.params = "source=referral";
    render(<ContactWorkspace />);
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, source: "referral" });
  });

  it("keeps the rows and the open contact on screen while a new order or filter loads", () => {
    realHook.use = true;
    const byName = paged(people(3), "Exhausted");
    state.serve = (args) => (args.sort === "name" && !args.unsubscribedOnly ? byName : paged([], "LoadingFirstPage"));
    render(<ContactWorkspace />);
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value: "createdAt" } });
    expect(index().getByRole("link", { name: /Person 1/ })).toBeInTheDocument();
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
    expect(screen.queryByText("Your relationships start here")).not.toBeInTheDocument();
    expect(index().getByText("Loading…")).toBeInTheDocument();
    expect(index().getByRole("button", { name: "Next" })).toBeDisabled();
    expect(heading()).not.toHaveTextContent(/\d contacts?/);

    fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value: "name" } });
    fireEvent.change(screen.getByLabelText("Email status"), { target: { value: "unsubscribed" } });
    expect(index().getByRole("link", { name: /Person 3/ })).toBeInTheDocument();
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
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
