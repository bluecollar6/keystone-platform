import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/** A property's page: a refusal's own words reach the agent however the backend sends them. */
const state = vi.hoisted(() => ({ error: null as Error | null, workspace: undefined as unknown }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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
    if (name === "properties:get") return state.workspace;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.error = null;
  state.workspace = undefined;
});

function workspace() {
  const property = {
    _id: "p1" as Id<"properties">,
    address: "12 Palm Way",
    city: "Cape Coral",
    stage: "prospect" as const,
    listPrice: 400000,
    photoCount: 0,
    photosReadCount: 0,
    completedSteps: [] as string[],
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

describe("a property's page: a refused tick says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.workspace = workspace();
    state.error = error(ROLE_WORDS);
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Listing agreement signed" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(shown === "words" ? ROLE_WORDS : "That step could not be updated. Try again.");
  });
});
