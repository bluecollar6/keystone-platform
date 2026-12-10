import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import DealsPage from "@/app/(dashboard)/dashboard/transactions/page";
import NewDealPage from "@/app/(dashboard)/dashboard/transactions/new/page";

const day = (iso: string) => Date.parse(iso);
type Args = { status: string; dated?: boolean; search?: string; today: string };
type Served = { results: unknown[]; status: string };
const state = vi.hoisted(() => ({
  serve: (_args: Args): Served => ({ results: [], status: "Exhausted" }),
  loads: [] as Args[],
  asked: [] as Args[],
  role: "owner",
  pick: undefined as unknown,
  failure: null as Error | null,
  calls: [] as { name: string; args: unknown }[],
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.failure) throw state.failure;
    return "t9";
  },
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: (_ref: unknown, args: Args | "skip") => {
    if (args === "skip") return { results: [], status: "LoadingFirstPage", loadMore: () => {} };
    state.asked.push(args);
    return { ...state.serve(args), loadMore: () => state.loads.push(args) };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "contacts:pickList") return state.pick;
    return undefined;
  },
}));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 10, 20, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  Object.assign(state, { serve: () => ({ results: [], status: "Exhausted" }), loads: [], asked: [], role: "owner", pick: undefined, failure: null, calls: [] });
});

const deal = (id: string, more: object = {}) => ({
  _id: id, propertyAddress: `${id} St`, type: "buyer", status: "pending", contactId: "c1", contactName: "Dana", contactGone: false,
  done: 3, total: 20, late: 0, ...more,
});

