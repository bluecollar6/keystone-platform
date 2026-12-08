import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { nextStep, stageProgress, stepsFor } from "../../convex/lib/propertyStages";

// The open house tool on the property page: the fourth tool on Live, the stage card's link, the checklist step.

const state = vi.hoisted(() => ({
  workspace: undefined as unknown,
  visited: false,
  /** The queries the page asked for, by name. */
  asked: [] as string[],
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "agent-1" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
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
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    if (args === "skip") return undefined;
    state.asked.push(name);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "properties:get") return state.workspace;
    if (name === "propertyOffers:list") return [];
    if (name === "propertyShowings:list") return [];
    if (name === "propertyShowings:ids") return [];
    if (name === "netSheets:get") return null;
    if (name === "openHouseVisits:hasVisits") return state.visited;
    if (name === "openHouseVisits:list") return { visitors: [], full: false, textingSetUp: false };
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.workspace = undefined;
  state.visited = false;
  state.asked = [];
  window.sessionStorage.clear();
});

const house = { _id: "p1", address: "7 Egret Court", city: "Cape Coral", state: "FL", zip: "33904" };
function workspace(stage: string, completedSteps: string[] = []) {
  const property = { ...house, stage, stageChangedAt: 1, photoCount: 0, photosReadCount: 0, completedSteps };
  return {
    property,
    photos: [],
    seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com" },
    steps: stepsFor(property as never),
    progress: stageProgress(property as never),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
}
const draftKey = "realplatform.openHouseDraft.v1:agent-1:p1";

describe("open house on the property page", () => {
  it("is the fourth tool on Live, which still opens on Showings; the stage card jumps to it", async () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} />);
    const row = within(screen.getByRole("group", { name: "Tools for this stage" }));
    expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["Showings", "Net sheet", "Offers", "Open house"]);
    expect(row.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
    // Asked only whether anyone came, never for the list, until the tool is opened.
    expect(state.asked).toContain("openHouseVisits:hasVisits");
    expect(state.asked).not.toContain("openHouseVisits:list");
    const link = screen.getByRole("link", { name: "Open house: who came" });
    expect(link).toHaveAttribute("href", "#open-house");
    fireEvent.click(link);
    await waitFor(() => expect(row.getByRole("button", { name: "Open house" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("heading", { name: "Open house", level: 2 })).toBeInTheDocument();
    expect(state.asked).toContain("openHouseVisits:list");
  });

  it("the checklist step goes to the tool and is still ticked by hand; no count and no 'Next' changes", () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} />);
    fireEvent.click(screen.getByRole("button", { name: "Go to open house" }));
    expect(screen.getByRole("button", { name: "Open house" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("checkbox", { name: "First open house held" })).toBeInTheDocument();

    const live = { ...house, stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, completedSteps: [] as string[] } as never;
    expect(stepsFor(live).find((step) => step.key === "open_house_held")).toMatchObject({ manual: true, comingSoon: false, tool: "openHouse", done: false });
    expect(stageProgress(live)).toEqual({ done: 0, total: 3 });
    expect(nextStep(live)?.key).toBe("mls_entered");
    expect(nextStep({ ...(live as object), completedSteps: ["mls_entered"] } as never)?.key).toBe("open_house_held");
    expect(stageProgress({ ...(live as object), completedSteps: ["open_house_held"] } as never)).toEqual({ done: 1, total: 3 });
    // The Marketing step for the sign with a code stays "coming soon".
    const marketing = { ...(live as object), stage: "marketing" } as never;
    expect(stepsFor(marketing).find((step) => step.key === "open_house_qr")).toMatchObject({ comingSoon: true });
    expect(stepsFor(marketing).find((step) => step.key === "open_house_qr")?.tool).toBeUndefined();
  });

  it("elsewhere, the link shows only once someone is on the list; arriving with ?show=openHouse shows the tool", () => {
    state.workspace = workspace("under_contract");
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.queryByRole("link", { name: "Open house: who came" })).not.toBeInTheDocument();
    cleanup();
    state.visited = true;
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("link", { name: "Open house: who came" })).toHaveAttribute("href", "/dashboard/properties/p1?show=openHouse");
    cleanup();
    render(<PropertyWorkspace id={"p1" as never} show="openHouse" />);
    expect(screen.getByRole("heading", { name: "Open house", level: 2 })).toBeInTheDocument();
  });

  it("arriving with a visitor half typed opens the tool holding it, and the stage card says so", () => {
    state.workspace = workspace("live");
    window.sessionStorage.setItem(draftKey, JSON.stringify({ form: { name: "Half Typed", email: "", phone: "", date: "" }, at: Date.now() }));
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("button", { name: "Open house" })).toHaveAttribute("aria-pressed", "true");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Half Typed");
    expect(screen.getByRole("link", { name: "Open house: you have a visitor that is not added yet" })).toBeInTheDocument();
  });
});
