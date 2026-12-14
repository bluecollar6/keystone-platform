import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { TestWorkspaceHome } from "@/components/dashboard/test-workspace-home";

// A13: Today's "To get back to", above Due this week: showings ticked to get back to the agent and the open houses of
// the last two weeks, each a link to the house's tool, with Done (and Undo) for members who can edit.

const state = vi.hoisted(() => ({
  role: "owner",
  followUps: undefined as unknown,
  asked: [] as unknown[],
  calls: [] as { name: string; args: unknown }[],
  answers: {} as Record<string, unknown>,
  after: undefined as unknown,
  redraw: () => {},
  holds: [] as Promise<void>[],
}));

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// Today asks for the deals' dates once Deals is switched on: none here, so switching it on changes nothing in these tests.
vi.mock("@/hooks/use-deal-dates", () => ({ useDealDates: () => ({ rows: [], looking: false, more: false, moreClosings: false }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (state.holds.length > 0) await state.holds.shift();
      const answer = state.answers[name];
      if (answer instanceof Error) throw answer;
      // As on the site: the list has already changed when the answer is back.
      if (state.after !== undefined) {
        state.followUps = state.after;
        state.redraw();
      }
      return answer ?? { ok: true };
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return state.role === "unknown" ? undefined : { role: state.role };
    if (name === "today:followUps") {
      state.asked.push(args);
      return state.followUps;
    }
    if (name === "tasksCrud:listUpcoming" || name === "tasksCrud:list" || name === "properties:list") return [];
    if (name === "contacts:setupProgress") return { hasContacts: true, hasTagged: true };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.role = "owner";
  state.followUps = undefined;
  state.calls = [];
  state.answers = {};
  state.asked = [];
  state.after = undefined;
  state.holds = [];
  vi.useRealTimers();
});

const showing = {
  kind: "showing",
  showingId: "s1",
  propertyId: "p1",
  address: "48 Heron Lane",
  showingAgent: "Sam Lee",
  brokerage: "Gulf Realty",
  when: "December 10, 2026, 2:00 PM",
  updatedAt: 100,
};
const nameless = { ...showing, showingId: "s2", showingAgent: undefined, brokerage: undefined, when: "December 11, 2026, 9:00 AM" };
const openHouse = (people: number) => ({
  kind: "openHouse",
  propertyId: "p2",
  address: "7 Egret Court",
  visitedOn: "2026-12-12",
  day: "Saturday, December 12, 2026",
  people,
});
const none = { count: 0, maybe: false };
const list = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ rows, moreShowings: none, moreOpenHouses: none, ...extra });
const section = () => within(screen.getByRole("region", { name: "To get back to" }));

