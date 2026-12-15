import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { OffersSection } from "@/components/dashboard/property-offers";
import type { Id } from "../../convex/_generated/dataModel";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/** Offers: a refusal's own words reach the agent however the backend sends them. */
const state = vi.hoisted(() => ({ error: null as Error | null, offers: [] as unknown }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = () => async () => {
    if (state.error) throw state.error;
    return "new-offer-id";
  };
  return {
    useMutation: call,
    useAction: call,
    useConvexAuth: () => ({ isAuthenticated: true }),
    usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    if (args === "skip") return undefined;
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "propertyOffers:list") return state.offers;
    if (name === "propertyShowings:list") return [];
    if (name === "propertyShowings:ids") return [];
    if (name === "netSheets:get") return null;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.error = null;
  state.offers = [];
  window.sessionStorage.clear();
});

const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" };
const house = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904" };
const offer = {
  _id: "o1",
  label: "Offer 1",
  priceCents: 42_500_000,
  earnestMoneyCents: 1_000_000,
  contingencies: { appraisal: false, financing: false, inspection: false, saleOfBuyersHome: false },
  updatedAt: 100,
};
const editor = () => within(screen.getByRole("form"));

describe("offers: a refused save says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.offers = [offer];
    render(<OffersSection property={house} agent={agent} canEdit />);
    fireEvent.click(within(screen.getByRole("region", { name: "Offers" })).getAllByRole("button", { name: "Edit Offer 1" })[0]);
    fireEvent.change(editor().getByLabelText("Offer price"), { target: { value: "430,000" } });
    state.error = error(ROLE_WORDS);
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(shown === "words" ? ROLE_WORDS : "The offer could not be saved. Try again.");
    expect(editor().getByLabelText("Offer price")).toHaveValue("430,000");
  });
});
