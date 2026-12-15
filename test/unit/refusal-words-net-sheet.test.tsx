import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { NetSheetSection } from "@/components/dashboard/property-net-sheet";
import type { Id } from "../../convex/_generated/dataModel";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/** Net sheet: a refusal's own words reach the agent however the backend sends them. */
const state = vi.hoisted(() => ({ error: null as Error | null, sheet: null as unknown }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = () => async () => {
    if (state.error) throw state.error;
    return null;
  };
  return {
    useMutation: call,
    useAction: call,
    useConvexAuth: () => ({ isAuthenticated: true }),
    usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "netSheets:get") return state.sheet;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.error = null;
  state.sheet = null;
  window.sessionStorage.clear();
});

const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty", licenseNumber: "SL123" };
const house = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904", listPrice: 400000 };
const sheet = {
  salePriceCents: 42_500_000,
  lines: [
    { amountCents: 50_000, credit: false, key: "a", label: "Repairs" },
    { credit: false, key: "b", label: "Commission", percentHundredths: 600 },
  ],
  updatedAt: 100,
};
const section = () => within(screen.getByRole("region", { name: "Seller net sheet" }));

describe("net sheet: a refused save says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.sheet = sheet;
    render(<NetSheetSection property={house} agent={agent} canEdit />);
    fireEvent.change(section().getByLabelText("Sale price"), { target: { value: "430,000" } });
    state.error = error(ROLE_WORDS);
    fireEvent.click(section().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(shown === "words" ? ROLE_WORDS : "The net sheet could not be saved. Try again.");
    expect(section().getByLabelText("Sale price")).toHaveValue("430,000");
  });
});
