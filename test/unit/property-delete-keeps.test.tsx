import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PropertyDeleteButton } from "@/components/dashboard/property-delete";
import { keptWords } from "../../convex/lib/propertyKeeps";
import { REFUSAL_SHAPES } from "../fixtures/refusal-shapes";

/** A house with showings or offers is archived, not deleted for good: the Delete box says so and offers to archive it. */
const state = vi.hoisted(() => ({
  keeps: undefined as unknown,
  asked: [] as unknown[],
  calls: [] as { name: string; args: unknown }[],
  failure: null as Error | null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    if (state.failure) throw state.failure;
    return name === "propertyRemove:remove" ? { ok: true } : null;
  },
  useConvexAuth: () => ({ isAuthenticated: true }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (getFunctionName(ref) !== "propertyRemove:keeps") return undefined;
    state.asked.push(args);
    return args === "skip" ? undefined : state.keeps;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(state, { keeps: undefined, asked: [], calls: [], failure: null });
});

const TODAY =
  "Its net sheet, offers, showings, open house list, price history, photos, description, social posts, flyer and promo video are deleted with it. " +
  "The open house visitors stay in your contacts. This cannot be undone. To only hide it from your list, archive it instead.";

async function open() {
  render(<PropertyDeleteButton id={"p1" as never} address="12 Palm Way" />);
  fireEvent.click(screen.getByRole("button", { name: "Delete this property" }));
  return within(await screen.findByRole("alertdialog"));
}

describe("deleting a house that has showings or offers", () => {
  it("says what it keeps, offers to archive it instead, and has no way to delete it for good", async () => {
    state.keeps = { showings: 3, offers: 1, archived: false };
    const dialog = await open();
    expect(state.asked).toContainEqual({ id: "p1" });
    expect(dialog.getByRole("heading", { name: "Archive 12 Palm Way instead?" })).toBeInTheDocument();
    expect(
      dialog.getByText(
        "It has 3 showings and 1 offer. A house with showings or offers is kept, not deleted for good. Archive it to hide it from your list. " +
          "To delete it for good, remove its showings and offers first, one by one.",
      ),
    ).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Delete for good" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Archive it" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "properties:setArchived", args: { id: "p1", archived: true } }]));
    expect(toast.success).toHaveBeenCalledWith("12 Palm Way was archived.");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("an archived one says it is off the list already, and offers neither archive nor delete", async () => {
    state.keeps = { showings: 0, offers: 2, archived: true };
    const dialog = await open();
    expect(
      dialog.getByText(
        "It has 2 offers. A house with showings or offers is kept, not deleted for good. It is archived already, so it is off your list. " +
          "To delete it for good, remove its showings and offers first, one by one.",
      ),
    ).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Archive it" })).toBeNull();
    expect(dialog.queryByRole("button", { name: "Delete for good" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Keep it" }));
    expect(state.calls).toEqual([]);
  });

  it("with none, the box is word for word as today and deletes; nothing is asked until it opens", async () => {
    state.keeps = { showings: 0, offers: 0, archived: false };
    render(<PropertyDeleteButton id={"p1" as never} address="12 Palm Way" />);
    expect(state.asked.every((args) => args === "skip")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete this property" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByRole("heading", { name: "Delete 12 Palm Way for good?" })).toBeInTheDocument();
    expect(dialog.getByText(TODAY)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyRemove:remove", args: { id: "p1" } }]));
    expect(toast.success).toHaveBeenCalledWith("12 Palm Way was deleted.");
  });

  it("while the count is still loading, nothing can be pressed by mistake; once loaded, the right box shows", async () => {
    const { rerender } = render(<PropertyDeleteButton id={"p1" as never} address="12 Palm Way" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete this property" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(TODAY)).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Delete for good" })).toBeNull();
    const checking = dialog.getByRole("button", { name: "Checking what it keeps…" });
    expect(checking).toBeDisabled();
    fireEvent.click(checking);
    expect(state.calls).toEqual([]);
    state.keeps = { showings: 1, offers: 0, archived: false };
    rerender(<PropertyDeleteButton id={"p1" as never} address="12 Palm Way" />);
    expect(screen.getByRole("heading", { name: "Archive 12 Palm Way instead?" })).toBeInTheDocument();
  });

  it("a showing logged after the count but before the press: the server's refusal is shown in its own words", async () => {
    state.keeps = { showings: 0, offers: 0, archived: false };
    state.failure = REFUSAL_SHAPES[2].error(keptWords(1, 0));
    const dialog = await open();
    fireEvent.click(dialog.getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(keptWords(1, 0)));
  });

  it("one showing and one offer read in the singular", async () => {
    state.keeps = { showings: 1, offers: 1, archived: false };
    const dialog = await open();
    expect(dialog.getByText(/^It has 1 showing and 1 offer\. A house with showings or offers is kept/)).toBeInTheDocument();
  });
});
