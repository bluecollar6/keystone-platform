import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useInsertionEffect } from "react";
import { getFunctionName } from "convex/server";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
import TagManagerPage from "@/app/(dashboard)/dashboard/settings/tags/page";
import type * as Hook from "@/hooks/use-contact-pages";
import type * as Readiness from "@/lib/feature-readiness";
import { contactSearchText } from "../../convex/lib/contactPaging";
import { ACTIVITY_MEANING } from "../../convex/lib/recentActivity";
import { REMEMBERED_LISTS, arrivalSettled, contactListFromAddress, forgetContactLists, recallContactList, rememberContactList } from "@/lib/contact-list-memory";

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
  signedIn: true,
  /** The behaviouralScore switch: the order by activity. */
  activity: false,
}));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const actual = await importOriginal<typeof Readiness>();
  return { ...actual, featureOn: (key: Readiness.SwitchKey) => (key === "behaviouralScore" ? state.activity : actual.featureOn(key)) };
});

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: state.signedIn ? { id: "owner" } : null, isLoaded: true, isSignedIn: state.signedIn }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.params),
  useRouter: () => ({ replace: vi.fn(), push: state.push }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/dashboard/contact-details", async () => {
  const { useEffect } = await import("react");
  return {
    ContactDetails: ({ contactId, onDeals }: { contactId: string; onDeals: boolean }) => {
      useEffect(() => {
        state.detailsMounts++;
      }, []);
      return <p>Open contact: {contactId}{onDeals ? ", on their deals" : ""}</p>;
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
  state.signedIn = true;
  state.activity = false;
  realHook.use = false;
  // Each test starts with nothing remembered and, unless it says otherwise, a browser without the Navigation API.
  forgetContactLists();
  arrivalSettled();
  window.sessionStorage.clear();
  delete (window as unknown as Record<string, unknown>).navigation;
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

  it("an address that asks for a person's deals opens that person there, and nobody else", () => {
    state.params = "show=deals";
    state.list = { ...state.list, results: people(3) };
    const { unmount } = render(<ContactWorkspace selectedId={"c1" as never} />);
    expect(screen.getByText("Open contact: c1, on their deals")).toBeInTheDocument();
    unmount();
    // The list alone shows its first person, who was not asked for.
    render(<ContactWorkspace />);
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
  });

  it("'Most active lately' puts the most active first, and the order chosen after it starts from its own beginning", () => {
    const choices = () => within(screen.getByLabelText("Sort contacts")).getAllByRole("option").map((one) => one.textContent);
    render(<ContactWorkspace />);
    expect(choices()).toEqual(["Name", "Date added", "Last contact"]);
    cleanup();
    state.activity = true;
    render(<ContactWorkspace />);
    expect(choices()).toEqual(["Name", "Date added", "Last contact", "Most active lately"]);
    const sort = (value: string) => fireEvent.change(screen.getByLabelText("Sort contacts"), { target: { value } });
    sort("behavioralScore");
    expect(state.calls.at(-1)).toMatchObject({ sort: "behavioralScore", descending: true });
    expect(screen.getByText(ACTIVITY_MEANING)).toBeInTheDocument();
    sort("name");
    expect(state.calls.at(-1)).toMatchObject({ sort: "name", descending: false });
    expect(screen.queryByText(ACTIVITY_MEANING)).toBeNull();
    // Between the others the order they reversed stays reversed, as before.
    fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
    sort("createdAt");
    expect(state.calls.at(-1)).toMatchObject({ sort: "createdAt", descending: true });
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

  it("E-j: after Create Contact the right side shows the person just added, not the one before, while their page is on the way", () => {
    realHook.use = true;
    state.serve = () => paged(people(3), "Exhausted");
    // From the list (the right side showed the first row) and with another person open.
    for (const before of [undefined, "c3"]) {
      const { rerender } = render(<ContactWorkspace selectedId={before as never} />);
      fireEvent.click(screen.getByRole("button", { name: /Add Contact/ }));
      fireEvent.click(screen.getByRole("button", { name: "Finish saving" }));
      // The address has not changed yet.
      expect(screen.getByText("Open contact: new1")).toBeInTheDocument();
      expect(screen.queryByText(/Open contact: c/)).not.toBeInTheDocument();
      // Their page arrives; then another person opened is shown as before.
      rerender(<ContactWorkspace selectedId={"new1" as never} />);
      expect(screen.getByText("Open contact: new1")).toBeInTheDocument();
      rerender(<ContactWorkspace selectedId={"c2" as never} />);
      expect(screen.getByText("Open contact: c2")).toBeInTheDocument();
      cleanup();
    }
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

describe("Back, Forward and a reload return to the list, and the screen never writes the address", () => {
  const at = (url: string) => window.history.replaceState(null, "", url);
  const sortBox = () => screen.getByLabelText("Sort contacts") as HTMLSelectElement;
  const searchBox = () => screen.getByLabelText("Search contacts") as HTMLInputElement;
  const link = (href: string) => {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = "Contacts";
    document.body.appendChild(a);
    return a;
  };
  /** The browser's Navigation API, as Chromium has it: a key for each history entry, and an event when it changes. */
  function withNavigationApi(key = "k1", path = "/dashboard/contacts") {
    const listeners = new Set<() => void>();
    const navigation = {
      currentEntry: { key, url: `http://localhost${path}` } as { key: string; url: string } | null,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    };
    Object.defineProperty(window, "navigation", { value: navigation, configurable: true, writable: true });
    return {
      /** The browser lands on another entry (a link, Back or Forward); the screen acts on it just after. */
      async go(nextKey: string, nextPath: string) {
        await act(async () => this.announce(nextKey, nextPath));
      },
      /** The entry changes and the browser says so, nothing more (Next does this from inside its own drawing). */
      announce(nextKey: string, nextPath: string) {
        at(nextPath);
        navigation.currentEntry = { key: nextKey, url: `http://localhost${nextPath}` };
        listeners.forEach((listener) => listener());
      },
      /** The entry the browser is on, without telling anyone (Back before the screen opens). */
      set(nextKey: string, nextPath: string) {
        at(nextPath);
        navigation.currentEntry = { key: nextKey, url: `http://localhost${nextPath}` };
      },
      listening: () => listeners.size,
    };
  }
  /** Sort by date added and go to the second page. */
  function sortedSecondPage() {
    fireEvent.change(sortBox(), { target: { value: "createdAt" } });
    fireEvent.click(index().getByRole("button", { name: "Next" }));
    expect(index().getByText("26–50 of 60")).toBeInTheDocument();
  }

  it("never writes to the address or history: no replaceState or pushState from this screen, ever", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(60), "Exhausted");
    const nav = withNavigationApi();
    const protoReplace = vi.spyOn(History.prototype, "replaceState");
    const protoPush = vi.spyOn(History.prototype, "pushState");
    // Next's router patches the methods on the instance; those must never be called from here either.
    const patchedReplace = vi.fn();
    const patchedPush = vi.fn();
    Object.defineProperty(window.history, "replaceState", { value: patchedReplace, configurable: true, writable: true });
    Object.defineProperty(window.history, "pushState", { value: patchedPush, configurable: true, writable: true });
    try {
      const { rerender } = render(<ContactWorkspace />);
      fireEvent.change(searchBox(), { target: { value: "per" } });
      act(() => { vi.advanceTimersByTime(300); });
      fireEvent.change(sortBox(), { target: { value: "createdAt" } });
      fireEvent.click(screen.getByRole("button", { name: "Reverse contact sort order" }));
      fireEvent.click(index().getByRole("button", { name: "Next" }));
      fireEvent.click(link("/dashboard/tasks"));
      fireEvent.click(link("/dashboard/contacts"));
      rerender(<ContactWorkspace selectedId={"c3" as never} />);
      rerender(<ContactWorkspace />);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new PageTransitionEvent("pagehide"));
      expect(nav.listening()).toBe(1);
      expect(patchedReplace).not.toHaveBeenCalled();
      expect(patchedPush).not.toHaveBeenCalled();
      expect(protoReplace).not.toHaveBeenCalled();
      expect(protoPush).not.toHaveBeenCalled();
      expect(window.location.search).toBe("");
    } finally {
      delete (window.history as unknown as Record<string, unknown>).replaceState;
      delete (window.history as unknown as Record<string, unknown>).pushState;
    }
  });

  describe("with the Navigation API (Chromium)", () => {
    it("Back and Forward between a person and the list put back each entry's own list", async () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      const nav = withNavigationApi("k1");
      const { rerender } = render(<ContactWorkspace />);
      sortedSecondPage();

      // Opening a person adds an entry; the list stays as it is, and is remembered for that entry too.
      await nav.go("k2", "/dashboard/contacts/c30?sort=createdAt&page=1");
      rerender(<ContactWorkspace selectedId={"c30" as never} />);
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
      fireEvent.click(index().getByRole("button", { name: "Next" }));
      expect(index().getByText("51–60 of 60")).toBeInTheDocument();

      // Back to the list's entry: its own list, the second page.
      await nav.go("k1", "/dashboard/contacts");
      rerender(<ContactWorkspace />);
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();

      // Forward to the person: the third page it was left on.
      await nav.go("k2", "/dashboard/contacts/c30?sort=createdAt&page=1");
      rerender(<ContactWorkspace selectedId={"c30" as never} />);
      expect(index().getByText("51–60 of 60")).toBeInTheDocument();
    });

    it("coming back to the screen from another page (Tasks, then Back) puts its list back at once", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      withNavigationApi("k1");
      const first = render(<ContactWorkspace />);
      sortedSecondPage();
      first.unmount();

      // Back to the same entry: a new screen, the same key.
      render(<ContactWorkspace />);
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
      cleanup();

      // A new entry (the menu's Contacts from Tasks): fresh.
      withNavigationApi("k9");
      render(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
    });

    it("the menu's Contacts from another page starts fresh, and Back from there still finds the old list", async () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      const nav = withNavigationApi("k1");
      const first = render(<ContactWorkspace />);
      sortedSecondPage();
      // To Tasks by a link: the browser announces the new entry while this screen is still up.
      await nav.go("k2", "/dashboard/tasks");
      first.unmount();

      // The menu's Contacts: the screen draws while the browser is still on Tasks, then Next adds the new entry.
      const fresh = render(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
      await nav.go("k3", "/dashboard/contacts");
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
      fresh.unmount();

      // Tasks again by a link, then Back twice to the first list's entry: its list.
      nav.set("k4", "/dashboard/tasks");
      nav.set("k1", "/dashboard/contacts");
      render(<ContactWorkspace />);
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
      // Nothing was ever remembered for the Tasks entries.
      expect(recallContactList("owner", "k2")).toBeNull();
      expect(recallContactList("owner", "k4")).toBeNull();
    });

    it("never changes anything while the browser announces an entry from inside Next's drawing; it acts just after", async () => {
      realHook.use = true;
      at("/dashboard/contacts/c3");
      state.serve = () => paged(people(60), "Exhausted");
      const nav = withNavigationApi("k1", "/dashboard/contacts/c3");
      const errors = vi.spyOn(console, "error");
      // Next writes the history (and so the browser announces the entry) inside a React insertion effect.
      function HistoryWrite({ entry }: { entry: string | null }) {
        useInsertionEffect(() => {
          if (entry) nav.announce(entry, "/dashboard/contacts");
        }, [entry]);
        return null;
      }
      const { rerender } = render(<><ContactWorkspace selectedId={"c3" as never} /><HistoryWrite entry={null} /></>);
      sortedSecondPage();
      // The menu's Contacts from the open person.
      fireEvent.click(link("/dashboard/contacts"));
      await act(async () => {
        rerender(<><ContactWorkspace /><HistoryWrite entry="k2" /></>);
      });
      expect(errors.mock.calls.flat().join(" ")).not.toMatch(/useInsertionEffect must not schedule updates/);
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
    });

    it("an open add form belongs to its own entry: Back to another list entry closes it, as does the menu's Contacts", async () => {
      realHook.use = true;
      at("/dashboard/contacts?search=Person");
      state.params = "search=Person";
      state.serve = () => paged(people(60), "Exhausted");
      const nav = withNavigationApi("k1", "/dashboard/contacts?search=Person");
      render(<ContactWorkspace />);
      expect(searchBox().value).toBe("Person");
      // The menu's Contacts adds an entry with a fresh list; Add Contact there.
      fireEvent.click(link("/dashboard/contacts"));
      await nav.go("k2", "/dashboard/contacts");
      expect(searchBox().value).toBe("");
      fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));
      expect(screen.getByRole("heading", { name: "New Contact" })).toBeInTheDocument();

      // Back to the first entry: its search, and no form over it.
      await nav.go("k1", "/dashboard/contacts?search=Person");
      expect(searchBox().value).toBe("Person");
      expect(screen.queryByRole("heading", { name: "New Contact" })).not.toBeInTheDocument();

      // Forward, open the form again, then the menu's Contacts on the list itself (the same address): closed.
      await nav.go("k2", "/dashboard/contacts");
      fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));
      expect(screen.getByRole("heading", { name: "New Contact" })).toBeInTheDocument();
      fireEvent.click(link("/dashboard/contacts"));
      expect(screen.queryByRole("heading", { name: "New Contact" })).not.toBeInTheDocument();
    });

    it("a reload finds the list in this tab's storage", async () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      withNavigationApi("k1");
      render(<ContactWorkspace />);
      sortedSecondPage();
      cleanup();

      // A reload: a new document, so nothing in memory, the same entry key, the same tab's storage.
      vi.resetModules();
      const reloaded = await import("@/components/dashboard/contact-workspace");
      render(<reloaded.ContactWorkspace />);
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
    });

    it("the menu's Contacts from a person starts a fresh list on its new entry, and Back returns to the old one", async () => {
      realHook.use = true;
      at("/dashboard/contacts/c3");
      state.serve = () => paged(people(60), "Exhausted");
      const nav = withNavigationApi("k1", "/dashboard/contacts/c3");
      const { rerender } = render(<ContactWorkspace selectedId={"c3" as never} />);
      sortedSecondPage();

      // A new tab changes nothing here.
      fireEvent.click(link("/dashboard/contacts"), { metaKey: true });
      // The click: this entry keeps its list until the new entry lands.
      fireEvent.click(link("/dashboard/contacts"));
      expect(sortBox().value).toBe("createdAt");
      await nav.go("k2", "/dashboard/contacts");
      rerender(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();

      await nav.go("k1", "/dashboard/contacts/c3");
      rerender(<ContactWorkspace selectedId={"c3" as never} />);
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
    });

    it("the menu's Contacts on the list itself (the same address, which Next replaces) starts fresh at once", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      withNavigationApi("k1");
      render(<ContactWorkspace />);
      sortedSecondPage();
      fireEvent.click(link("/dashboard/contacts"));
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
    });

    it("after a delete or Return to contacts (a new entry from inside the screen) the list keeps its place", async () => {
      realHook.use = true;
      at("/dashboard/contacts/c1");
      state.serve = () => paged(people(100), "Exhausted");
      const nav = withNavigationApi("k1", "/dashboard/contacts/c1");
      const { rerender } = render(<ContactWorkspace selectedId={"c1" as never} />);
      fireEvent.click(index().getByRole("button", { name: "Next" }));
      fireEvent.click(index().getByRole("button", { name: "Next" }));
      await nav.go("k2", "/dashboard/contacts");
      rerender(<ContactWorkspace />);
      expect(index().getByText("51–75 of 100")).toBeInTheDocument();
      expect(window.location.search).toBe("");
    });

    it("puts a list back in one step: the controls and rows change together, and its search goes at once", async () => {
      realHook.use = true;
      at("/dashboard/contacts");
      let dateOrderReady = false;
      const byDate = people(60).reverse();
      state.serve = (args) =>
        args.sort === "createdAt"
          ? dateOrderReady
            ? paged(args.search ? byDate.slice(0, 40) : byDate, "Exhausted")
            : paged([], "LoadingFirstPage")
          : paged(people(60), "Exhausted");
      const nav = withNavigationApi("k1");
      rememberContactList("owner", "k0", { ...contactListFromAddress(new URLSearchParams()), sort: "createdAt", search: "per", page: 1 });
      const { rerender } = render(<ContactWorkspace />);
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
      const asked = state.pagedArgs.length;

      // Back to an entry whose list was "per", by date added, second page; its first page is still on the way.
      await nav.go("k0", "/dashboard/contacts");
      rerender(<ContactWorkspace />);
      // Sent at once, not 300 ms later.
      expect(state.pagedArgs.slice(asked)).toContainEqual({ sort: "createdAt", descending: false, search: "per" });
      // Until it arrives, the controls and the rows both still show the list as it was.
      expect(sortBox().value).toBe("name");
      expect(searchBox().value).toBe("");
      expect(index().getByText("Person 1")).toBeInTheDocument();
      // The count waits too, as it does for any new order.
      expect(index().getByText("Loading…")).toBeInTheDocument();

      // It arrives: both change together.
      dateOrderReady = true;
      rerender(<ContactWorkspace />);
      expect(sortBox().value).toBe("createdAt");
      expect(searchBox().value).toBe("per");
      expect(index().getByText("26–40 of 40")).toBeInTheDocument();
      expect(index().queryByText("Person 1")).not.toBeInTheDocument();
    });
  });

  describe("without the Navigation API (the fallback: one list for the tab)", () => {
    it("Back or Forward to the screen puts the tab's list back; arriving any other way starts fresh", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      expect("navigation" in window).toBe(false);
      const first = render(<ContactWorkspace />);
      sortedSecondPage();
      first.unmount();

      // Tasks, then the menu's Contacts: fresh.
      const fresh = render(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
      sortedSecondPage();
      fresh.unmount();

      // Tasks, then Back: the browser's popstate comes first, then the screen, however long it takes to draw.
      at("/dashboard/tasks");
      at("/dashboard/contacts");
      window.dispatchEvent(new PopStateEvent("popstate"));
      vi.setSystemTime(Date.now() + 30_000);
      const back = render(<ContactWorkspace />);
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
      back.unmount();

      // Back to Tasks, then the menu's Contacts: the screen draws while the browser is still on Tasks: fresh.
      at("/dashboard/tasks");
      window.dispatchEvent(new PopStateEvent("popstate"));
      fireEvent.click(link("/dashboard/contacts"));
      const viaLink = render(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
      viaLink.unmount();

      // Back to the list, but a link followed first (another page in between): fresh, the Back is used up.
      at("/dashboard/contacts");
      window.dispatchEvent(new PopStateEvent("popstate"));
      fireEvent.click(link("/dashboard/today"));
      render(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
    });

    it("Back from another page restores even when the screen draws inside the Back itself, before the mark exists", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      const first = render(<ContactWorkspace />);
      sortedSecondPage();
      first.unmount();
      at("/dashboard/tasks");

      // In the browser, React 19 draws the page Back returns to in the microtask after Next's popstate listener,
      // so the screen can draw before this module's listener has marked anything. Here: the screen is drawn from a
      // popstate listener with the mark wiped first, so only the event itself can say it is a Back.
      let drawn: ReturnType<typeof render> | null = null;
      const nextRouter = () => {
        arrivalSettled();
        expect((window as unknown as { event?: Event }).event?.type).toBe("popstate");
        drawn = render(<ContactWorkspace />);
      };
      window.addEventListener("popstate", nextRouter);
      at("/dashboard/contacts");
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.removeEventListener("popstate", nextRouter);
      expect(drawn).not.toBeNull();
      expect(sortBox().value).toBe("createdAt");
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
      cleanup();

      // Drawn inside any other event (a click on the menu's Contacts): not a Back, so fresh.
      at("/dashboard/tasks");
      const menu = link("/dashboard/contacts");
      menu.addEventListener("click", () => {
        render(<ContactWorkspace />);
      });
      fireEvent.click(menu);
      expect(sortBox().value).toBe("name");
    });

    it("the menu's Contacts starts fresh at once, and opening a person keeps the list", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      const { rerender } = render(<ContactWorkspace />);
      sortedSecondPage();
      at("/dashboard/contacts/c30");
      rerender(<ContactWorkspace selectedId={"c30" as never} />);
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
      fireEvent.click(link("/dashboard/contacts"));
      expect(sortBox().value).toBe("name");
      expect(index().getByText("1–25 of 60")).toBeInTheDocument();
    });
  });

  describe("what is remembered, and how safely", () => {
    const stored = () => JSON.parse(window.sessionStorage.getItem("realplatform.contactList.v1") ?? "null");

    it("a tampered or stale entry is checked like an address: unknown values fall back, the search is cut to 200", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      window.sessionStorage.setItem(
        "realplatform.contactList.v1",
        JSON.stringify({
          user: "owner",
          lists: [["tab", { search: "x".repeat(5000), sort: "bogus", source: "nowhere", reach: "everyone?", tag: "t".repeat(500), descending: "yes", page: -5 }]],
        }),
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
      render(<ContactWorkspace />);
      expect(sortBox().value).toBe("name");
      expect(searchBox().value).toHaveLength(200);
      expect((screen.getByLabelText("Contact source") as HTMLSelectElement).value).toBe("all");
      expect((screen.getByLabelText("Contact tag") as HTMLSelectElement).value).toBe("all");
      expect((screen.getByLabelText("Email status") as HTMLSelectElement).value).toBe("all");
      expect(screen.getByRole("button", { name: "Reverse contact sort order" })).toHaveTextContent("Ascending");
      cleanup();

      // Page numbers: not a whole number, below zero or absurdly far: the first page. The same rules as an address.
      for (const page of [1.5, -1, 1001, "2", null]) {
        expect(contactListFromAddress(new URLSearchParams()).page).toBe(0);
        forgetContactLists();
        window.sessionStorage.setItem("realplatform.contactList.v1", JSON.stringify({ user: "owner", lists: [["tab", { page }]] }));
        window.dispatchEvent(new PopStateEvent("popstate"));
        render(<ContactWorkspace />);
        expect(index().getByText("1–25 of 60")).toBeInTheDocument();
        cleanup();
      }
      expect(contactListFromAddress(new URLSearchParams("page=-3&sort=bogus&source=x")).page).toBe(0);
      expect(contactListFromAddress(new URLSearchParams("page=1001")).page).toBe(0);
      expect(contactListFromAddress(new URLSearchParams("page=2.5")).page).toBe(0);
      expect(contactListFromAddress(new URLSearchParams(`search=${"y".repeat(5000)}`)).search).toHaveLength(200);
    });

    it("works without storage (private mode, full): no error, and Back still returns to the list in memory", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      });
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new DOMException("Access is denied.", "SecurityError");
      });
      const first = render(<ContactWorkspace />);
      sortedSecondPage();
      first.unmount();
      window.dispatchEvent(new PopStateEvent("popstate"));
      render(<ContactWorkspace />);
      expect(index().getByText("26–50 of 60")).toBeInTheDocument();
    });

    it("keeps only the 30 most recent entries, holds nothing but the list's settings, and only for the person signed in", () => {
      for (let i = 0; i < REMEMBERED_LISTS + 5; i++) {
        rememberContactList("owner", `k${i}`, { ...contactListFromAddress(new URLSearchParams()), page: i % 3 });
      }
      const kept = stored();
      expect(kept.user).toBe("owner");
      expect(kept.lists).toHaveLength(REMEMBERED_LISTS);
      expect(kept.lists[0][0]).toBe("k5");
      expect(Object.keys(kept.lists[0][1]).sort()).toEqual(["descending", "page", "reach", "search", "sort", "source", "tag"]);

      // Someone else signs in on this tab: none of it is theirs, and it goes.
      forgetContactLists();
      window.sessionStorage.setItem("realplatform.contactList.v1", JSON.stringify(kept));
      expect(recallContactList("someone-else", "k9")).toBeNull();
      expect(stored()).toBeNull();
      // The person it belongs to still finds it.
      forgetContactLists();
      window.sessionStorage.setItem("realplatform.contactList.v1", JSON.stringify(kept));
      expect(recallContactList("owner", "k9")).toMatchObject({ page: 0 });
      expect(recallContactList("owner", "k8")).toMatchObject({ page: 2 });
    });

    it("signing out forgets every remembered list", () => {
      realHook.use = true;
      at("/dashboard/contacts");
      state.serve = () => paged(people(60), "Exhausted");
      const { rerender } = render(<ContactWorkspace />);
      sortedSecondPage();
      expect(stored()?.lists).toHaveLength(1);
      state.signedIn = false;
      rerender(<ContactWorkspace />);
      expect(stored()).toBeNull();
    });
  });

  it("a click on a row keeps that person open, even when the list changes before their page arrives", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = (args) => paged(args.search ? people(60).slice(5) : people(60), "Exhausted");
    render(<ContactWorkspace />);
    // The first person is shown on the right; typing, then clicking that row at once.
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
    fireEvent.change(searchBox(), { target: { value: "person" } });
    const row = index().getByText("Person 1").closest("a")!;
    row.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(row);
    // The search lands first, and its first match is someone else.
    act(() => { vi.advanceTimersByTime(300); });
    expect(index().queryByText("Person 1")).not.toBeInTheDocument();
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
  });

  it("a clicked row is not left showing a person the address never reached: the pin lasts only a moment", () => {
    vi.useFakeTimers();
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(60), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);
    const row = (name: string) => index().getByText(name).closest("a")!;
    // A visit that never lands (cancelled, or far too slow): the click shows the person for a moment only.
    row("Person 3").addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(row("Person 3"));
    expect(screen.getByText("Open contact: c2")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1999); });
    expect(screen.getByText("Open contact: c2")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByText("Open contact: c0")).toBeInTheDocument();
    expect(row("Person 1")).toHaveAttribute("aria-current", "page");

    // A visit that lands: the person stays, now because the address names them.
    row("Person 5").addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(row("Person 5"));
    at("/dashboard/contacts/c4");
    rerender(<ContactWorkspace selectedId={"c4" as never} />);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText("Open contact: c4")).toBeInTheDocument();
  });

  it("a person link opened in a new tab carries the list, and the list takes it from there", () => {
    realHook.use = true;
    at("/dashboard/contacts/c52?page=2");
    state.params = "page=2";
    state.serve = () => paged(people(60), "Exhausted");
    render(<ContactWorkspace selectedId={"c52" as never} />);
    expect(index().getByText("51–60 of 60")).toBeInTheDocument();
    expect(index().getByText("Person 53").closest("a")).toHaveAttribute("href", "/dashboard/contacts/c52?page=2");
  });

  it("a link with ?new=true opens the add form", () => {
    realHook.use = true;
    at("/dashboard/contacts");
    state.serve = () => paged(people(60), "Exhausted");
    const { rerender } = render(<ContactWorkspace />);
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
