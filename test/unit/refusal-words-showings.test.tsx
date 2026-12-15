import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { ShowingsSection } from "@/components/dashboard/property-showings";
import type { Id } from "../../convex/_generated/dataModel";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/** Showings: a refusal's own words reach the agent however the backend sends them. */
const state = vi.hoisted(() => ({ error: null as Error | null }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = () => async () => {
    if (state.error) throw state.error;
    return "new-showing-id";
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
    if (name === "propertyShowings:list") return [];
    if (name === "propertyShowings:ids") return [];
    if (name === "propertyOffers:list") return [];
    if (name === "netSheets:get") return null;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 8, 13, 37, 42));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  state.error = null;
  window.sessionStorage.clear();
});

const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" };
const house = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904" };

describe("showings: a refused save says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.error = error(ROLE_WORDS);
    render(<ShowingsSection property={house} agent={agent} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.click(within(screen.getByRole("form")).getByRole("button", { name: "Log this showing" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(shown === "words" ? ROLE_WORDS : "The showing could not be saved. Try again.");
  });
});
