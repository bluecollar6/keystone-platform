import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * The house page's stage row as an engraved stepper (each stage a full-size target, its number set in the display
 * face, the current one on a gold wash), and the stage's checklist card on letterhead (a linen head, no doubled line).
 * Words, controls and their order are as before.
 */
const state = vi.hoisted(() => ({ workspace: undefined as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "properties:get") return state.workspace;
    if (name === "propertyRemove:keeps") return { showings: 0, offers: 0, archived: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  state.workspace = undefined;
});

function open(stage = "prep") {
  const property = {
    _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", stage, listPrice: 400000,
    photoCount: 0, photosReadCount: 0, completedSteps: [] as string[],
  };
  state.workspace = {
    property, photos: [], seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" },
    steps: stepsFor(property as never), progress: stageProgress(property as never),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
  render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
}

const STAGES = ["1. Win the listing", "2. Prep", "3. Marketing", "4. Live", "5. Under contract", "6. Closed"];

it("keeps the six stages, their words and order, each a full-size target with its number in the display face", () => {
  open();
  const row = screen.getByRole("heading", { name: "Stage" }).closest("section")!.querySelector("ol")!;
  const buttons = within(row).getAllByRole("button");
  expect(buttons.map((button) => button.textContent)).toEqual(STAGES);
  for (const button of buttons) {
    expect(button).toHaveClass("min-h-11", "first-letter:font-display");
  }
});

it("sets the current stage on a gold wash, and only that one", () => {
  open();
  const current = screen.getByRole("button", { name: "2. Prep" });
  expect(current).toHaveAttribute("aria-current", "step");
  expect(current.className).toMatch(/(^| )bg-gold-wash/);
  expect(screen.getByRole("button", { name: "3. Marketing" }).className).not.toMatch(/(^| )bg-gold-wash/);
});

it("puts the stage's name, count and line on a linen head, the count's numeral in the display face", () => {
  open();
  const name = screen.getByRole("heading", { level: 3, name: "Prep" });
  const head = name.closest(".bg-linen");
  expect(head).not.toBeNull();
  const count = within(head as HTMLElement).getByText(/^\d+ of \d+ done$/);
  expect(count).toHaveClass("first-letter:font-display");
});

it("draws no doubled line: the steps sit under the head with hairlines between them only", () => {
  open();
  const head = screen.getByRole("heading", { level: 3, name: "Prep" }).closest(".bg-linen")!;
  const steps = head.parentElement!.querySelector("ul")!;
  expect(steps).not.toHaveClass("border-y");
  expect(steps).toHaveClass("divide-y");
});
