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
  // The workspace's id; set only by the tests that open a person, so other tests never share remembered rows.
  orgId: undefined as string | undefined,
  push: vi.fn(),
  // How many times the open person's pane started afresh (an open edit form or delete question goes with it).
  detailsMounts: 0,
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.params),
  useRouter: () => ({ replace: vi.fn(), push: state.push }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/dashboard/contact-details", async () => {
  const { useEffect } = await import("react");
  return {
    ContactDetails: ({ contactId }: { contactId: string }) => {
      useEffect(() => {
        state.detailsMounts++;
      }, []);
      return <p>Open contact: {contactId}</p>;
    },
  };
});
// The add form: its save hands back the onSave it was given when it opened, as a save still in flight would.
vi.mock("next/dynamic", async () => {
  const { useState } = await import("react");
  return {
    default: () =>
      function SaveStandIn({ onSave }: { onSave?: (id?: string) => void }) {
        const [atOpen] = useState(() => onSave);
        return <button type="button" onClick={() => atOpen?.("new1")}>Finish saving</button>;
      },
  };
});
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
    if (name === "organizations:getCurrent") return { _id: state.orgId, ownerId: "owner" };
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
  // A spy on the browser's history left by a failed test would miscount the next one.
  vi.restoreAllMocks();
  document.querySelectorAll("body > a").forEach((link) => link.remove());
  vi.useRealTimers();
  state.params = "";
  state.tags = { tags: [{ name: "Buyer", count: 37 }], complete: true };
  state.list = { results: [], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false };
  state.calls = [];
  state.paged = paged([], "CanLoadMore");
  state.pagedArgs = [];
  state.serve = null;
  state.authenticated = true;
  state.orgId = undefined;
  state.detailsMounts = 0;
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

describe("the Contacts screen around opening, adding and loading people", () => {
  const welcome = () => screen.queryByText("Your relationships start here");

  it("welcomes only a workspace known to have nobody, never while loading, typing or finding nobody", () => {
    realHook.use = true;
    // First load.
    state.serve = () => paged([], "LoadingFirstPage");
    render(<ContactWorkspace />);
    expect(index().getByText("Loading contacts…")).toBeInTheDocument();
    expect(welcome()).not.toBeInTheDocument();
    cleanup();

    // A search that finds nobody, then more typing while the next search loads.
    state.params = "search=zzz";
    state.serve = (args) => (args.search === "zzz" ? paged([], "Exhausted") : paged([], "LoadingFirstPage"));
    render(<ContactWorkspace />);
    expect(screen.getByText("Nobody matches that search or filter.")).toBeInTheDocument();
    expect(welcome()).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "" } });
    expect(welcome()).not.toBeInTheDocument();
    cleanup();

    // Truly empty: finished, nothing searched or filtered, nobody there.
    state.params = "";
    state.serve = () => paged([], "Exhausted");
    render(<ContactWorkspace />);
    expect(welcome()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add one person" })).toBeInTheDocument();
  });

  it("keeps the list on screen when a person is opened, and only for the same workspace", () => {
    realHook.use = true;
    state.orgId = "org_open";
    state.params = "sort=createdAt&order=desc";
    state.serve = () => paged(people(30), "Exhausted");
    render(<ContactWorkspace />);
    expect(heading()).toHaveTextContent("30 contacts");
    cleanup();

    // Opening a person is another route: the screen starts again and the list reloads from its first page.
    state.serve = () => paged([], "LoadingFirstPage");
    render(<ContactWorkspace selectedId={"c3" as never} />);
    expect(index().getByRole("link", { name: /^Person 1(?!\d)/ })).toBeInTheDocument();
    expect(index().queryByText("Loading contacts…")).not.toBeInTheDocument();
    expect(heading()).toHaveTextContent("30 contacts");
    expect(screen.getByText("Open contact: c3")).toBeInTheDocument();
    cleanup();

    // Another workspace never sees them.
    state.orgId = "org_other";
    render(<ContactWorkspace selectedId={"c3" as never} />);
    expect(index().getByText("Loading contacts…")).toBeInTheDocument();
    expect(index().queryByRole("link", { name: /^Person 1(?!\d)/ })).not.toBeInTheDocument();
  });

  it("opens the person just added with the list's order kept, even when the order changed during the save", () => {
    realHook.use = true;
    state.serve = () => paged(people(3), "Exhausted");
    render(<ContactWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: /Add Contact/ }));
    fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value: "createdAt" } });
    fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish saving" }));
    expect(state.push).toHaveBeenCalledWith("/dashboard/contacts/new1?sort=createdAt&order=desc");
  });

  it("starts the list box at the top when a new order's first page arrives", () => {
    realHook.use = true;
    let byDate = paged([], "LoadingFirstPage");
    state.serve = (args) => (args.sort === "createdAt" ? byDate : paged(people(30), "Exhausted"));
    const { rerender } = render(<ContactWorkspace />);
    const box = index().getByRole("link", { name: /^Person 1(?!\d)/ }).parentElement!;
    box.scrollTop = 200;
    fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value: "createdAt" } });
    // The previous rows stay where they were while the new order loads.
    expect(box.scrollTop).toBe(200);
    byDate = paged(people(30).reverse(), "Exhausted");
    rerender(<ContactWorkspace />);
    expect(box.scrollTop).toBe(0);
  });
});

