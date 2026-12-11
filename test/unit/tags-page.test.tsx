import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import TagManagerPage from "@/app/(dashboard)/dashboard/settings/tags/page";

const state = vi.hoisted(() => ({
  // A rename or removal still going through the contacts, and what the rename or remove call answers.
  tagChange: null as null | { kind: "rename" | "remove"; from: string; to?: string },
  mutate: vi.fn(),
  // Why the change that ran in the background was given up, as the server answers it; undefined while it is asked.
  stopped: null as string | null | undefined,
  tags: [{ name: "Buyer", count: 37 }] as { name: string; count: number }[],
  role: "owner",
  // False past 4,000 contacts: the counts are of the first 4,000 by name only.
  complete: true,
  // The screens switched on (lib/feature-readiness).
  on: [] as string[],
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: (key: string) => state.on.includes(key) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => state.mutate,
  useConvexAuth: () => ({ isAuthenticated: true }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { _id: "org", ownerId: state.role === "owner" ? "owner" : "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "tags:list") return { tags: state.tags, complete: state.complete };
    if (name === "tags:changeInProgress") return state.tagChange;
    if (name === "tags:changeStopped") return args === "skip" ? undefined : state.stopped;
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.tagChange = null;
  state.stopped = null;
  state.mutate = vi.fn();
  state.tags = [{ name: "Buyer", count: 37 }];
  state.role = "owner";
  state.complete = true;
  state.on = [];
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
        return { updated: 500, done: false, changeId: "c0" };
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

  it("given up part way: it says so and what to do, never that it is done", async () => {
    state.mutate = vi.fn(async () => {
      state.tagChange = { kind: "remove", from: "Buyer" };
      return { updated: 500, done: false, changeId: "c1" };
    });
    const { rerender } = render(<TagManagerPage />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Delete" })));
    // Nothing is said until the server has answered how it ended.
    state.tagChange = null;
    state.stopped = undefined;
    rerender(<TagManagerPage />);
    expect(toast.success).not.toHaveBeenCalled();
    state.stopped = "Removing Buyer stopped part way. Run it again: contacts already changed are left as they are.";
    rerender(<TagManagerPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(state.stopped);
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("E-f1: Settings → Tags renames for real, one name at a time", () => {
  const open = (tag = "Buyer") => {
    fireEvent.click(screen.getAllByRole("button", { name: "Rename" })[state.tags.findIndex((each) => each.name === tag)]);
    return screen.getByLabelText("New tag name");
  };

  it('"A, B" is refused under the box with the reason, Save is greyed, and nothing is sent', () => {
    render(<TagManagerPage />);
    const box = open();
    fireEvent.change(box, { target: { value: "Buyer, Seller" } });
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("A tag name cannot have a comma: commas separate tags. Type one name.");
    expect(box).toHaveAccessibleDescription("A tag name cannot have a comma: commas separate tags. Type one name.");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(state.mutate).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "x".repeat(61) } });
    expect(screen.getByRole("button", { name: "Save" })).toHaveAccessibleDescription("A tag can be at most 60 characters.");
    fireEvent.change(box, { target: { value: "  " } });
    expect(screen.getByRole("button", { name: "Save" })).toHaveAccessibleDescription("Type a name for the tag.");
    fireEvent.change(box, { target: { value: "Buyers" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(screen.queryByText(/comma|at most 60|Type a name/)).not.toBeInTheDocument();
  });

  it("onto another tag it says, before Save, that they merge, and sends that tag's spelling", async () => {
    state.tags = [
      { name: "BUYER", count: 2 },
      { name: "Buyer", count: 37 },
    ];
    state.mutate = vi.fn().mockResolvedValue({ updated: 2, done: true });
    render(<TagManagerPage />);
    const box = open("BUYER");
    fireEvent.change(box, { target: { value: "buyer" } });
    expect(box).toHaveAccessibleDescription("Buyer is already a tag. Saving moves the 2 contacts tagged BUYER to it.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(state.mutate).toHaveBeenCalledWith({ oldName: "BUYER", newName: "Buyer" });
    // They joined a tag that was there: moved, not renamed.
    expect(toast.success).toHaveBeenCalledWith("Moved to Buyer");
  });

  it("a merge nobody has the tag for, and a merge on counts that stop at 4,000 contacts, are said truly", () => {
    state.tags = [
      { name: "Buyer", count: 37 },
      { name: "Lead", count: 0 },
      { name: "Warm", count: 5 },
    ];
    const { unmount } = render(<TagManagerPage />);
    fireEvent.change(open("Lead"), { target: { value: "Buyer" } });
    expect(screen.getByText("Buyer is already a tag. No contact has Lead yet, so Lead simply goes.")).toBeInTheDocument();
    unmount();
    state.complete = false;
    render(<TagManagerPage />);
    fireEvent.change(open("Warm"), { target: { value: "Buyer" } });
    expect(screen.getByText("Buyer is already a tag. Saving moves at least 5 contacts tagged Warm to it.")).toBeInTheDocument();
  });

  it("a tag with a space in its name: the box, its label and what is said under it are tied together", () => {
    state.tags = [{ name: "Past Client", count: 3 }];
    render(<TagManagerPage />);
    const box = open("Past Client");
    expect(box.id).not.toMatch(/\s/);
    fireEvent.change(box, { target: { value: "Past, Client" } });
    const comma = "A tag name cannot have a comma: commas separate tags. Type one name.";
    expect(box).toHaveAccessibleDescription(comma);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAccessibleDescription(comma);
  });

  it("Open House only: both its rename and its remove say that open house sign-ins bring it back", () => {
    const back = "Open house sign-ins tag new visitors Open House, so the tag comes back with the next new visitor.";
    state.tags = [
      { name: "Buyer", count: 37 },
      { name: "Open House", count: 2 },
      { name: "open house", count: 1 },
    ];
    render(<TagManagerPage />);
    expect(open("Open House")).toHaveAccessibleDescription(back);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]);
    expect(screen.getByText(back)).toBeInTheDocument();
    // The confirming Delete button carries it too (the other rows' Delete buttons do not).
    const described = screen.getAllByRole("button", { name: "Delete" }).filter((button) => button.getAttribute("aria-describedby"));
    expect(described).toHaveLength(1);
    expect(described[0]).toHaveAccessibleDescription(back);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    for (const other of ["Buyer", "open house"]) {
      open(other);
      expect(screen.queryByText(back)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    }
  });

  const twoTags = [
    { name: "Buyer", count: 37 },
    { name: "Lead", count: 5 },
  ];
  const newsletters = "Newsletters waiting to go to Lead, and any being sent now, will go to everyone tagged Buyer.";
  const choose = (name: string) => {
    const picker = screen.getByRole("combobox");
    fireEvent.mouseDown(picker);
    fireEvent.click(picker);
    const option = screen.getByRole("option", { name });
    fireEvent.mouseMove(option);
    fireEvent.click(option);
  };

  it.each([
    { on: [], also: "" },
    { on: ["newsletters"], also: ` ${newsletters}` },
    // Only open house sign-ins start a campaign by tag today, so there is nothing true to say of any other tag.
    { on: ["campaigns"], also: "" },
  ])("before Save, a rename onto another tag says what else moves, only for the screens that are on: $on", ({ on, also }) => {
    state.on = on;
    state.tags = twoTags;
    render(<TagManagerPage />);
    expect(screen.queryByText(/does not change/)).toBeNull();
    const box = open("Lead");
    // A new name joins nobody else's tag: nothing to warn of.
    fireEvent.change(box, { target: { value: "Leads" } });
    expect(screen.queryByText(/newsletter|campaign/i)).toBeNull();
    fireEvent.change(box, { target: { value: "Buyer" } });
    expect(box).toHaveAccessibleDescription(`Buyer is already a tag. Saving moves the 5 contacts tagged Lead to it.${also}`);
  });

  it.each([
    { on: [], alone: "", moved: "" },
    { on: ["newsletters"], alone: "A newsletter waiting to go only to Lead will go to nobody, and one being sent now stops there.", moved: newsletters },
  ])("before Delete, says who a waiting newsletter will go to: $on", ({ on, alone, moved }) => {
    state.on = on;
    state.tags = twoTags;
    render(<TagManagerPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]);
    // The confirming button of the Lead row is the last one.
    const confirm = () => screen.getAllByRole("button", { name: "Delete" }).at(-1)!;
    expect(confirm()).toHaveAccessibleDescription(alone);
    choose("Buyer");
    expect(confirm()).toHaveAccessibleDescription(moved);
  });

  it("Open House with Campaigns on: says nothing of a campaign, as no sign-in starts one", () => {
    state.on = ["campaigns"];
    state.tags = [{ name: "Buyer", count: 37 }, { name: "Open House", count: 2 }];
    render(<TagManagerPage />);
    expect(open("Open House")).toHaveAccessibleDescription(
      "Open house sign-ins tag new visitors Open House, so the tag comes back with the next new visitor.",
    );
  });

  describe("what a change did to the campaigns that start from the tag", () => {
    const none = "This added nobody to a campaign and took nobody out.";
    const merge = async () => {
      fireEvent.change(open("Lead"), { target: { value: "Buyer" } });
      await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save" })));
    };
    const merged = { updated: 5, done: true, campaigns: [{ campaign: "Lead follow-up", heldBy: "Buyer welcome" }] };

    it("a merge: which campaign lost its starting tag and why; it stays until the next change", async () => {
      state.on = ["campaigns"];
      state.tags = twoTags;
      state.mutate = vi.fn().mockResolvedValueOnce(merged).mockResolvedValue({ updated: 5, done: true });
      render(<TagManagerPage />);
      await merge();
      expect(screen.getByRole("status")).toHaveTextContent(
        `The campaign "Lead follow-up" has no starting tag now: Buyer already starts "Buyer welcome", and one tag starts one campaign. ${none}`,
      );
      expect(toast.success).toHaveBeenCalledWith("Moved to Buyer");
      await merge();
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("the next change, refused: nothing said of the one before stands beside the reason", async () => {
      state.on = ["campaigns"];
      state.tags = twoTags;
      state.mutate = vi.fn().mockResolvedValueOnce(merged).mockRejectedValue(new Error("no"));
      render(<TagManagerPage />);
      await merge();
      expect(screen.getByRole("status")).toBeInTheDocument();
      await merge();
      expect(screen.getByRole("alert")).toHaveTextContent("The tag could not be renamed. Please try again.");
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("a removal: the campaign has none now; said at once, also while the contacts are still changing", async () => {
      state.on = ["campaigns"];
      state.tags = twoTags;
      state.mutate = vi.fn(async () => ({ updated: 500, done: false, changeId: "c2", campaigns: [{ campaign: "Lead follow-up" }] }));
      render(<TagManagerPage />);
      fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]);
      await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "Delete" }).at(-1)!));
      expect(screen.getByRole("status")).toHaveTextContent(`The campaign "Lead follow-up" has no starting tag now. ${none}`);
    });

    it("a removal given up part way: says so, and still what it did to the campaign, which is done", async () => {
      state.on = ["campaigns"];
      state.tags = twoTags;
      state.mutate = vi.fn(async () => {
        state.tagChange = { kind: "remove", from: "Lead" };
        return { updated: 500, done: false, changeId: "c3", campaigns: [{ campaign: "Lead follow-up" }] };
      });
      const { rerender } = render(<TagManagerPage />);
      fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]);
      await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "Delete" }).at(-1)!));
      state.tagChange = null;
      state.stopped = "Removing Lead stopped part way. Run it again: contacts already changed are left as they are.";
      rerender(<TagManagerPage />);
      expect(screen.getByRole("alert")).toHaveTextContent(state.stopped);
      expect(screen.getByRole("status")).toHaveTextContent(`The campaign "Lead follow-up" has no starting tag now. ${none}`);
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("says nothing when no campaign changed, or while Campaigns is off", async () => {
      state.tags = twoTags;
      state.mutate = vi.fn().mockResolvedValueOnce(merged).mockResolvedValue({ updated: 5, done: true });
      render(<TagManagerPage />);
      await merge();
      expect(screen.queryByText(/campaign/i)).toBeNull();
      cleanup();
      state.on = ["campaigns"];
      render(<TagManagerPage />);
      await merge();
      expect(screen.queryByText(/campaign/i)).toBeNull();
    });
  });

  it("removing a tag never offers to move people to a name a tag cannot have", () => {
    state.tags = [
      { name: "Buyer", count: 37 },
      { name: "Golf, Tennis", count: 2 },
      { name: "Seller", count: 1 },
      { name: "x".repeat(61), count: 1 },
    ];
    render(<TagManagerPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
    const picker = screen.getByRole("combobox");
    fireEvent.mouseDown(picker);
    fireEvent.click(picker);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Just remove it", "Seller"]);
  });

  it("only capitals changed: the new spelling is sent as typed, not put back to the old one", async () => {
    state.tags = [{ name: "buyer", count: 4 }];
    state.mutate = vi.fn().mockResolvedValue({ updated: 4, done: true });
    render(<TagManagerPage />);
    const box = open("buyer");
    fireEvent.change(box, { target: { value: " Buyer " } });
    expect(screen.queryByText(/already a tag/)).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(state.mutate).toHaveBeenCalledWith({ oldName: "buyer", newName: "Buyer" });
    expect(toast.success).toHaveBeenCalledWith("Renamed to Buyer");
  });

  it("a suggested tag no contact has: renamed, and said that no contact had it", async () => {
    state.tags = [{ name: "Investor", count: 0 }];
    state.mutate = vi.fn().mockResolvedValue({ updated: 0, done: true });
    render(<TagManagerPage />);
    fireEvent.change(open("Investor"), { target: { value: "Investors" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(toast.success).toHaveBeenCalledWith("Renamed to Investors. No contact had this tag yet.");
  });

  it("a viewer cannot rename or remove", () => {
    state.role = "assistant";
    render(<TagManagerPage />);
    expect(screen.getByText("Read-only access")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rename" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });
});
