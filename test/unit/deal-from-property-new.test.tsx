import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import NewDealPage from "@/app/(dashboard)/dashboard/transactions/new/page";
import { DEAL_MESSAGES } from "../../convex/lib/deals";

/** New deal started from a house's page (?property=): filled in from the house, linked to it, and back to it. */
const state = vi.hoisted(() => ({
  address: "property=p1",
  house: undefined as unknown,
  pick: { contacts: [{ _id: "c1", primaryName: "Dana" }], more: false } as unknown,
  calls: [] as { name: string; args: unknown }[],
  push: vi.fn(),
  /** Set, a save waits for it. */
  held: null as Promise<void> | null,
  failure: null as Error | null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
  usePathname: () => "/dashboard/transactions/new",
  useSearchParams: () => new URLSearchParams(state.address),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.held) await state.held;
    if (state.failure) throw state.failure;
    return "t9";
  },
  useConvexAuth: () => ({ isAuthenticated: true }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "transactions:houseForNewDeal") return state.house;
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "contacts:pickList") return state.pick;
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(state, { address: "property=p1", house: undefined, calls: [], held: null, failure: null });
});

const HOUSE = { _id: "p1", address: "12 Palm Way, Cape Coral, FL 33904", seller: { _id: "c5", primaryName: "Sam Seller" }, problem: null, dealId: null };

describe("a new deal for a house under contract", () => {
  it("comes filled in from the house, is linked to it when started, and Back goes to the house", async () => {
    state.house = HOUSE;
    render(<NewDealPage />);
    expect(screen.getByLabelText("Property address")).toHaveValue("12 Palm Way, Cape Coral, FL 33904");
    expect(screen.getByLabelText("Client")).toHaveValue("c5");
    expect(within(screen.getByLabelText("Client")).getByRole("option", { name: "Sam Seller" })).toBeInTheDocument();
    expect(screen.getByLabelText("Who you represent")).toHaveValue("seller");
    expect(screen.getByLabelText("Where is it now?")).toHaveValue("pending");
    expect(screen.getByRole("link", { name: "Back to 12 Palm Way, Cape Coral, FL 33904" })).toHaveAttribute("href", "/dashboard/properties/p1");
    fireEvent.click(screen.getByRole("button", { name: "Start the deal" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions/t9"));
    expect(state.calls).toEqual([
      {
        name: "transactions:create",
        args: {
          contactId: "c5",
          propertyAddress: "12 Palm Way, Cape Coral, FL 33904",
          type: "seller",
          price: undefined,
          closingDate: undefined,
          notes: undefined,
          status: "pending",
          propertyId: "p1",
        },
      },
    ]);
  });

  it("while its save is on its way, the house gaining that deal does not swap the form out", async () => {
    state.house = HOUSE;
    let release!: () => void;
    state.held = new Promise((done) => (release = done));
    const { rerender } = render(<NewDealPage />);
    fireEvent.click(screen.getByRole("button", { name: "Start the deal" }));
    // A live backend tells the page the house has its deal before the save itself answers.
    state.house = { ...HOUSE, dealId: "t9" };
    rerender(<NewDealPage />);
    expect(screen.queryByText("This house already has a deal.")).toBeNull();
    expect(screen.getByLabelText("Property address")).toHaveValue("12 Palm Way, Cape Coral, FL 33904");
    release();
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions/t9"));
    expect(screen.queryByText("This house already has a deal.")).toBeNull();
  });

  it("a colleague changing the house while this is typed keeps what was typed; Save then says why", async () => {
    state.house = HOUSE;
    const { rerender } = render(<NewDealPage />);
    fireEvent.change(screen.getByLabelText("Notes (optional)"), { target: { value: "Keys with the neighbor" } });
    state.house = { ...HOUSE, problem: DEAL_MESSAGES.houseArchived };
    rerender(<NewDealPage />);
    expect(screen.getByLabelText("Notes (optional)")).toHaveValue("Keys with the neighbor");
    state.failure = Object.assign(new ConvexError(DEAL_MESSAGES.houseArchived), { message: "[CONVEX M(transactions:create)] [Request ID: 1] Server Error" });
    fireEvent.click(screen.getByRole("button", { name: "Start the deal" }));
    await waitFor(() => expect(screen.getByText(DEAL_MESSAGES.houseArchived)).toBeInTheDocument());
    expect(screen.getByLabelText("Notes (optional)")).toHaveValue("Keys with the neighbor");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("a house that already has a deal: says so, links to it, and offers no form", () => {
    state.house = { ...HOUSE, dealId: "t7" };
    render(<NewDealPage />);
    expect(screen.getByText("This house already has a deal.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open its deal" })).toHaveAttribute("href", "/dashboard/transactions/t7");
    expect(screen.queryByRole("button", { name: "Start the deal" })).toBeNull();
  });

  it("a house that cannot start one says why, and offers no form", () => {
    state.house = { ...HOUSE, problem: DEAL_MESSAGES.houseNotUnderContract };
    render(<NewDealPage />);
    expect(screen.getByText(DEAL_MESSAGES.houseNotUnderContract)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start the deal" })).toBeNull();
  });

  it("a house that is not there (deleted, or another workspace's) says so, and offers the plain form", () => {
    state.house = null;
    render(<NewDealPage />);
    expect(screen.getByText(DEAL_MESSAGES.houseGone)).toBeInTheDocument();
    expect(screen.getByLabelText("Property address")).toHaveValue("");
    expect(screen.getByRole("link", { name: "Back to deals" })).toHaveAttribute("href", "/dashboard/transactions");
    fireEvent.click(screen.getByRole("button", { name: "Start the deal" }));
    expect(state.calls).toEqual([]);
  });
});