describe("a long paste, cleared and retyped fast, never leaves the list loading", () => {
  /**
   * A server stand-in like Convex: new arguments first come back "LoadingFirstPage", and the answer arrives on a
   * later render (the test's `answer()`), filtered by the search that was sent.
   */
  function server() {
    const everyone = people(30).map((p, i) => ({ ...p, primaryName: i === 29 ? "Zelda Young" : p.primaryName }));
    const answered = new Set<string>();
    state.serve = (args) => {
      const key = JSON.stringify(args);
      if (!answered.has(key)) return paged([], "LoadingFirstPage");
      const term = typeof args.search === "string" ? args.search.toLowerCase() : "";
      return paged(everyone.filter((p) => p.primaryName.toLowerCase().includes(term)), "Exhausted");
    };
    return { answer: () => state.pagedArgs.forEach((args) => args !== "skip" && answered.add(JSON.stringify(args))) };
  }
  const settled = () => {
    expect(index().queryByText("Loading contacts…")).not.toBeInTheDocument();
    expect(index().queryByText("Loading…")).not.toBeInTheDocument();
  };

  for (const gap of [0, 1, 150, 299, 300, 301]) {
    it(`settles on the last text after paste, clear and retype ${gap} ms apart`, () => {
      vi.useFakeTimers();
      realHook.use = true;
      const { answer } = server();
      const { rerender } = render(<ContactWorkspace />);
      const box = screen.getByLabelText("Search contacts");
      const step = (value: string) => {
        fireEvent.change(box, { target: { value } });
        act(() => { vi.advanceTimersByTime(gap); });
        answer();
        rerender(<ContactWorkspace />);
      };
      answer();
      rerender(<ContactWorkspace />);
      step("x".repeat(5760));
      step("");
      step("z");
      step("ze");
      step("zel");
      act(() => { vi.advanceTimersByTime(300); });
      answer();
      rerender(<ContactWorkspace />);
      expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, search: "zel" });
      settled();
      expect(index().getByRole("link", { name: /^Zelda Young/ })).toBeInTheDocument();

      // Cleared again: everyone, at once.
      fireEvent.change(box, { target: { value: "" } });
      answer();
      rerender(<ContactWorkspace />);
      expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false });
      settled();
      expect(heading()).toHaveTextContent("30 contacts");
    });
  }

  it("comes back by itself after the connection was not signed in for a while", () => {
    vi.useFakeTimers();
    realHook.use = true;
    const { answer } = server();
    const { rerender } = render(<ContactWorkspace />);
    answer();
    rerender(<ContactWorkspace />);
    // Signed-in state lost mid-paste (Convex refreshing its token): the list waits, which is "Loading contacts…".
    state.authenticated = false;
    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "x".repeat(5760) } });
    act(() => { vi.advanceTimersByTime(300); });
    expect(state.pagedArgs.at(-1)).toBe("skip");
    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "zel" } });
    act(() => { vi.advanceTimersByTime(300); });
    state.authenticated = true;
    rerender(<ContactWorkspace />);
    answer();
    rerender(<ContactWorkspace />);
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, search: "zel" });
    settled();
  });
});

