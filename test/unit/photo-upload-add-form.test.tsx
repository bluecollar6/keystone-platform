import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";

/** Add a house with more than five photos (A11): attached five at a time, and the agent sees what came before. */

const state = vi.hoisted(() => ({ push: vi.fn(), calls: [] as { name: string; args: unknown }[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/image-resize", () => ({ makeSmallCopy: async () => null }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: { storageIds?: string[] }) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    if (name === "properties:create") return "new-id";
    if (name === "properties:generatePhotoUploadUrl") return "https://upload.test/u";
    if (name === "properties:addPhotos") return { added: args.storageIds!.length, rejected: [] };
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
    if (name === "properties:list") return [];
    return undefined;
  },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  state.calls = [];
});

it("adds a house with twelve photos in three attaches, and says it as before", async () => {
  const { toast } = await import("sonner");
  const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
  let next = 0;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ storageId: `s${next++}` }) })));
  render(<PropertyAddForm onCancel={() => {}} />);
  const own = Array.from({ length: 12 }, (_, i) => new File([new Uint8Array(10)], `own-${i + 1}.jpg`, { type: "image/jpeg" }));
  fireEvent.change(screen.getByLabelText("Listing photos (optional)"), { target: { files: own } });
  fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
  fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));

  await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id?show=photos"));
  const attaches = state.calls.filter((call) => call.name === "properties:addPhotos").map((call) => (call.args as { storageIds: string[] }).storageIds);
  expect(attaches).toEqual([["s0", "s1", "s2", "s3", "s4"], ["s5", "s6", "s7", "s8", "s9"], ["s10", "s11"]]);
  expect(toast.success).toHaveBeenCalledWith("Property added with 12 photos.");
  expect(toast.error).not.toHaveBeenCalled();
});