describe("A13: Today's To get back to", () => {
  it("sits above Due this week, says what it holds and for how long, and words each row with its link", () => {
    state.followUps = list([showing, nameless, openHouse(6), { ...openHouse(1), propertyId: "p3", address: "1 Palm Way" }]);
    render(<TestWorkspaceHome />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings.indexOf("To get back to")).toBe(headings.indexOf("Due this week") - 1);
    expect(section().getByText("Showings ticked to get back to the agent, and open houses from the last two weeks.")).toBeInTheDocument();
    expect(section().getByText("Done on a showing here also clears its tick on the house's Showings list.")).toBeInTheDocument();
    expect(section().getAllByRole("listitem").map((item) => item.querySelector("p")?.textContent)).toEqual([
      "Get back to Sam Lee (Gulf Realty) about 48 Heron Lane: shown December 10, 2026, 2:00 PM.",
      "Get back to the showing agent about 48 Heron Lane: shown December 11, 2026, 9:00 AM.",
      "Follow up with the 6 people who came to the open house at 7 Egret Court on Saturday, December 12, 2026.",
      "Follow up with the 1 person who came to the open house at 1 Palm Way on Saturday, December 12, 2026.",
    ]);
    expect(section().getAllByRole("link", { name: "48 Heron Lane" })[0]).toHaveAttribute("href", "/dashboard/properties/p1?show=showings");
    expect(section().getByRole("link", { name: "7 Egret Court" })).toHaveAttribute("href", "/dashboard/properties/p2?show=openHouse");
    expect(section().getAllByRole("button", { name: /^Done:/ })).toHaveLength(4);
  });

  it("is not there when there is nothing to get back to", () => {
    state.followUps = list([]);
    render(<TestWorkspaceHome />);
    expect(screen.queryByRole("region", { name: "To get back to" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Due this week" })).toBeInTheDocument();
  });

  it("Done on a showing clears its tick, says so, and Undo puts it back on the showing as Done left it", async () => {
    state.followUps = list([showing]);
    state.answers["propertyShowings:setFollowUp"] = { ok: true, updatedAt: 101 };
    render(<TestWorkspaceHome />);
    await act(async () => {
      fireEvent.click(section().getByRole("button", { name: "Done: get back to Sam Lee about 48 Heron Lane" }));
    });
    expect(state.calls).toEqual([{ name: "propertyShowings:setFollowUp", args: { id: "s1", followUp: false, basedOn: 100 } }]);
    const [message, options] = vi.mocked(toast.success).mock.calls[0] as unknown as [string, { action: { label: string; onClick: () => void } }];
    expect(message).toBe("Marked done. The showing's tick is cleared too.");
    expect(options.action.label).toBe("Undo");
    await act(async () => options.action.onClick());
    expect(state.calls[1]).toEqual({ name: "propertyShowings:setFollowUp", args: { id: "s1", followUp: true, basedOn: 101 } });
  });

  it("Done on an open house marks that house and day; Undo takes the mark off", async () => {
    state.followUps = list([openHouse(6)]);
    state.answers["today:openHouseFollowedUp"] = { ok: true, doneAt: 200, before: 150 };
    render(<TestWorkspaceHome />);
    await act(async () => {
      fireEvent.click(section().getByRole("button", { name: "Done: follow up on the open house at 7 Egret Court on Saturday, December 12, 2026" }));
    });
    expect(state.calls).toEqual([{ name: "today:openHouseFollowedUp", args: { propertyId: "p2", visitedOn: "2026-12-12" } }]);
    const [, options] = vi.mocked(toast.success).mock.calls[0] as unknown as [string, { action: { onClick: () => void } }];
    await act(async () => options.action.onClick());
    expect(state.calls[1]).toEqual({ name: "today:openHouseFollowUpUndo", args: { propertyId: "p2", visitedOn: "2026-12-12", doneAt: 200, before: 150 } });
    expect(toast.success).toHaveBeenLastCalledWith("Put back.");
  });

  it("a viewer sees the rows without Done, and the reason", () => {
    state.role = "assistant";
    state.followUps = list([showing, openHouse(2)]);
    render(<TestWorkspaceHome />);
    expect(section().getAllByRole("listitem")).toHaveLength(2);
    expect(section().queryByRole("button")).toBeNull();
    expect(section().getByText("Only members who can edit can mark these done.")).toBeInTheDocument();
  });

  it("until it is known who may edit, neither Done nor the viewer's line shows", () => {
    state.role = "unknown";
    state.followUps = list([showing]);
    render(<TestWorkspaceHome />);
    expect(section().getAllByRole("listitem")).toHaveLength(1);
    expect(section().queryByRole("button")).toBeNull();
    expect(section().queryByText("Only members who can edit can mark these done.")).toBeNull();
    expect(section().queryByText("Done on a showing here also clears its tick on the house's Showings list.")).toBeNull();
  });

  it("an open house listed again says why", () => {
    state.followUps = list([{ ...openHouse(4), addedSinceDone: 1 }]);
    render(<TestWorkspaceHome />);
    expect(section().getByText("Back on this list: 1 more person was added since this was marked done.")).toBeInTheDocument();
  });

  it("counts the rest of each kind on its own line", () => {
    state.followUps = list([showing], { moreShowings: { count: 4, maybe: false }, moreOpenHouses: { count: 1, maybe: false } });
    render(<TestWorkspaceHome />);
    expect(section().getByText(/^And 4 more showings to get back to, under Showings on their properties\./)).toBeInTheDocument();
    expect(section().getByText(/^And 1 more open house to follow up on, under Open house on its property\./)).toBeInTheDocument();
  });

  it("after Done on the last one the heading stays, holds the focus and says nothing is left", async () => {
    state.followUps = list([showing]);
    state.answers["propertyShowings:setFollowUp"] = { ok: true, updatedAt: 101 };
    state.after = list([]);
    const { rerender } = render(<TestWorkspaceHome />);
    state.redraw = () => act(() => rerender(<TestWorkspaceHome />));
    const button = section().getByRole("button", { name: /^Done:/ });
    button.focus();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(section().getByText("Nothing left to get back to.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "To get back to" })).toHaveFocus();
  });

  it("after Done the focus goes to the next row's Done, the one before for the last row, and the page never jumps", async () => {
    const third = { ...showing, showingId: "s3", showingAgent: "Ann Cole" };
    state.answers["propertyShowings:setFollowUp"] = { ok: true, updatedAt: 101 };
    state.followUps = list([showing, third, openHouse(2)]);
    const { rerender } = render(<TestWorkspaceHome />);
    state.redraw = () => act(() => rerender(<TestWorkspaceHome />));
    const focused = vi.spyOn(HTMLElement.prototype, "focus");
    const press = async (name: RegExp, left: unknown[]) => {
      state.after = list(left);
      const button = section().getByRole("button", { name });
      button.focus();
      focused.mockClear();
      await act(async () => {
        fireEvent.click(button);
      });
      expect(focused.mock.calls).toEqual([[{ preventScroll: true }]]);
    };
    await press(/^Done: get back to Sam Lee/, [third, openHouse(2)]);
    expect(section().getByRole("button", { name: /^Done: get back to Ann Cole/ })).toHaveFocus();
    state.answers["today:openHouseFollowedUp"] = { ok: true, doneAt: 200, before: null };
    await press(/^Done: follow up/, [third]);
    expect(section().getByRole("button", { name: /^Done: get back to Ann Cole/ })).toHaveFocus();
    await press(/^Done: get back to Ann Cole/, []);
    expect(screen.getByRole("heading", { name: "To get back to" })).toHaveFocus();
    focused.mockRestore();
  });

  it("does not take the focus from an agent who has already moved on", async () => {
    state.answers["propertyShowings:setFollowUp"] = { ok: true, updatedAt: 101 };
    state.followUps = list([showing, openHouse(2)]);
    let answer = () => {};
    state.holds = [new Promise<void>((resolve) => (answer = resolve))];
    render(<TestWorkspaceHome />);
    const link = section().getByRole("link", { name: "7 Egret Court" });
    const button = section().getByRole("button", { name: /^Done: get back/ });
    button.focus();
    fireEvent.click(button);
    link.focus();
    await act(async () => answer());
    expect(toast.success).toHaveBeenCalled();
    expect(link).toHaveFocus();
  });

  it("two rows saving at once: each Done stays off until its own answer is back", async () => {
    state.followUps = list([showing, openHouse(2)]);
    state.answers["propertyShowings:setFollowUp"] = { ok: true, updatedAt: 101 };
    state.answers["today:openHouseFollowedUp"] = { ok: true, doneAt: 200, before: null };
    const answers: (() => void)[] = [];
    state.holds = [0, 1].map(() => new Promise<void>((resolve) => answers.push(resolve)));
    render(<TestWorkspaceHome />);
    const first = section().getByRole("button", { name: /^Done: get back/ });
    const second = section().getByRole("button", { name: /^Done: follow up/ });
    fireEvent.click(first);
    expect(first).toBeDisabled();
    expect(second).toBeEnabled();
    fireEvent.click(second);
    expect(first).toBeDisabled();
    expect(second).toBeDisabled();
    await act(async () => answers[1]());
    expect(first).toBeDisabled();
    expect(second).toBeEnabled();
    await act(async () => answers[0]());
    expect(first).toBeEnabled();
  });

  it("a refused Done or Undo says why: changed somewhere else, or not reached (with Try again)", async () => {
    state.followUps = list([showing, openHouse(2)]);
    render(<TestWorkspaceHome />);
    const press = (name: RegExp) =>
      act(async () => {
        fireEvent.click(section().getByRole("button", { name }));
      });
    const action = (mock: typeof toast.success | typeof toast.error) =>
      (vi.mocked(mock).mock.calls.at(-1) as unknown as [string, { action: { label: string; onClick: () => void } }])[1].action;

    state.answers["propertyShowings:setFollowUp"] = { ok: false };
    await press(/^Done: get back/);
    expect(toast.error).toHaveBeenLastCalledWith("That showing was changed or removed somewhere else, so nothing was done. Look under Showings on its property.");
    state.answers["today:openHouseFollowedUp"] = { ok: false };
    await press(/^Done: follow up/);
    expect(toast.error).toHaveBeenLastCalledWith("Nobody is on that open house's list any more, so there was nothing to mark.");
    state.answers["today:openHouseFollowedUp"] = new Error("Server Error");
    await press(/^Done: follow up/);
    expect(toast.error).toHaveBeenLastCalledWith("That could not be marked done. Check your connection and try again.");

    state.answers["today:openHouseFollowedUp"] = { ok: true, doneAt: 200, before: null };
    await press(/^Done: follow up/);
    const undo = action(toast.success);
    state.answers["today:openHouseFollowUpUndo"] = { ok: false };
    await act(async () => undo.onClick());
    expect(toast.error).toHaveBeenLastCalledWith("That open house was marked done again somewhere else, so it was left as it is.");
    state.answers["today:openHouseFollowUpUndo"] = new Error("Server Error");
    await act(async () => undo.onClick());
    expect(vi.mocked(toast.error).mock.calls.at(-1)?.[0]).toBe("That could not be put back. Check your connection and try again.");
    const again = action(toast.error);
    expect(again.label).toBe("Try again");
    state.answers["today:openHouseFollowUpUndo"] = { ok: true };
    await act(async () => again.onClick());
    expect(toast.success).toHaveBeenLastCalledWith("Put back.");
  });

  it("takes the new day when the agent comes back to the tab", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 20, 23, 50) });
    state.followUps = list([showing]);
    render(<TestWorkspaceHome />);
    expect(state.asked.at(-1)).toEqual({ today: "2026-12-20" });
    vi.setSystemTime(new Date(2026, 11, 21, 8, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(state.asked.at(-1)).toEqual({ today: "2026-12-21" });
  });
});