describe("one screen for the list and the person still closes what a new page used to close", () => {
  const at = (url: string) => window.history.replaceState(null, "", url);

  it("an open add form closes when a person is opened, and when Back returns to the list", () => {
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(30), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);

    // Desktop: Add Contact, then a person in the list.
    fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));
    expect(screen.getByRole("heading", { name: "New Contact" })).toBeInTheDocument();
    at("/dashboard/contacts/c3");
    rerender(<ContactWorkspace selectedId={"c3" as never} />);
    expect(screen.queryByRole("heading", { name: "New Contact" })).not.toBeInTheDocument();
    expect(screen.getByText("Open contact: c3")).toBeInTheDocument();

    // Phone: a person, Add Contact, then the browser's Back to the list.
    fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));
    expect(screen.getByRole("heading", { name: "New Contact" })).toBeInTheDocument();
    at("/dashboard/contacts");
    rerender(<ContactWorkspace />);
    expect(screen.queryByRole("heading", { name: "New Contact" })).not.toBeInTheDocument();
    expect(index().getByText("1–25 of 30")).toBeInTheDocument();
  });

  it("the person's pane starts afresh on each new page, even for the same person", () => {
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(30), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);
    // The list shows its first person; opening that same person is a new page, so an open edit closes.
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
    expect(state.detailsMounts).toBe(1);
    rerender(<ContactWorkspace selectedId={"c0" as never} />);
    expect(state.detailsMounts).toBe(2);
    // Back to the list: again a new page.
    rerender(<ContactWorkspace />);
    expect(state.detailsMounts).toBe(3);
    // The same page drawn again changes nothing.
    rerender(<ContactWorkspace />);
    expect(state.detailsMounts).toBe(3);
  });
});

describe("writing the address never cancels a click that is still loading", () => {
  const at = (url: string) => window.history.replaceState(null, "", url);
  const type = (value: string) => fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value } });

  it("a search that settles while a person is opening is written only once they are open", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(3), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);
    const writes = vi.spyOn(window.history, "replaceState");

    type("per");
    // Within the 300 ms, a person in the list is clicked; the route is still loading when the search is sent.
    fireEvent.click(index().getByRole("link", { name: /^Person 2/ }));
    act(() => { vi.advanceTimersByTime(300); });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(writes).not.toHaveBeenCalled();

    // The person's page arrives: now the address takes the search, on the person's own address.
    at("/dashboard/contacts/c1");
    writes.mockClear();
    rerender(<ContactWorkspace selectedId={"c1" as never} />);
    expect(window.location.pathname).toBe("/dashboard/contacts/c1");
    expect(window.location.search).toBe("?search=per");
    writes.mockRestore();
  });

  it("a click that opens a new tab does not hold the address back", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(3), "Exhausted");
    render(<ContactWorkspace />);
    type("per");
    fireEvent.click(index().getByRole("link", { name: /^Person 2/ }), { metaKey: true });
    act(() => { vi.advanceTimersByTime(300); });
    expect(window.location.search).toBe("?search=per");
  });

  it("a press on any other link on the page holds the write a moment, then it is written if nothing happened", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(3), "Exhausted");
    render(<ContactWorkspace />);
    const menuLink = document.createElement("a");
    menuLink.href = "/dashboard/tasks";
    menuLink.textContent = "Tasks";
    document.body.appendChild(menuLink);

    type("per");
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.pointerDown(menuLink);
    act(() => { vi.advanceTimersByTime(100); });
    expect(window.location.search).toBe("");
    act(() => { vi.advanceTimersByTime(1100); });
    expect(window.location.search).toBe("?search=per");
    menuLink.remove();
  });
});

