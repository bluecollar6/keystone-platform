import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * The house page's tool area, around the tools and never inside them: the stage's tool row on a linen strip with
 * full-size targets (still where a jump lands), one rhythm between the page's parts, and each of this file's tool
 * headings over a short gold rule.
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

it("sets the stage's tool row on a linen strip, each tool a full-size target, the row still where a jump lands", () => {
  const property = {
    _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", stage: "prep", listPrice: 400000,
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
  const row = screen.getByRole("group", { name: "Tools for this stage" });
  expect(row).toHaveClass("bg-linen", "rounded-xl", "scroll-mt-24");
  const tools = within(row).getAllByRole("button");
  expect(tools.length).toBeGreaterThan(1);
  for (const tool of tools) expect(tool).toHaveClass("min-h-11", "focus-visible:-outline-offset-2");
});

it("keeps one rhythm between the page's parts, and a gold rule under each of this file's tool headings", () => {
  const source = readFileSync(join(__dirname, "../../src/components/dashboard/property-workspace.tsx"), "utf8");
  expect(source).toContain('<section aria-labelledby="stage-heading" className="mt-10">');
  expect(source).toContain('<section id="details" aria-labelledby="details-heading" className="mt-10 scroll-mt-6">');
  expect(source).toContain('<div id="tools" className="mt-12 scroll-mt-6 empty:hidden">');
  for (const heading of ["details-heading", "photos-heading", "description-heading"]) {
    const at = source.indexOf(`id="${heading}"`);
    const next = source.indexOf("gold-rule", at);
    expect(next, heading).toBeGreaterThan(at);
    // The rule comes before that section's first control.
    expect(next - at, heading).toBeLessThan(700);
  }
});
