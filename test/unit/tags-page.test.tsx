import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import TagManagerPage from "@/app/(dashboard)/dashboard/settings/tags/page";

const state = vi.hoisted(() => ({
  // A rename or removal still going through the contacts, and what the rename or remove call answers.
  tagChange: null as null | { kind: "rename" | "remove"; from: string; to?: string },
  mutate: vi.fn(),
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => state.mutate,
  useConvexAuth: () => ({ isAuthenticated: true }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { _id: "org", ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tags:list") return { tags: [{ name: "Buyer", count: 37 }], complete: true };
    if (name === "tags:changeInProgress") return state.tagChange;
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.tagChange = null;
  state.mutate = vi.fn();
});

const busyRename = "Renaming on all your contacts. This can take a minute when you have many.";

describe("Settings → Tags: the rename box", () => {
  it("A2: has a name you can see above it and no grey text in it", () => {
    render(<TagManagerPage />);
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const box = screen.getByLabelText("New tag name");
    expect(box).not.toHaveAttribute("placeholder");
    expect(box).not.toHaveAttribute("aria-label");
    expect(screen.getByText("New tag name", { selector: "label" })).toHaveAttribute("for", box.id);
  });
});

describe("Settings → Tags while a change goes through many contacts", () => {
  it("says so and holds the other buttons until it has finished", () => {
    state.tagChange = { kind: "rename", from: "Lead", to: "Prospect" };
    const { rerender } = render(<TagManagerPage />);
    expect(screen.getByRole("status")).toHaveTextContent(busyRename);
    expect(screen.getByRole("button", { name: "Rename" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();

    state.tagChange = { kind: "remove", from: "Old Leads" };
    rerender(<TagManagerPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Removing Old Leads from all your contacts. This can take a minute when you have many.");

    state.tagChange = null;
    rerender(<TagManagerPage />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rename" })).toBeEnabled();
  });

  it("gives the usual message at once when it is done in one go, and only when it has finished otherwise", async () => {
    const rename = async (to: string) => {
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      fireEvent.change(screen.getByLabelText("New tag name"), { target: { value: to } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
      });
    };
    state.mutate = vi
      .fn()
      .mockResolvedValueOnce({ updated: 37, done: true })
      // As Convex does: the change's row is visible to the page by the time the call returns.
      .mockImplementationOnce(async () => {
        state.tagChange = { kind: "rename", from: "Buyer", to: "Warm" };
        return { updated: 500, done: false };
      });
    const { rerender } = render(<TagManagerPage />);
    await rename("Hot");
    expect(toast.success).toHaveBeenCalledWith("Renamed to Hot");

    vi.mocked(toast.success).mockClear();
    await rename("Warm");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(busyRename);
    rerender(<TagManagerPage />);
    expect(toast.success).not.toHaveBeenCalled();
    state.tagChange = null;
    rerender(<TagManagerPage />);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("Renamed to Warm");
  });
});