describe("First and Last in the paging footer", () => {
  const button = (name: string) => index().getByRole("button", { name });

  it("jumps to the last page at once when everyone has been looked through, and First comes back", () => {
    realHook.use = true;
    state.serve = () => paged(people(600), "Exhausted");
    render(<ContactWorkspace />);
    expect(index().getByText("1–25 of 600")).toBeInTheDocument();
    expect(button("First")).toBeDisabled();
    expect(button("Previous")).toBeDisabled();
    expect(button("Last")).toBeEnabled();

    fireEvent.click(button("Last"));
    expect(index().getByText("576–600 of 600")).toBeInTheDocument();
    expect(index().getByRole("link", { name: /^Person 600/ })).toBeInTheDocument();
    expect(button("Last")).toBeDisabled();
    expect(button("Next")).toBeDisabled();
    expect(button("First")).toBeEnabled();

    fireEvent.click(button("First"));
    expect(index().getByText("1–25 of 600")).toBeInTheDocument();
    expect(button("First")).toBeDisabled();
  });

  it("past 2,000, loads to the end with the loading status showing, then lands on the true last page", () => {
    realHook.use = true;
    // 3,000 contacts arriving 500 at a time, each page only when the test delivers it.
    const total = 3000;
    const server = {
      results: people(500) as unknown[],
      status: "CanLoadMore",
      loadMore: vi.fn(() => { server.status = "LoadingMore"; }),
    };
    const deliver = () => {
      if (server.status !== "LoadingMore") return;
      const count = Math.min(server.results.length + 500, total);
      server.results = people(count);
      server.status = count >= total ? "Exhausted" : "CanLoadMore";
    };
    state.serve = () => server;
    const { rerender } = render(<ContactWorkspace />);
    for (let i = 0; i < 8; i++) {
      deliver();
      rerender(<ContactWorkspace />);
    }
    // Stopped at the ceiling: nothing claims an end it does not know.
    expect(heading()).toHaveTextContent("More than 2,000 contacts");
    expect(index().getByText("1–25 of more than 2,000")).toBeInTheDocument();
    expect(server.status).toBe("CanLoadMore");

    fireEvent.click(button("Last"));
    expect(index().getByText("Loading more contacts…")).toBeInTheDocument();
    expect(index().getByText("1–25 of more than 2,000")).toBeInTheDocument();
    expect(button("Last")).toBeDisabled();
    expect(button("Next")).toBeEnabled();
    for (let i = 0; i < 4; i++) {
      deliver();
      rerender(<ContactWorkspace />);
    }
    expect(server.status).toBe("Exhausted");
    expect(index().getByText("2,976–3,000 of 3,000")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("3,000 contacts");
    expect(index().queryByText("Loading more contacts…")).not.toBeInTheDocument();
    expect(button("Last")).toBeDisabled();
  });

  it("is off during the first load, and a new order drops a Last that is still loading", () => {
    realHook.use = true;
    state.serve = () => paged([], "LoadingFirstPage");
    render(<ContactWorkspace />);
    expect(button("Last")).toBeDisabled();
    expect(button("First")).toBeDisabled();
    cleanup();

    const byName = { results: people(500) as unknown[], status: "CanLoadMore", loadMore: vi.fn(() => { byName.status = "LoadingMore"; }) };
    state.serve = (args) => (args.sort === "createdAt" ? paged(people(40), "Exhausted") : byName);
    const { rerender } = render(<ContactWorkspace />);
    fireEvent.click(button("Last"));
    fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value: "createdAt" } });
    rerender(<ContactWorkspace />);
    expect(index().getByText("1–25 of 40")).toBeInTheDocument();
  });

  it("keeps the footer to rows that wrap at phone width", () => {
    realHook.use = true;
    state.serve = () => paged(people(600), "Exhausted");
    render(<ContactWorkspace />);
    const group = button("First").parentElement!;
    expect(group).toHaveClass("flex", "flex-wrap", "gap-2");
    expect(group.parentElement).toHaveClass("flex", "flex-wrap");
    expect([...group.children].map((b) => b.textContent)).toEqual(["First", "Previous", "Next", "Last"]);
  });
});

