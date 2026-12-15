import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

/** While photos come in five at a time (A11), the photos on screen are not moved or removed, and it says why. */

const state = vi.hoisted(() => ({ workspace: undefined as unknown, calls: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("show=photos") }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/image-resize", () => ({ makeSmallCopy: async () => null }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async () => {
    const name = getFunctionName(ref);
    state.calls.push(name);
    if (name === "properties:generatePhotoUploadUrl") return "https://upload.test/u";
    if (name === "properties:addPhotos") return { added: 1, rejected: [] };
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
    return undefined;
  },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  state.calls = [];
});

function withPhotos() {
  const property = {
    _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", stage: "prep" as const, listPrice: 400000,
    photoCount: 2, photosReadCount: 0, completedSteps: [] as string[],
  };
  return {
    property,
    photos: [
      { _id: "ph1", position: 0, url: "https://files.test/1.jpg" },
      { _id: "ph2", position: 1, url: "https://files.test/2.jpg" },
    ],
    seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" },
    steps: stepsFor(property),
    progress: stageProgress(property),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
}

it("holds moving, dragging and removing photos while an upload runs, says why, and lets go after", async () => {
  state.workspace = withPhotos();
  let finish!: () => void;
  const uploaded = new Promise<void>((resolve) => (finish = resolve));
  vi.stubGlobal("fetch", vi.fn(async () => {
    await uploaded;
    return { ok: true, json: async () => ({ storageId: "s9" }) };
  }));
  render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
  const controls = () => [
    screen.getByRole("button", { name: "Move photo 1 later" }),
    screen.getByRole("button", { name: "Move photo 2 earlier" }),
    screen.getByRole("button", { name: "Remove photo 1" }),
    screen.getByRole("button", { name: "Remove photo 2" }),
  ];
  const tiles = () => screen.getAllByRole("listitem").filter((item) => item.querySelector('img[src^="https://files.test/"]'));
  const WHY = "Moving and removing photos waits until the upload finishes.";
  for (const control of controls()) expect(control).toBeEnabled();
  expect(tiles().map((tile) => tile.getAttribute("draggable"))).toEqual(["true", "true"]);
  expect(screen.queryByText(WHY)).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("JPG or PNG, up to 25 MB each."), {
    target: { files: [new File([new Uint8Array(10)], "new.jpg", { type: "image/jpeg" })] },
  });
  expect(await screen.findByText(WHY)).toHaveAttribute("role", "status");
  for (const control of controls()) expect(control).toBeDisabled();
  expect(tiles().map((tile) => tile.getAttribute("draggable"))).toEqual(["false", "false"]);

  await act(async () => finish());
  await waitFor(() => expect(screen.queryByText(WHY)).not.toBeInTheDocument());
  for (const control of controls()) expect(control).toBeEnabled();
  expect(tiles().map((tile) => tile.getAttribute("draggable"))).toEqual(["true", "true"]);
  expect(state.calls).toContain("properties:addPhotos");
});

it("still holds them, says why and shows the progress after the page is left and opened again mid-upload", async () => {
  state.workspace = withPhotos();
  let finish!: () => void;
  const uploaded = new Promise<void>((resolve) => (finish = resolve));
  vi.stubGlobal("fetch", vi.fn(async () => {
    await uploaded;
    return { ok: true, json: async () => ({ storageId: "s9" }) };
  }));
  const WHY = "Moving and removing photos waits until the upload finishes.";
  const first = render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
  fireEvent.change(screen.getByLabelText("JPG or PNG, up to 25 MB each."), {
    target: { files: [new File([new Uint8Array(10)], "new.jpg", { type: "image/jpeg" })] },
  });
  expect(await screen.findByText(WHY)).toBeInTheDocument();
  // Off to another page in the app, and back, while the photo is still on its way.
  first.unmount();
  render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
  expect(screen.getByText(WHY)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Uploading 1 of 1…" })).toBeDisabled();
  expect(screen.getByLabelText("JPG or PNG, up to 25 MB each.")).toBeDisabled();
  for (const name of ["Move photo 1 later", "Remove photo 2"]) expect(screen.getByRole("button", { name })).toBeDisabled();

  await act(async () => finish());
  await waitFor(() => expect(screen.queryByText(WHY)).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "Add photos" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Move photo 1 later" })).toBeEnabled();
});
