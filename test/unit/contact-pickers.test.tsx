import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import TasksPage from "@/app/(dashboard)/dashboard/tasks/page";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";

const state = vi.hoisted(() => ({
  pick: undefined as unknown,
  setup: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  pagedArgs: [] as unknown[],
  search: "",
  // The server's side of the paged search: answers by the search sent.
  serve: (_args: Record<string, unknown>) => ({ results: [] as unknown[], status: "Exhausted", loadMore: () => {} }),
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
// The address as Next gives it, which can be ahead of the browser's address bar.
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.search) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    return null;
  },
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: (_ref: unknown, args: unknown) => {
    state.pagedArgs.push(args);
    return state.serve(args as Record<string, unknown>);
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:list" || name === "tasksCrud:listUpcoming" || name === "properties:list") return [];
    if (name === "tasksCrud:board") return { tasks: [], more: { open: false, done: false } };
    if (name === "contacts:pickList") return state.pick;
    if (name === "contacts:setupProgress") return state.setup;
    // With Deals on, the task form also offers the open deals: none here.
    if (name === "transactions:pickList") return { deals: [], more: false };
    return undefined;
  },
}));
// Today asks for the deals' dates once Deals is switched on: none here, so the switch changes nothing in these tests.
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  state.pick = undefined;
  state.setup = undefined;
  state.calls = [];
  state.pagedArgs = [];
  state.search = "";
  state.serve = () => ({ results: [], status: "Exhausted", loadMore: () => {} });
});

const first500 = Array.from({ length: 500 }, (_, i) => ({ _id: `c${i}`, primaryName: `Aow ${String(i).padStart(3, "0")}` }));
const zelda = { _id: "zelda", _creationTime: 1, primaryName: "Zelda Young", primaryEmail: "zelda@example.com" };

function openNewTask() {
  render(<TasksPage />);
  fireEvent.click(screen.getByRole("button", { name: /New Task/ }));
  fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Call back" } });
}

describe("Tasks: the new task boxes", () => {
  it("A2: no grey text in the title or description; the example and the note are lines under them", () => {
    state.pick = { contacts: [], more: false };
    openNewTask();
    const said = (box: HTMLElement) => document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent;
    const title = screen.getByLabelText(/Title/);
    const description = screen.getByLabelText("Description");
    expect(title).not.toHaveAttribute("placeholder");
    expect(description).not.toHaveAttribute("placeholder");
    expect(said(title)).toBe("For example: Call Pat about the new listing");
    expect(said(description)).toBe("Anything you want to remember. Optional.");
  });
});

describe("Tasks: Link Contact past the first 500", () => {
  it("shows no search link with 500 or fewer contacts", () => {
    state.pick = { contacts: first500.slice(0, 10), more: false };
    openNewTask();
    expect(screen.getByLabelText("Link contact")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not in the list? Search all your contacts" })).not.toBeInTheDocument();
    expect(state.pagedArgs).toEqual([]);
  });

  it("finds Zelda Young past the first 500 and saves her as the linked contact", async () => {
    vi.useFakeTimers();
    state.pick = { contacts: first500, more: true };
    state.serve = (args) =>
      args.search === "zelda"
        ? { results: [zelda], status: "Exhausted", loadMore: () => {} }
        : { results: [], status: "Exhausted", loadMore: () => {} };
    openNewTask();
    fireEvent.click(screen.getByRole("button", { name: "Not in the list? Search all your contacts" }));
    // Nothing is asked of the server until there is something to look for.
    expect(state.pagedArgs).toEqual([]);
    // The first text goes at once; later changes wait 300 ms after the last keystroke.
    fireEvent.change(screen.getByLabelText("Search for a contact"), { target: { value: "zel" } });
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, search: "zel" });
    fireEvent.change(screen.getByLabelText("Search for a contact"), { target: { value: "zelda" } });
    expect(screen.getByText("Still looking through your contacts…")).toBeInTheDocument();
    expect(screen.queryByText("Nobody by that name.")).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(300); });
    expect(state.pagedArgs.at(-1)).toEqual({ sort: "name", descending: false, search: "zelda" });
    fireEvent.click(screen.getByRole("button", { name: "Zelda Young · zelda@example.com" }));
    expect(screen.getByLabelText("Link contact")).toHaveTextContent("Zelda Young");
    // Focus goes back to the picker it filled, not to the page.
    expect(screen.getByLabelText("Link contact")).toHaveFocus();
    vi.useRealTimers();

    fireEvent.click(screen.getByRole("button", { name: "Create Task" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toMatchObject({ name: "tasksCrud:create", args: { title: "Call back", linkedContactId: "zelda" } });
  });

  it("says nobody matches only once everyone has been looked through, and Enter does not send the form", () => {
    vi.useFakeTimers();
    state.pick = { contacts: first500, more: true };
    let status = "LoadingMore";
    state.serve = () => ({ results: [], status, loadMore: () => {} });
    openNewTask();
    fireEvent.click(screen.getByRole("button", { name: "Not in the list? Search all your contacts" }));
    const box = screen.getByLabelText("Search for a contact");
    fireEvent.change(box, { target: { value: "nobody" } });
    act(() => { vi.advanceTimersByTime(300); });
    expect(screen.getByText("Still looking through your contacts…")).toBeInTheDocument();
    // keyDown returns false when the default (sending the form) was prevented.
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(false);
    expect(state.calls).toEqual([]);

    status = "Exhausted";
    fireEvent.change(box, { target: { value: "nobody " } });
    expect(within(box.parentElement!).getByText("Nobody by that name.")).toBeInTheDocument();
  });
});

describe("Today: the first-run contact steps", () => {
  it("ticks off bringing in contacts and tagging someone from setupProgress", () => {
    state.setup = { hasContacts: true, hasTagged: false };
    render(<TestWorkspaceHome />);
    expect(screen.getByText("Bring in your contacts")).toBeInTheDocument();
    expect(screen.getByText(/1 of 4 done/)).toBeInTheDocument();
    cleanup();

    state.setup = { hasContacts: true, hasTagged: true };
    render(<TestWorkspaceHome />);
    expect(screen.getByText(/2 of 4 done/)).toBeInTheDocument();
  });

  it("A6: Add a property goes straight to the add form", () => {
    state.setup = { hasContacts: false, hasTagged: false };
    render(<TestWorkspaceHome />);
    expect(screen.getByRole("link", { name: /Add a property/ })).toHaveAttribute("href", "/dashboard/properties?new=true");
  });

  it("F-1: Today's follow-up link, followed in the app, opens the new task form though the address bar has not changed yet", () => {
    state.setup = { hasContacts: true, hasTagged: true };
    render(<TestWorkspaceHome />);
    // Both of Today's: the first-steps list's, and the one in the empty "Due this week" line.
    const links = screen.getAllByRole("link", { name: "Add a follow-up" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/dashboard/tasks?new=true", "/dashboard/tasks?new=true"]);
    cleanup();
    // As when following that link: Next already says ?new=true; the browser's address still shows Today.
    state.search = "new=true";
    window.history.pushState({}, "", "/dashboard");
    render(<TasksPage />);
    expect(screen.getByRole("button", { name: "Create Task" })).toBeInTheDocument();
    cleanup();
    // Without it, the plain list.
    state.search = "";
    render(<TasksPage />);
    expect(screen.queryByRole("button", { name: "Create Task" })).not.toBeInTheDocument();
    window.history.pushState({}, "", "/");
  });

  it("waits for setupProgress before showing the steps", () => {
    render(<TestWorkspaceHome />);
    expect(screen.queryByText("Bring in your contacts")).not.toBeInTheDocument();
  });
});
