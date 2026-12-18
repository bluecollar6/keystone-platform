import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import TasksPage from "@/app/(dashboard)/dashboard/tasks/page";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

/** One filled (primary) button per view: the header's; anything else that view offers is outlined. */
const state = vi.hoisted(() => ({ workspace: undefined as unknown }));
vi.mock("@/hooks/use-contact-pages", () => ({
  useContactPages: () => ({ results: [], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false }),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashboard",
  useParams: () => ({}),
}));
vi.mock("@/components/dashboard/contact-details", () => ({ ContactDetails: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:board") return { tasks: [], more: { open: false, done: false } };
    if (name === "properties:get") return state.workspace;
    if (name === "propertyRemove:keeps") return { showings: 0, offers: 0, archived: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  state.workspace = undefined;
});

const filled = () =>
  [...document.querySelectorAll<HTMLElement>("button, a")].filter((one) => /(^| )bg-primary( |$)/.test(one.className)).map((one) => one.textContent?.trim());

it("Tasks with none yet: New Task is the one primary; Add your first task is outlined", () => {
  render(<TasksPage />);
  expect(screen.getByRole("button", { name: "Add your first task" })).toBeInTheDocument();
  expect(filled()).toEqual(["New Task"]);
});

it("Contacts with nobody yet: Add Contact is the one primary; Import my contacts is outlined", () => {
  render(<ContactWorkspace />);
  expect(screen.getAllByRole("link", { name: "Import my contacts" }).length).toBeGreaterThan(0);
  expect(filled()).toEqual(["Add Contact"]);
});

it("the house page with its stage done and Property info open: Save is the one primary, Move to is outlined", () => {
  const property = {
    _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", stage: "prep", listPrice: 400000,
    photoCount: 0, photosReadCount: 0, completedSteps: [] as string[],
  };
  state.workspace = {
    property, photos: [], seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" },
    steps: stepsFor(property as never).map((step) => ({ ...step, done: true })),
    progress: { done: 4, total: 4 },
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
  render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
  // Closed, the stage being done makes Move to the one primary.
  expect(filled()).toEqual([expect.stringMatching(/^Move to /)]);
  fireEvent.click(screen.getByRole("button", { name: "Property info" }));
  expect(filled()).toHaveLength(1);
  expect(filled()[0]).not.toMatch(/^Move to /);
});