describe("the address keeps the list, so Back returns to it", () => {
  const at = (url: string) => window.history.replaceState(null, "", url);
  const sortBox = () => screen.getByLabelText("Sort contacts") as HTMLSelectElement;

  it("writes the order and page into the address without adding history entries, once per change", () => {
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(60), "Exhausted");
    const writes = vi.spyOn(window.history, "replaceState");
    const entries = window.history.length;
    render(<ContactWorkspace />);
    expect(writes).not.toHaveBeenCalled();

    fireEvent.change(sortBox(), { target: { value: "createdAt" } });
    fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
    fireEvent.click(index().getByRole("button", { name: "Next" }));
    // What a later Next.js would have to keep working: the browser's own address holds the list.
    expect(window.location.pathname).toBe("/dashboard/contacts");
    expect(window.location.search).toBe("?sort=createdAt&order=desc&page=1");
    expect(window.history.length).toBe(entries);
    expect(writes).toHaveBeenCalledTimes(3);
    // Nothing was reset by its own writes.
    expect(sortBox().value).toBe("createdAt");
    expect(index().getByText("26–50 of 60")).toBeInTheDocument();
    writes.mockRestore();
  });

  it("writes a typed search only once it has been sent", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(3), "Exhausted");
    render(<ContactWorkspace />);
    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "per" } });
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.change(screen.getByLabelText("Search contacts"), { target: { value: "pers" } });
    expect(window.location.search).toBe("");
    act(() => { vi.advanceTimersByTime(300); });
    expect(window.location.search).toBe("?search=pers");
  });

  it("follows the address when it changes from outside: Back, Forward or the Contacts link", () => {
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(60), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);
    fireEvent.change(sortBox(), { target: { value: "createdAt" } });

    // Back to an entry that was on the third page by name, newest first.
    state.params = "order=desc&page=2";
    rerender(<ContactWorkspace />);
    expect(sortBox().value).toBe("name");
    expect(screen.getByRole("button", { name: "Reverse contact sort order" })).toHaveTextContent("Descending");
    expect(index().getByText("51–60 of 60")).toBeInTheDocument();

    // The Contacts link in the menu: the defaults.
    state.params = "";
    rerender(<ContactWorkspace />);
    expect(sortBox().value).toBe("name");
    expect(index().getByText("1–25 of 60")).toBeInTheDocument();

    // A link that opens the add form.
    state.params = "new=true";
    rerender(<ContactWorkspace />);
    expect(screen.getByRole("heading", { name: "New Contact" })).toBeInTheDocument();
  });

  it("keeps the list's request when a person is opened, and Back keeps the page they were opened from", () => {
    realHook.use = true;
    at("/dashboard/contacts?page=2");
    state.params = "page=2";
    state.serve = () => paged(people(60), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);
    expect(index().getByText("51–60 of 60")).toBeInTheDocument();
    const asked = JSON.stringify(state.pagedArgs.at(-1));

    // Opening a person: the shared layout keeps this screen and only the open person changes.
    at("/dashboard/contacts/c52?page=2");
    rerender(<ContactWorkspace selectedId={"c52" as never} />);
    expect(screen.getByText("Open contact: c52")).toBeInTheDocument();
    expect(index().getByText("51–60 of 60")).toBeInTheDocument();
    expect(new Set(state.pagedArgs.map((args) => JSON.stringify(args)))).toEqual(new Set([asked]));

    // Back to the list entry.
    at("/dashboard/contacts?page=2");
    rerender(<ContactWorkspace />);
    expect(index().getByText("51–60 of 60")).toBeInTheDocument();
  });

  it("shows a person opened straight from elsewhere, with the list at its defaults", () => {
    realHook.use = true;
    at("/dashboard/contacts/c7");
    state.serve = () => paged(people(30), "Exhausted");
    render(<ContactWorkspace selectedId={"c7" as never} />);
    expect(screen.getByText("Open contact: c7")).toBeInTheDocument();
    expect(sortBox().value).toBe("name");
    expect(index().getByText("1–25 of 30")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/dashboard/contacts/c7");
    expect(window.location.search).toBe("");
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