describe("the deals list", () => {
  it("shows deals under contract first, dated before undated, with true numbers and no total of prices", () => {
    state.serve = ({ status, dated }) => ({
      status: "Exhausted",
      results:
        status === "pending"
          ? dated
            ? [deal("Soon", { closingDate: day("2026-12-12"), price: 410000, late: 2 }), deal("Passed", { closingDate: day("2026-12-09"), price: 500000 })]
            : [deal("Undated", { type: "dual", nextDue: day("2026-12-15") })]
          : dated ? [] : [deal("Early", { status: "active" })],
    });
    render(<DealsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Deals" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Pending (3)", "Active (1)"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Soon St", "Passed St", "Undated St", "Early St"]);
    expect(screen.getByRole("link", { name: "Soon St" })).toHaveAttribute("href", "/dashboard/transactions/Soon");
    const [soon, passed, undated] = screen.getAllByRole("listitem");
    expect(soon).toHaveTextContent("$410,000");
    expect(soon).toHaveTextContent("Closing Dec 12, 2026 (in 2 days)");
    expect(soon).toHaveTextContent("3 of 20 checklist items done");
    expect(soon).toHaveTextContent("2 late");
    expect(passed).toHaveTextContent("The closing date, Dec 9, 2026, has passed");
    expect(undated).toHaveTextContent("Dana · Both sides");
    expect(undated).toHaveTextContent("No closing date yet");
    expect(undated).toHaveTextContent("Next date: Dec 15, 2026");
    expect(document.body).not.toHaveTextContent(/Volume|Portfolio|910,000/);
    expect(state.asked.every((args) => args.today === "2026-12-10")).toBe(true);
  });

  it("says what is not there yet, for each list, and how a deal gets there", () => {
    render(<DealsPage />);
    expect(screen.getByRole("heading", { name: "No open deals" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New deal" })).toHaveAttribute("href", "/dashboard/transactions/new");
    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    expect(screen.getByRole("button", { name: "Closed" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "No closed deals" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Canceled" }));
    expect(screen.getByRole("heading", { name: "No canceled deals" })).toBeInTheDocument();
  });

  it("shows more on request, gives no number until every deal is there, and never calls it empty while looking", async () => {
    const many = Array.from({ length: 25 }, (_, n) => deal(`D${n}`, { status: "closed", closingDate: day("2026-11-01") }));
    state.serve = () => ({ status: "CanLoadMore", results: many });
    render(<DealsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    state.loads = [];
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^Closed$/);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Closing date: Nov 1, 2026");
    fireEvent.click(screen.getByRole("button", { name: "Show more closed deals" }));
    await waitFor(() => expect(state.loads).toHaveLength(1));
    cleanup();
    state.serve = () => ({ status: "LoadingFirstPage", results: [] });
    render(<DealsPage />);
    expect(screen.queryByText("No open deals")).not.toBeInTheDocument();
    expect(screen.getAllByText("Loading your deals…").length).toBeGreaterThan(0);
  });

  it("searches on the server, keeps looking through short pages, and says plainly when nothing matches", async () => {
    render(<DealsPage />);
    const box = screen.getByLabelText("Search by address or client");
    expect(box).not.toHaveAttribute("placeholder");
    state.serve = ({ search }) => (search ? { status: "CanLoadMore", results: [] } : { status: "Exhausted", results: [] });
    fireEvent.change(box, { target: { value: " palm " } });
    await waitFor(() => expect(state.loads.some((args) => args.search === "palm")).toBe(true));
    expect(screen.queryByText(/None of your open deals/)).not.toBeInTheDocument();
    // Which list it looks through is said before anything is missing from it.
    expect(screen.getByText("Searching your open deals only. Choose another list above to search that one.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    expect(screen.getByText(/^Searching your closed deals only\./)).toBeInTheDocument();
    cleanup();
    state.serve = () => ({ status: "Exhausted", results: [] });
    render(<DealsPage />);
    fireEvent.change(screen.getByLabelText("Search by address or client"), { target: { value: "palm" } });
    expect(await screen.findByText(/None of your open deals has “palm”/)).toBeInTheDocument();
  });

  it("gives someone who can only look no way to start one", () => {
    state.role = "assistant";
    render(<DealsPage />);
    expect(screen.queryByRole("link", { name: "New deal" })).not.toBeInTheDocument();
    expect(screen.getByText("Only people who can edit can start or change a deal.")).toBeInTheDocument();
    cleanup();
    render(<NewDealPage />);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByText("Only people who can edit can start a deal.")).toBeInTheDocument();
  });
});

describe("starting a deal", () => {
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const start = () => fireEvent.click(screen.getByRole("button", { name: "Start the deal" }));

  it("says what is missing beside each box, has no grey text, and asks the side only once", () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false };
    render(<NewDealPage />);
    start();
    expect(screen.getByText("Choose the client this deal is for.")).toBeInTheDocument();
    expect(screen.getByText("Enter the property address.")).toBeInTheDocument();
    expect(screen.getByLabelText("Client")).toHaveFocus();
    fill("Price (optional)", "400k");
    start();
    expect(screen.getByText("Enter a price above $0 and up to $999,999,999, like 412,345, or leave it empty.")).toBeInTheDocument();
    for (const box of screen.getAllByRole("textbox")) expect(box).not.toHaveAttribute("placeholder");
    expect(screen.queryByLabelText("Checklist")).not.toBeInTheDocument();
    expect(within(screen.getByLabelText("Who you represent")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Buyer", "Seller", "Both sides"]);
    expect(state.calls).toEqual([]);
  });

  it("starts it and opens it", async () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false };
    render(<NewDealPage />);
    fill("Client", "c1");
    fill("Property address", " 1 Palm Way ");
    fill("Price (optional)", "$410,000");
    fill("Closing date (optional)", "2027-01-15");
    fill("Who you represent", "seller");
    start();
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions/t9"));
    expect(state.calls).toEqual([
      { name: "transactions:create", args: { contactId: "c1", propertyAddress: "1 Palm Way", type: "seller", price: 410000, closingDate: day("2027-01-15"), notes: undefined } },
    ]);
  });

  it("keeps what was typed when it is refused, and points to Contacts when the person is not there", async () => {
    state.pick = { contacts: [], more: false };
    render(<NewDealPage />);
    expect(screen.getByText(/You have no contacts yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add them to your contacts first" })).toHaveAttribute("href", "/dashboard/contacts?new=true");
    cleanup();
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: true };
    state.failure = new Error("[CONVEX M(transactions:create)] Server Error\nUncaught Error: That person is no longer in your contacts. Choose someone else.\n    at handler (x)");
    render(<NewDealPage />);
    expect(screen.getByRole("button", { name: "Not in the list? Search all your contacts" })).toBeInTheDocument();
    fill("Client", "c1");
    fill("Property address", "1 Palm Way");
    start();
    expect(await screen.findByRole("alert")).toHaveTextContent("That person is no longer in your contacts. Choose someone else.");
    expect(screen.getByLabelText("Property address")).toHaveValue("1 Palm Way");
    expect(state.push).not.toHaveBeenCalled();
    // The live service hides the server's own words, so the screen's own line has to say what to check.
    state.failure = new Error("[CONVEX M(transactions:create)] [Request ID: 1] Server Error");
    start();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("The deal could not be started. Check that the client is still in your contacts, then try again."),
    );
    fill("Notes (optional)", "x".repeat(10_000));
    expect(screen.getByText(/The notes are full: 10,000 characters/)).toBeInTheDocument();
  });
});
