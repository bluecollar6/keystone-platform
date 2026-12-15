import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import type * as Readiness from "@/lib/feature-readiness";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * A house under contract starts its deal from its own page (queue #23): the "Open the deal checklist" step links to a
 * new deal for this house, or to the deal it has. With Deals switched off, the step is as it was.
 */
const state = vi.hoisted(() => ({ workspace: undefined as unknown, role: "owner", deals: true }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/feature-readiness", async (original) => {
  const actual = await original<typeof Readiness>();
  return { ...actual, featureOn: (key: Parameters<typeof actual.featureOn>[0]) => (key === "transactions" ? state.deals : actual.featureOn(key)) };
});
vi.mock("convex/react", () => {
  const call = () => async () => null;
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
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:get") return state.workspace;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.workspace = undefined;
  state.role = "owner";
  state.deals = true;
});

function workspace(transactionId?: string) {
  const property = {
    _id: "p1" as Id<"properties">,
    address: "12 Palm Way",
    city: "Cape Coral",
    stage: "under_contract" as const,
    listPrice: 400000,
    photoCount: 0,
    photosReadCount: 0,
    completedSteps: [] as string[],
    ...(transactionId ? { transactionId } : {}),
  };
  return {
    property,
    photos: [],
    seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" },
    steps: stepsFor(property),
    progress: stageProgress(property),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
}

const step = () => screen.getByText("Open the deal checklist").closest("li")!;
const open = () => render(<PropertyWorkspace id={"p1" as Id<"properties">} />);

describe("a house under contract and its deal", () => {
  it("with no deal yet: Start the deal, for this house; no 'Tool coming soon'", () => {
    state.workspace = workspace();
    open();
    expect(within(step()).getByRole("link", { name: "Start the deal" })).toHaveAttribute("href", "/dashboard/transactions/new?property=p1");
    expect(within(step()).queryByText("Tool coming soon")).toBeNull();
    expect(step()).toHaveTextContent("Open the deal checklist (not done yet)");
  });

  it("with a deal: the step is done, and Open the deal goes to it", () => {
    state.workspace = workspace("t9");
    open();
    expect(step()).toHaveTextContent("Open the deal checklist (done)");
    expect(within(step()).getByRole("link", { name: "Open the deal" })).toHaveAttribute("href", "/dashboard/transactions/t9");
    expect(within(step()).queryByRole("link", { name: "Start the deal" })).toBeNull();
  });

  it("with Deals switched off: word for word as before, and no link", () => {
    state.deals = false;
    for (const id of [undefined, "t9"]) {
      state.workspace = workspace(id);
      open();
      expect(step().textContent).toBe(
        `Open the deal checklist${id ? " (done)" : " (not done yet)"}Tool coming soonDeadlines and documents from contract to closing.`,
      );
      expect(within(step()).queryByRole("link")).toBeNull();
      cleanup();
    }
  });

  it("someone who may only look: no Start the deal; Open the deal is still there", () => {
    state.role = "viewer";
    state.workspace = workspace();
    open();
    expect(within(step()).queryByRole("link")).toBeNull();
    cleanup();
    state.workspace = workspace("t9");
    open();
    expect(within(step()).getByRole("link", { name: "Open the deal" })).toHaveAttribute("href", "/dashboard/transactions/t9");
  });
});
