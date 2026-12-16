import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import DealsPage from "@/app/(dashboard)/dashboard/transactions/page";
import { CLOSING_PARTLY } from "@/components/dashboard/deal-form";
import NewDealPage from "@/app/(dashboard)/dashboard/transactions/new/page";
import { ContactDeals } from "@/components/dashboard/contact-deals";
import type { Id } from "../../convex/_generated/dataModel";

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
  /** Set, a save waits for it. */
  held: null as Promise<void> | null,
  calls: [] as { name: string; args: unknown }[],
  push: vi.fn(),
  /** What follows the "?" of the new deal page's address, the person it names, and a person's own deals. */
  address: "",
  listeners: new Set<() => void>(),
  person: undefined as unknown,
  theirs: undefined as unknown,
  /** The deals a person is on as someone other than the client. */
  alsoOn: { rows: [], more: false } as unknown,
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listen = (heard: () => void) => {
    state.listeners.add(heard);
    return () => void state.listeners.delete(heard);
  };
  return {
    useRouter: () => ({
      push: state.push,
      // The Deals page keeps what it shows in its address.
      replace: (to: string) => {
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
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.held) await state.held;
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
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "transactions:clientFromAddress") return state.person;
    if (name === "transactions:forContact") return state.theirs;
    if (name === "dealPeople:forContact") return state.alsoOn;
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
  Object.assign(state, { serve: () => ({ results: [], status: "Exhausted" }), loads: [], asked: [], role: "owner", pick: undefined, failure: null, held: null, calls: [], address: "", person: undefined, theirs: undefined, alsoOn: { rows: [], more: false } });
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
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Under contract (3)", "Active (1)"]);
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

  it("a closed deal says the day it was closed first, and the planned closing date after it only when that was another day", () => {
    state.serve = () => ({
      status: "Exhausted",
      results: [
        deal("Late", { status: "closed", closingDate: day("2027-01-21"), closedAt: new Date(2026, 11, 14, 15, 0).getTime() }),
        deal("OnTime", { status: "closed", closingDate: day("2026-12-14"), closedAt: new Date(2026, 11, 14, 9, 0).getTime() }),
        deal("Old", { status: "closed", closingDate: day("2026-11-01") }),
      ],
    });
    render(<DealsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    const [late, onTime, old] = screen.getAllByRole("listitem");
    expect(late).toHaveTextContent("Closed on Dec 14, 2026");
    expect(late).toHaveTextContent("Had been planned for Jan 21, 2027");
    expect(late.textContent!.indexOf("Closed on")).toBeLessThan(late.textContent!.indexOf("Had been planned for"));
    expect(onTime).toHaveTextContent("Closed on Dec 14, 2026");
    expect(onTime).not.toHaveTextContent("Had been planned for");
    expect(old).toHaveTextContent("Closing date: Nov 1, 2026");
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
    // The list chosen is kept in the address: a fresh page starts at Open.
    state.address = "";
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

describe("a person's deals, on their page", () => {
  const person = () => <ContactDeals contactId={"c1" as Id<"contacts">} />;

  it("shows each with its status, dates, what is late and its document links", () => {
    state.theirs = {
      more: false,
      deals: [
        {
          ...deal("Soon", { closingDate: day("2026-12-12"), price: 410000, late: 2 }), moreDocuments: true,
          documents: [{ _id: "d1", name: "Contract", url: "https://files.test/1" }, { _id: "d2", name: "Old scan", url: "" }, { _id: "d3", name: "Uploaded", url: "", uploaded: true }],
        },
        { ...deal("Done", { status: "closed", type: "seller", closingDate: day("2026-11-01") }), moreDocuments: false, documents: [] },
      ],
    };
    render(person());
    const [soon, done] = screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.closest("li") as HTMLElement);
    expect(soon).toHaveTextContent("Under contract · Buyer");
    expect(soon).toHaveTextContent("Closing Dec 12, 2026 (in 2 days)");
    expect(soon).toHaveTextContent("2 late");
    expect(within(soon).getByRole("link", { name: "Soon St" })).toHaveAttribute("href", "/dashboard/transactions/Soon");
    expect(within(soon).getByRole("link", { name: "Contract (opens in a new tab)" })).toHaveAttribute("href", "https://files.test/1");
    expect(within(soon).getByRole("link", { name: "Uploaded (opens in a new tab)" })).toHaveAttribute("href", "/dashboard/transactions/files/d3");
    expect(within(soon).queryByRole("link", { name: /Old scan/ })).toBeNull();
    expect(soon).toHaveTextContent("Old scan (this link cannot be opened)");
    expect(soon).toHaveTextContent("These are the newest 3. The rest are on the deal’s page.");
    expect(done).toHaveTextContent("Closed · Seller");
    expect(within(done).queryByRole("heading", { name: "Documents" })).toBeNull();
    expect(screen.queryByText(/to see the rest/)).toBeNull();
  });

  it("says when there are none or more, and only someone who can edit can start one", () => {
    const { rerender } = render(person());
    expect(screen.getByRole("status")).toHaveTextContent("Loading their deals…");
    state.theirs = { more: false, deals: [] };
    rerender(person());
    expect(screen.getByText("No deals with this person yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a deal" })).toHaveAttribute("href", "/dashboard/transactions/new?contact=c1");
    state.theirs = { more: true, deals: [{ ...deal("Soon"), moreDocuments: false, documents: [] }] };
    state.role = "assistant";
    rerender(person());
    expect(screen.getByText(/^These are the newest 1\./)).toHaveTextContent("Search for this person in Deals to see the rest.");
    expect(screen.queryByRole("link", { name: "Start a deal" })).toBeNull();
    expect(screen.getByText("Only people who can edit can start a deal.")).toBeInTheDocument();
  });

  it("lists the deals they are on as someone other than the client, with what they are there", () => {
    state.theirs = { more: false, deals: [] };
    state.alsoOn = {
      more: true,
      rows: [
        { dealId: "t2", propertyAddress: "2 A St", status: "pending", roles: ["Lender", "Appraiser"] },
        { dealId: "t1", propertyAddress: "1 A St", status: "closed", roles: ["Lender"] },
      ],
    };
    render(person());
    expect(screen.queryByText("No deals with this person yet.")).toBeNull();
    expect(screen.getByText("Not the client on any deal yet.")).toBeInTheDocument();
    const list = within(screen.getByRole("list", { name: "Also on these deals" }));
    const [first, second] = list.getAllByRole("listitem");
    expect(within(first).getByRole("link", { name: "2 A St" })).toHaveAttribute("href", "/dashboard/transactions/t2");
    expect(first).toHaveTextContent("Lender, Appraiser · Under contract");
    expect(second).toHaveTextContent("Lender · Closed");
    // As many as were listed: the newest, with more not listed.
    expect(screen.getByText("These are the newest 2 they are on.")).toBeInTheDocument();
  });

  it("with both lists empty, says there are none and offers to start one", () => {
    state.theirs = { more: false, deals: [] };
    render(person());
    expect(screen.getByText("No deals with this person yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a deal" })).toHaveAttribute("href", "/dashboard/transactions/new?contact=c1");
    expect(screen.queryByText(/These are the newest/)).toBeNull();
    expect(screen.queryByText("Also on these deals")).toBeNull();
  });

  it("with more not listed and none here, never says there are none, nor that these are the newest", () => {
    state.theirs = { more: true, deals: [] };
    state.alsoOn = { more: true, rows: [] };
    render(person());
    expect(screen.queryByText("No deals with this person yet.")).toBeNull();
    expect(screen.queryByText("Not the client on any deal yet.")).toBeNull();
    expect(screen.queryByText(/These are the newest/)).toBeNull();
    expect(screen.getByText(/^Their deals could not be listed here\./)).toHaveTextContent(
      "Their deals could not be listed here. Search for this person in Deals to see them.",
    );
    expect(screen.getByText("Deals they are on as someone other than the client could not be listed here either.")).toBeInTheDocument();
  });

  it("with only the deals they are on as someone else not listed, says so, and not that there are none", () => {
    state.theirs = { more: false, deals: [] };
    state.alsoOn = { more: true, rows: [] };
    render(person());
    expect(screen.queryByText("No deals with this person yet.")).toBeNull();
    expect(screen.getByText("Not the client on any deal yet.")).toBeInTheDocument();
    expect(screen.getByText("Deals they are on as someone other than the client could not be listed here.")).toBeInTheDocument();
  });

  it("waits for both lists before saying there are none", () => {
    state.theirs = { more: false, deals: [] };
    state.alsoOn = undefined;
    render(person());
    expect(screen.getByRole("status")).toHaveTextContent("Loading their deals…");
    expect(screen.queryByText("No deals with this person yet.")).toBeNull();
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

  it("a red line goes as soon as its box would do, and a closing date only partly typed is refused at its box", () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false };
    render(<NewDealPage />);
    start();
    fill("Property address", "14 Heron Lane");
    expect(screen.queryByText("Enter the property address.")).toBeNull();
    expect(screen.getByLabelText("Property address")).not.toHaveAttribute("aria-invalid");
    // Another box's line stays until that box would do.
    expect(screen.getByText("Choose the client this deal is for.")).toBeInTheDocument();
    fill("Client", "c1");
    expect(screen.queryByText("Choose the client this deal is for.")).toBeNull();
    const closingBox = screen.getByLabelText("Closing date (optional)");
    fill("Closing date (optional)", "2027-03-01");
    Object.defineProperty(closingBox, "validity", { configurable: true, value: { badInput: true, valid: false } });
    fill("Closing date (optional)", "");
    start();
    expect(screen.getByText(CLOSING_PARTLY)).toBeInTheDocument();
    expect(closingBox).toHaveFocus();
    expect(state.calls).toEqual([]);
    Object.defineProperty(closingBox, "validity", { configurable: true, value: { badInput: false, valid: true } });
    fill("Closing date (optional)", "2027-03-02");
    expect(screen.queryByText(CLOSING_PARTLY)).toBeNull();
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
      { name: "transactions:create", args: { contactId: "c1", propertyAddress: "1 Palm Way", type: "seller", price: 410000, closingDate: day("2027-01-15"), notes: undefined, status: "active" } },
    ]);
  });

  it("asks where it is now, so an accepted offer starts under contract, without a second step", async () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false };
    render(<NewDealPage />);
    const stage = screen.getByLabelText("Where is it now?");
    expect(within(stage).getAllByRole("option").map((o) => o.textContent)).toEqual(["Working on it, not under contract yet", "Already under contract"]);
    expect(stage).toHaveValue("active");
    expect(stage).toHaveAccessibleDescription("An accepted offer is already under contract. You can change this on the deal later.");
    fill("Client", "c1");
    fill("Property address", "1 Palm Way");
    fill("Where is it now?", "pending");
    start();
    await waitFor(() => expect(state.calls).toMatchObject([{ name: "transactions:create", args: { status: "pending" } }]));
  });

  it("nothing on it can be changed while it is being started, nor after, until the deal's page opens", async () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false };
    render(<NewDealPage />);
    fill("Client", "c1");
    fill("Property address", "1 Palm Way");
    const boxes = () => ["Property address", "Price (optional)", "Closing date (optional)", "Notes (optional)"].map((label) => screen.getByLabelText(label));
    for (const box of boxes()) expect(box).not.toHaveAttribute("readonly");
    start();
    const locked = () => {
      for (const box of boxes()) expect(box).toHaveAttribute("readonly");
      for (const list of ["Client", "Who you represent"]) expect(screen.getByLabelText(list)).toBeDisabled();
    };
    locked();
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions/t9"));
    locked();
  });

  it("with something typed, a link away and closing the tab ask first; with nothing typed, or once it is started, neither does", async () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false };
    render(<NewDealPage />);
    const closing = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    const asks = () => screen.queryByRole("alertdialog", { name: "Leave with changes not saved?" });
    const away = () => fireEvent.click(screen.getByRole("link", { name: "Back to deals" }));
    expect(closing()).toBe(false);
    fill("Property address", "1 Palm Way");
    expect(closing()).toBe(true);
    away();
    expect(asks()).toHaveTextContent("What you typed for this deal is lost if you leave now.");
    fireEvent.click(screen.getByRole("button", { name: "Stay here" }));
    expect(screen.getByLabelText("Property address")).toHaveValue("1 Palm Way");
    expect(state.push).not.toHaveBeenCalled();
    fill("Property address", "");
    expect(closing()).toBe(false);
    fill("Client", "c1");
    fill("Property address", "1 Palm Way");
    // On its way it is not lost, and the question says so.
    let answer = () => {};
    state.held = new Promise((done) => (answer = done));
    start();
    await waitFor(() => expect(state.calls).toHaveLength(1));
    away();
    expect(asks()).toHaveTextContent("This deal is still being started. If you leave now, you may not see whether it worked.");
    fireEvent.click(screen.getByRole("button", { name: "Stay here" }));
    answer();
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions/t9"));
    expect(closing()).toBe(false);
  });

  it("a match already found in the contact search cannot change the client while it is being started", async () => {
    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana" }], more: true };
    state.serve = () => ({ results: [{ _id: "c2", primaryName: "Zoe Park" }], status: "Exhausted" });
    render(<NewDealPage />);
    fill("Client", "c1");
    fill("Property address", "1 Palm Way");
    fireEvent.click(screen.getByRole("button", { name: "Not in the list? Search all your contacts" }));
    fireEvent.change(screen.getByLabelText("Search for the client"), { target: { value: "zoe" } });
    const match = await screen.findByRole("button", { name: "Zoe Park" });
    start();
    fireEvent.click(match);
    expect(screen.getByLabelText("Client")).toHaveValue("c1");
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions/t9"));
    expect(state.calls).toMatchObject([{ name: "transactions:create", args: { contactId: "c1" } }]);
  });

  it("from a person's page they are already chosen, even past the first 500 in the list, and Back and Cancel go to them", async () => {
    Object.assign(state, { address: "contact=c9", pick: { contacts: [{ _id: "c1", primaryName: "Dana" }], more: true } });
    const { rerender } = render(<NewDealPage />);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    state.person = { _id: "c9", primaryName: "Zoe Park" };
    rerender(<NewDealPage />);
    expect(screen.getByLabelText("Client")).toHaveValue("c9");
    expect(within(screen.getByLabelText("Client")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a person", "Zoe Park", "Dana"]);
    expect(screen.getByRole("link", { name: "Back to Zoe Park" })).toHaveAttribute("href", "/dashboard/contacts/c9?show=deals");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(state.push).toHaveBeenLastCalledWith("/dashboard/contacts/c9?show=deals");
    fill("Property address", "1 Palm Way");
    start();
    await waitFor(() => expect(state.push).toHaveBeenLastCalledWith("/dashboard/transactions/t9"));
    expect(state.calls).toMatchObject([{ name: "transactions:create", args: { contactId: "c9", propertyAddress: "1 Palm Way" } }]);
  });

  it("from the page of a person deleted since, it says so and nobody is chosen", () => {
    Object.assign(state, { address: "contact=c9", person: null, pick: { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false } });
    render(<NewDealPage />);
    expect(screen.getByText("That person is no longer in your contacts. Choose someone else.")).toBeInTheDocument();
    expect(screen.getByLabelText("Client")).toHaveValue("");
    expect(screen.getByRole("link", { name: "Back to deals" })).toHaveAttribute("href", "/dashboard/transactions");
  });

  it("keeps what was typed when it is refused, and points to Contacts when the person is not there", async () => {
    state.pick = { contacts: [], more: false };
    render(<NewDealPage />);
    expect(screen.getByText(/You have no contacts yet/)).toBeInTheDocument();
    // In a tab of its own: what is typed here stays, and nothing is asked.
    const contacts = screen.getByRole("link", { name: "Add them to your contacts in a new tab" });
    expect(contacts).toHaveAttribute("href", "/dashboard/contacts?new=true");
    expect(contacts).toHaveAttribute("target", "_blank");
    expect(contacts).toHaveAttribute("rel", expect.stringContaining("noopener"));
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
