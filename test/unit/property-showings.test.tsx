import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { ShowingsSection } from "@/components/dashboard/property-showings";
import type * as ShowingsPdf from "@/components/dashboard/property-showings-pdf";
import { PLATFORM_NAME } from "@/lib/constants";
import { nextStep, stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import { NO_CONTINGENCIES } from "../../convex/lib/offers";
import { FUTURE_DATE, SELLER_UPDATE_NOT_ADVICE } from "../../convex/lib/showings";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  workspace: undefined as unknown,
  showings: [] as unknown,
  offers: [] as unknown,
  role: "owner",
  calls: [] as { name: string; args: unknown }[],
  fail: null as string | null,
  hold: null as Promise<void> | null,
  /** Like the real one: when the file is ready it asks whether the screen still shows what it was made from. */
  pdfHold: null as Promise<void> | null,
  pdf: vi.fn(async (_input: unknown, stillCurrent?: () => boolean) => {
    if (state.pdfHold) await state.pdfHold;
    return stillCurrent ? stillCurrent() : true;
  }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.hold) await state.hold;
    if (state.fail) throw new Error(`[CONVEX M(x)] Server Error\nUncaught Error: ${state.fail}\n    at handler`);
    return "new-showing-id";
  };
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
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:get") return state.workspace;
    if (name === "propertyShowings:list") return state.showings;
    if (name === "propertyShowings:ids") return (state.showings as { _id: string }[]).map((one) => one._id);
    if (name === "propertyOffers:list") return state.offers;
    if (name === "netSheets:get") return null;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    return undefined;
  },
}));
vi.mock("@/components/dashboard/property-showings-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof ShowingsPdf>()),
  downloadSellerUpdatePdf: state.pdf,
}));

const writeText = vi.fn(async (_text: string) => {});
beforeEach(() => {
  // Tuesday, December 8, 2026, 1:37:42 PM on the agent's clock. Only the date is faked: timers run as usual.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 8, 13, 37, 42));
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  state.workspace = undefined;
  state.showings = [];
  state.offers = [];
  state.role = "owner";
  state.calls = [];
  state.fail = null;
  state.hold = null;
  state.pdfHold = null;
  window.sessionStorage.clear();
});

const agent = { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" };
const house = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", state: "FL", zip: "33904" };
const base = { priceCameUp: false, conditionCameUp: false, followUp: false, updatedAt: 100 };
const lanai = {
  ...base,
  _id: "s1",
  _creationTime: 3,
  date: "2026-12-07",
  time: "14:00",
  interest: "interested" as const,
  feedback: "Loved the lanai.",
  showingAgent: "Pat Jones",
  brokerage: "Gulf Realty",
  followUp: true,
};
const priced = {
  ...base,
  _id: "s2",
  _creationTime: 1,
  date: "2026-12-02",
  time: "10:30",
  interest: "notInterested" as const,
  priceCameUp: true,
  feedback: "Felt priced above the street.",
  followUp: true,
};
const older = { ...base, _id: "s3", _creationTime: 2, date: "2026-11-20", time: "09:00" };
/** As the server sends them: newest first. */
const three = [lanai, priced, older];

const showingsDraftKey = (id: string) => `realplatform.showingDraft.v1:someone-else:p1:${id}`;
const netSheetDraftKey = "realplatform.netSheetDraft.v1:someone-else:p1";
const offerDraftKey = (id: string) => `realplatform.offerDraft.v1:someone-else:p1:${id}`;
const emptyForm = {
  date: "2026-12-08",
  time: "13:35",
  showingAgent: "",
  brokerage: "",
  interest: "",
  priceCameUp: false,
  conditionCameUp: false,
  feedback: "",
  followUp: false,
};
const offerForm = {
  label: "Offer 1",
  price: "400,000",
  financing: "",
  financingOther: "",
  downIsPercent: false,
  down: "",
  earnest: "",
  closingDate: "",
  contingencies: { ...NO_CONTINGENCIES },
  noContingencies: false,
  otherContingencies: "",
  contingencyNotes: "",
  concessions: "",
  escalationUpTo: "",
  escalationBy: "",
  escalationNotes: "",
  notes: "",
};

function workspace(stage: string) {
  const property = { ...house, stage, stageChangedAt: new Date(2026, 10, 15).getTime(), photoCount: 0, photosReadCount: 0, completedSteps: [] as string[] };
  return {
    property,
    photos: [],
    seller: null,
    agent,
    steps: stepsFor(property as never),
    progress: stageProgress(property as never),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
}

const board = (canEdit = true) => <ShowingsSection property={house} agent={agent} canEdit={canEdit} />;
const editor = () => within(screen.getByRole("form"));
const preview = () => screen.getByRole("region", { name: "The seller update text" }).textContent ?? "";
const box = (label: string) => editor().getByLabelText(label) as HTMLInputElement;
const added = () => state.calls.filter((call) => call.name === "propertyShowings:add");

describe("showings: logging one from the driveway", () => {
  it("starts at today and now (rounded down to 5 minutes), puts the first tap in the feedback box, and saves what was chosen", async () => {
    render(board());
    expect(screen.getByText("Log each showing and what the showing agent said. The seller update lays it out as you wrote it.")).toBeInTheDocument();
    expect(screen.getByText("No showings logged yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    expect(box("Date").value).toBe("2026-12-08");
    expect(box("Time").value).toBe("13:35");
    expect(box("Date")).toHaveAttribute("max", "2026-12-08");
    expect(screen.getByText("Change it if the showing was earlier.")).toBeInTheDocument();
    expect(document.activeElement).toBe(box("What the showing agent said"));
    expect(
      screen.getByText(
        "Write what was said about the house, not about the buyers or the neighbours. As they said it, like: Liked the kitchen, thought the yard was small. The seller update prints this as written.",
      ),
    ).toBeInTheDocument();
    // The first tap lands in the feedback box: its description says when the showing is logged for.
    const said = (element: Element) =>
      (element.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
    expect(said(box("What the showing agent said"))[0]).toBe(
      "For December 8, 2026, 1:35 PM: change the date and time above if the showing was earlier.",
    );
    expect(said(box("I still need to get back to this agent"))).toEqual(["Shows on Today under To get back to. Marking it done there or here clears this tick."]);
    expect(box("What the showing agent said")).not.toHaveAttribute("placeholder");

    const interest = within(editor().getByRole("group", { name: "Interest" }));
    expect(interest.getAllByRole("button").map((button) => button.textContent)).toEqual(["Not said", "Interested", "Not interested"]);
    expect(interest.getByRole("button", { name: "Not said" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(interest.getByRole("button", { name: "Not interested" }));
    expect(interest.getByRole("button", { name: "Not interested" })).toHaveAttribute("aria-pressed", "true");
    expect(interest.getByRole("button", { name: "Not said" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(box("Price came up"));
    fireEvent.change(box("What the showing agent said"), { target: { value: "  Felt priced above the street.  " } });
    fireEvent.change(box("Showing agent"), { target: { value: "Pat Jones" } });
    fireEvent.click(box("I still need to get back to this agent"));
    expect(screen.getByText("These details are not saved yet.")).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(added()).toEqual([
      {
        name: "propertyShowings:add",
        args: {
          propertyId: "p1",
          terms: {
            date: "2026-12-08",
            time: "13:35",
            showingAgent: "Pat Jones",
            interest: "notInterested",
            priceCameUp: true,
            conditionCameUp: false,
            feedback: "Felt priced above the street.",
            followUp: true,
          },
        },
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Showing saved.");
  });

  it("says what is wrong under a box once it is left, refuses a later date or no time, and puts the focus on the first bad box", async () => {
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("Date"), { target: { value: "2026-12-09" } });
    expect(screen.queryByText(FUTURE_DATE)).not.toBeInTheDocument();
    fireEvent.blur(box("Date"));
    expect(screen.getByText(FUTURE_DATE)).toBeInTheDocument();
    expect(box("Date")).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(box("Time"), { target: { value: "" } });
    fireEvent.click(box("What the showing agent said"));
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    expect(screen.getByText("Pick a real time.")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Some boxes need fixing. Each one says what is wrong under it.");
    expect(document.activeElement).toBe(box("Date"));
    expect(added()).toEqual([]);
    fireEvent.change(box("Date"), { target: { value: "2026-12-08" } });
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    expect(document.activeElement).toBe(box("Time"));
  });

  it("nothing can be typed while the save is on its way; a refusal keeps the typing and takes the saved message away", async () => {
    let release = () => {};
    state.hold = new Promise((resolve) => (release = resolve));
    state.fail = "A property holds up to 300 showings. Remove an old one to log another.";
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("What the showing agent said"), { target: { value: "Nice" } });
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    expect(await screen.findByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(box("What the showing agent said")).toBeDisabled();
    await act(async () => release());
    expect(toast.dismiss).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("A property holds up to 300 showings. Remove an old one to log another.");
    expect(box("What the showing agent said").value).toBe("Nice");
    expect(box("What the showing agent said")).not.toBeDisabled();
  });

  it("warns before the page is left with unsaved details, and not after closing", () => {
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    fireEvent.change(box("What the showing agent said"), { target: { value: "Nice" } });
    expect(leave()).toBe(true);
    fireEvent.click(editor().getByRole("button", { name: "Close without saving" }));
    expect(leave()).toBe(false);
  });

  it("a property holding 300 showings cannot log another", () => {
    state.showings = Array.from({ length: 300 }, (_, n) => ({ ...older, _id: `x${n}` }));
    render(board());
    expect(screen.getByRole("button", { name: "Log a showing" })).toBeDisabled();
    expect(screen.getByText("A property holds up to 300 showings. Remove an old one to log another.")).toBeInTheDocument();
  });
});

describe("showings: the list", () => {
  it("lists them newest first with the counts, the agent's words, the feedback as written, and who showed it", () => {
    state.showings = three;
    render(board());
    expect(screen.getByText(/^3 showings logged/)).toBeInTheDocument();
    expect(screen.getByText("2 to get back to")).toBeInTheDocument();
    const items = within(screen.getByRole("list", { name: "Showings, newest first" })).getAllByRole("listitem");
    expect(items.map((item) => within(item).getByRole("heading").textContent)).toEqual([
      "December 7, 2026, 2:00 PM",
      "December 2, 2026, 10:30 AM",
      "November 20, 2026, 9:00 AM",
    ]);
    expect(within(items[0]).getByText("Interested")).toBeInTheDocument();
    expect(within(items[0]).getByText("Shown by Pat Jones, Gulf Realty")).toBeInTheDocument();
    expect(within(items[0]).getByText("Get back to them")).toBeInTheDocument();
    expect(within(items[1]).getByText("Not interested · Price came up")).toBeInTheDocument();
    expect(within(items[2]).getByText("No feedback written.")).toBeInTheDocument();
    expect(within(items[2]).getByText("Interest not said")).toBeInTheDocument();
    expect(within(items[2]).queryByText("Get back to them")).not.toBeInTheDocument();
  });

  it("a viewer reads them and can copy and download the seller update, but changes nothing", async () => {
    state.showings = three;
    render(board(false));
    expect(screen.getByText("The showings logged on this property and what the showing agents said.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log a showing" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit the showing/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove the showing/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy the text" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledTimes(1));
  });

  it("removing asks first, naming the showing", async () => {
    state.showings = three;
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Remove the showing on December 7, 2026, 2:00 PM" }));
    const dialog = within(screen.getByRole("alertdialog"));
    expect(dialog.getByText("Remove the showing on December 7, 2026, 2:00 PM?")).toBeInTheDocument();
    expect(dialog.getByText("It is deleted from this property. This cannot be undone.")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Keep it" })).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Showing removed."));
    expect(state.calls).toEqual([{ name: "propertyShowings:remove", args: { id: "s1" } }]);
  });
});

describe("showings: changing one saved elsewhere", () => {
  it("follows a newer saved copy while nothing is typed; with typing, keeps it and says so; saving sends the copy it was based on", async () => {
    state.showings = [lanai];
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    expect(editor().getByRole("button", { name: "Save" })).toBeDisabled();
    state.showings = [{ ...lanai, feedback: "Loved the lanai and the pool.", updatedAt: 200 }];
    rerender(board());
    expect(box("What the showing agent said").value).toBe("Loved the lanai and the pool.");
    expect(screen.queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
    fireEvent.change(box("What the showing agent said"), { target: { value: "Mine" } });
    state.showings = [{ ...lanai, feedback: "Theirs", updatedAt: 300 }];
    rerender(board());
    expect(box("What the showing agent said").value).toBe("Mine");
    expect(
      screen.getByText("This showing was saved again somewhere else while you were changing it. Saving here replaces those details with yours."),
    ).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toMatchObject({ name: "propertyShowings:update", args: { id: "s1", basedOn: 300, terms: { feedback: "Mine" } } });
  });

  it("takes the saved details on request", () => {
    state.showings = [lanai];
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    fireEvent.change(box("What the showing agent said"), { target: { value: "Mine" } });
    state.showings = [{ ...lanai, feedback: "Theirs", updatedAt: 300 }];
    rerender(board());
    fireEvent.click(editor().getByRole("button", { name: "Show the saved details instead" }));
    expect(box("What the showing agent said").value).toBe("Theirs");
    expect(screen.queryByText(/saved again somewhere else/)).not.toBeInTheDocument();
  });

  it("removed elsewhere: the typing stays, cannot be saved to it, and can be logged as a new showing", async () => {
    state.showings = [lanai];
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    fireEvent.change(box("What the showing agent said"), { target: { value: "Mine" } });
    state.showings = [];
    rerender(board());
    expect(screen.getByText("This showing was removed somewhere else, so it cannot be saved here. Your details are still below.")).toBeInTheDocument();
    expect(box("What the showing agent said").value).toBe("Mine");
    expect(editor().getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(editor().getByRole("button", { name: "Log these details as a new showing" }));
    expect(editor().getByRole("heading", { name: "A new showing" })).toBeInTheDocument();
    expect(box("What the showing agent said").value).toBe("Mine");
    expect(box("Date").value).toBe("2026-12-07");
    expect(window.sessionStorage.getItem(showingsDraftKey("s1"))).toBeNull();
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0].args).toMatchObject({ terms: { feedback: "Mine", date: "2026-12-07", showingAgent: "Pat Jones" } });
  });
});

describe("showings: removed elsewhere with nothing typed", () => {
  it("the saved details stay on the screen to log again, not emptied", () => {
    state.showings = [lanai];
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    state.showings = [];
    rerender(board());
    expect(screen.getByText("This showing was removed somewhere else, so it cannot be saved here. Your details are still below.")).toBeInTheDocument();
    expect(box("What the showing agent said").value).toBe("Loved the lanai.");
    expect(box("Date").value).toBe("2026-12-07");
  });
});

describe("showings: the saved message", () => {
  it("a refused save takes away the message from the save before it", async () => {
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Showing saved."));
    state.fail = "Not authorized: insufficient role";
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Not authorized: insufficient role"));
    expect(toast.dismiss).toHaveBeenCalledWith("saved-toast");
  });
});

describe("showings: unsaved details in this tab", () => {
  it("come back after leaving the page, the newest one open; closing without saving forgets them", () => {
    state.showings = [lanai];
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    fireEvent.change(box("What the showing agent said"), { target: { value: "Mine" } });
    expect(JSON.parse(window.sessionStorage.getItem(showingsDraftKey("s1")) ?? "null")).toMatchObject({ form: { feedback: "Mine" }, loaded: { _id: "s1" } });
    cleanup();
    render(board());
    expect(editor().getByRole("heading", { name: "Changing the showing on December 7, 2026, 2:00 PM" })).toBeInTheDocument();
    expect(box("What the showing agent said").value).toBe("Mine");
    expect(screen.getByText("These details are not saved yet.")).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Close without saving" }));
    expect(window.sessionStorage.getItem(showingsDraftKey("s1"))).toBeNull();
  });

  it("a kept draft for a showing removed since is dropped, never opened", async () => {
    state.showings = [lanai];
    window.sessionStorage.setItem(showingsDraftKey("gone"), JSON.stringify({ form: emptyForm, loaded: null, at: 5 }));
    render(board());
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    await waitFor(() => expect(window.sessionStorage.getItem(showingsDraftKey("gone"))).toBeNull());
  });
});

describe("showings: on the property page", () => {
  it("Live opens on Showings, first in the row, and the stage card jumps to it", () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} />);
    const row = within(screen.getByRole("group", { name: "Tools for this stage" }));
    expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["Showings", "Net sheet", "Offers", "Open house"]);
    expect(row.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Showings", level: 2 })).toBeInTheDocument();
    fireEvent.click(row.getByRole("button", { name: "Net sheet" }));
    const link = screen.getByRole("link", { name: "Showings: log each one and give the seller an update" });
    expect(link).toHaveAttribute("href", "#showings");
    fireEvent.click(link);
    expect(row.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
    // The checklist step stays as it was.
    expect(screen.getByText("Seller update sent this week")).toBeInTheDocument();
  });

  it("elsewhere, a link opens them only once some are logged; arriving with ?show=showings shows them", () => {
    state.workspace = workspace("under_contract");
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.queryByRole("link", { name: "Open the showings" })).not.toBeInTheDocument();
    cleanup();
    state.showings = three;
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("link", { name: "Open the showings" })).toHaveAttribute("href", "/dashboard/properties/p1?show=showings");
    cleanup();
    render(<PropertyWorkspace id={"p1" as never} show="showings" />);
    expect(screen.getByRole("heading", { name: "Showings", level: 2 })).toBeInTheDocument();
  });

  it("arriving with unsaved details opens the tool holding them; with two, the one typed in last", () => {
    state.workspace = workspace("live");
    state.offers = [];
    window.sessionStorage.setItem(showingsDraftKey("new"), JSON.stringify({ form: { ...emptyForm, feedback: "Mine" }, loaded: null, at: 1_000 }));
    window.sessionStorage.setItem(offerDraftKey("new"), JSON.stringify({ form: offerForm, loaded: null, at: 2_000 }));
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("button", { name: "Offers" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: "Showings: you have details that are not saved yet" })).toBeInTheDocument();
    // Each tool's draft says when it was last typed in.
    expect(JSON.parse(window.sessionStorage.getItem(offerDraftKey("new")) ?? "null").at).toBe(Date.now());
    cleanup();
    // The offers draft was written again when it opened (at now): the showings draft is typed in a minute later.
    const later = Date.now() + 60_000;
    window.sessionStorage.setItem(showingsDraftKey("new"), JSON.stringify({ form: { ...emptyForm, feedback: "Mine" }, loaded: null, at: later }));
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
    expect(box("What the showing agent said").value).toBe("Mine");
    cleanup();
    window.sessionStorage.setItem(netSheetDraftKey, JSON.stringify({ priceText: "400,000", rows: [], loaded: null, at: later + 60_000 }));
    render(<PropertyWorkspace id={"p1" as never} />);
    expect(screen.getByRole("button", { name: "Net sheet" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the Showings card link says when there are unsaved details, and stops once they are gone", () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} />);
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    expect(screen.queryByRole("link", { name: "Showings: you have details that are not saved yet" })).not.toBeInTheDocument();
    fireEvent.change(box("What the showing agent said"), { target: { value: "Nice" } });
    expect(screen.getByRole("link", { name: "Showings: you have details that are not saved yet" })).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Close without saving" }));
    expect(screen.getByRole("link", { name: "Showings: log each one and give the seller an update" })).toBeInTheDocument();
  });
});

describe("showings: the seller update", () => {
  const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
  const which = () => within(screen.getByRole("group", { name: "Which showings" }));
  const ticked = (when: string) => screen.getByLabelText(`Include ${when}`) as HTMLInputElement;
  const offCalls = () => state.calls.filter((call) => call.name === "propertyShowings:setOffSellerUpdate");

  it("starts with every saved showing up to today: the count and each one oldest first, without who showed it or any reminder", () => {
    state.showings = three;
    render(board());
    expect(which().getByRole("button", { name: "All showings" })).toHaveAttribute("aria-pressed", "true");
    expect(which().getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "Since it went live" })).not.toBeInTheDocument();
    expect(field("From").value).toBe("2026-11-20");
    expect(field("To").value).toBe("2026-12-08");
    expect(screen.queryByText(/outside these dates/)).not.toBeInTheDocument();
    expect(screen.getByText("Check the feedback for names or anything private before you send it.")).toBeInTheDocument();
    // The not-advice line once, inside the preview: that is what the seller gets.
    expect(screen.getAllByText(new RegExp(SELLER_UPDATE_NOT_ADVICE.slice(0, 30)))).toHaveLength(1);
    expect(preview().split("\n\n")).toEqual([
      "Showings at 12 Palm Way, Cape Coral, FL 33904, November 20, 2026 to December 8, 2026",
      "3 showings.",
      "November 20, 2026, 9:00 AM\nNo feedback written.",
      "December 2, 2026, 10:30 AM\nNot interested · Price came up\nFelt priced above the street.",
      "December 7, 2026, 2:00 PM\nInterested\nLoved the lanai.",
      SELLER_UPDATE_NOT_ADVICE,
      "Sam Agent · Sample Realty\n(239) 555-0100 · sam@example.com",
    ]);
    expect(preview()).not.toMatch(/Pat Jones|Gulf Realty|get back|follow/i);
    expect(preview()).not.toContain(PLATFORM_NAME);
  });

  it("with no showings it starts and ends today", () => {
    render(board());
    expect(field("From").value).toBe("2026-12-08");
    expect(preview()).toContain("No showings were logged from December 8, 2026 to December 8, 2026.");
  });

  it("Last 7 days narrows it and says what is left outside; one press takes them all in again", () => {
    state.showings = [...three, { ...older, _id: "s4", _creationTime: 4, date: "2026-11-30" }];
    render(board());
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    expect(which().getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "true");
    expect(which().getByRole("button", { name: "All showings" })).toHaveAttribute("aria-pressed", "false");
    expect(field("From").value).toBe("2026-12-02");
    expect(screen.getByText(/^2 logged showings are outside these dates \(the earliest was November 20, 2026\)\./)).toBeInTheDocument();
    expect(preview()).not.toMatch(/outside/);
    fireEvent.change(field("From"), { target: { value: "2026-11-25" } });
    expect(screen.getByText(/^1 logged showing is outside these dates \(it was on November 20, 2026\)\./)).toBeInTheDocument();
    // A date picked by hand: neither starting point is shown as chosen.
    expect(which().getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Include all showings" }));
    expect(field("From").value).toBe("2026-11-20");
    expect(which().getByRole("button", { name: "All showings" })).toHaveAttribute("aria-pressed", "true");
    expect(preview()).toContain("\n\n4 showings.\n\n");
  });

  it("refuses unreal dates, a From after the To, and a To after today", () => {
    state.showings = three;
    render(board());
    expect(field("To")).toHaveAttribute("max", "2026-12-08");
    fireEvent.change(field("From"), { target: { value: "2026-12-05" } });
    fireEvent.change(field("To"), { target: { value: "2026-12-01" } });
    expect(screen.getByText("The From date is after the To date.")).toBeInTheDocument();
    fireEvent.change(field("To"), { target: { value: "2026-12-09" } });
    expect(screen.getByText(FUTURE_DATE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the text" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeDisabled();
    fireEvent.change(field("To"), { target: { value: "" } });
    expect(screen.getByText("Pick real dates.")).toBeInTheDocument();
  });

  it("leaving one off is saved on the showing: the count still counts it, its card says so, and a new window shows it the same", async () => {
    state.showings = three;
    const { rerender } = render(board());
    fireEvent.click(ticked("December 7, 2026, 2:00 PM"));
    expect(ticked("December 7, 2026, 2:00 PM")).toBeDisabled();
    await waitFor(() => expect(ticked("December 7, 2026, 2:00 PM")).not.toBeDisabled());
    expect(offCalls()).toEqual([{ name: "propertyShowings:setOffSellerUpdate", args: { id: "s1", off: true, basedOn: 100 } }]);
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 101 }, priced, older];
    rerender(board());
    expect(ticked("December 7, 2026, 2:00 PM").checked).toBe(false);
    expect(preview()).toContain("\n\n3 showings. 2 are listed below.\n\n");
    expect(preview()).not.toContain("Loved the lanai.");
    const card = within(screen.getByRole("list", { name: "Showings, newest first" })).getAllByRole("listitem")[0];
    expect(within(card).getByText("Left off the seller update")).toBeInTheDocument();
    // A new window: nothing kept in the tab, and still left off.
    cleanup();
    window.sessionStorage.clear();
    render(board());
    expect(ticked("December 7, 2026, 2:00 PM").checked).toBe(false);
    fireEvent.click(ticked("December 7, 2026, 2:00 PM"));
    await waitFor(() => expect(offCalls()).toHaveLength(2));
    expect(offCalls()[1].args).toEqual({ id: "s1", off: false, basedOn: 101 });
  });

  it("a teammate who may only view sees what was left off, with the ticks locked and the reason in words", () => {
    state.showings = [{ ...lanai, offSellerUpdate: true }, priced, older];
    render(board(false));
    const tick = ticked("December 7, 2026, 2:00 PM");
    expect(tick.checked).toBe(false);
    expect(tick).toBeDisabled();
    expect(document.getElementById(tick.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Only people who can edit this property choose what goes in.",
    );
    expect(preview()).toContain("\n\n3 showings. 2 are listed below.\n\n");
  });

  it("a tick refused because the showing changed or went says so plainly", async () => {
    state.showings = three;
    state.fail = "This showing was just saved somewhere else. Your details are still on the screen: check them and save again.";
    render(board());
    fireEvent.click(ticked("December 7, 2026, 2:00 PM"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This showing changed or was removed somewhere else. Look at it again."));
  });

  it("copies the text with the prepared time; where the browser refuses, the text waits selected in a box to copy by hand", async () => {
    state.showings = three;
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Copy the text" }));
    // No wait before the write (Safari refuses one after a wait).
    expect(writeText).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Copied. Paste it into your own email or message to the seller."));
    const copied = writeText.mock.calls[0][0];
    expect(copied.split("\n\n")[0]).toBe(
      "Showings at 12 Palm Way, Cape Coral, FL 33904, November 20, 2026 to December 8, 2026\nPrepared December 8, 2026, 1:37:42 PM",
    );
    expect(copied.split("\n\n").slice(1)).toEqual(preview().split("\n\n").slice(1));
    expect(copied).not.toContain(PLATFORM_NAME);
    writeText.mockRejectedValueOnce(new Error("refused"));
    fireEvent.click(screen.getByRole("button", { name: "Copy the text" }));
    const fallback = (await screen.findByLabelText("The text to copy")) as HTMLTextAreaElement;
    expect(fallback.readOnly).toBe(true);
    expect(fallback.value).toBe(copied);
    expect(screen.getByText("Press Ctrl+C, or long-press and Copy.")).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(fallback));
    expect(fallback.selectionEnd - fallback.selectionStart).toBe(copied.length);
  });

  it("the box to copy by hand always holds the update as it is now", async () => {
    state.showings = three;
    const { rerender } = render(board());
    writeText.mockRejectedValueOnce(new Error("refused"));
    fireEvent.click(screen.getByRole("button", { name: "Copy the text" }));
    const fallback = () => screen.getByLabelText("The text to copy") as HTMLTextAreaElement;
    await screen.findByLabelText("The text to copy");
    expect(fallback().value).toContain("Loved the lanai.");
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 101 }, priced, older];
    rerender(board());
    expect(fallback().value).not.toContain("Loved the lanai.");
    expect(fallback().value).toContain("3 showings. 2 are listed below.");
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    expect(fallback().value).not.toContain("November 20, 2026, 9:00 AM");
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 101 }, { ...priced, feedback: "Changed after a call.", updatedAt: 200 }, older];
    rerender(board());
    expect(fallback().value).toContain("Changed after a call.");
    expect(fallback().value.split("\n\n").slice(1)).toEqual(preview().split("\n\n").slice(1));
  });

  it("downloads only the showings ticked in the dates, and waits while a showing has unsaved details", async () => {
    state.showings = [lanai, { ...priced, offSellerUpdate: true }, older];
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(state.pdf).toHaveBeenCalledTimes(1));
    const input = state.pdf.mock.calls[0][0] as { showings: { _id: string }[]; logged: number };
    expect(input).toMatchObject({ address: "12 Palm Way, Cape Coral, FL 33904", from: "2026-11-20", to: "2026-12-08", logged: 3, agent });
    expect(input.showings.map((showing) => showing._id)).toEqual(["s1", "s3"]);
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("What the showing agent said"), { target: { value: "Nice" } });
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Copy the text" })).toBeDisabled();
    expect(screen.getByText("Save first: the update shows the saved showings.")).toBeInTheDocument();
  });

  it("while the PDF is being made, nothing it is made from can be changed; after, all comes back", async () => {
    state.showings = three;
    let release = () => {};
    state.pdfHold = new Promise((resolve) => (release = resolve));
    render(board());
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    expect(await screen.findByRole("button", { name: "Making the PDF…" })).toBeDisabled();
    const locked = () => [
      field("From"),
      field("To"),
      ticked("December 7, 2026, 2:00 PM"),
      which().getByRole("button", { name: "All showings" }),
      which().getByRole("button", { name: "Last 7 days" }),
      screen.getByRole("button", { name: "Include all showings" }),
      screen.getByRole("button", { name: "Log a showing" }),
      screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }),
      screen.getByRole("button", { name: "Remove the showing on December 7, 2026, 2:00 PM" }),
      screen.getByRole("button", { name: "Mark as done: the showing on December 7, 2026, 2:00 PM" }),
    ];
    for (const control of locked()) expect(control, control.textContent || control.id).toBeDisabled();
    await act(async () => release());
    for (const control of locked()) expect(control, control.textContent || control.id).not.toBeDisabled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("a save landing while the PDF is made: nothing is downloaded, and the agent is told to press again", async () => {
    state.showings = three;
    let release = () => {};
    state.pdfHold = new Promise((resolve) => (release = resolve));
    const { rerender } = render(board());
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await screen.findByRole("button", { name: "Making the PDF…" });
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 200 }, priced, older];
    rerender(board());
    await act(async () => release());
    expect(await state.pdf.mock.results[0].value).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("The showings changed while the PDF was being made. Press Download PDF again.");
    // A save outside the dates changes nothing the PDF says: it downloads.
    vi.mocked(toast.error).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 200 }, priced, { ...older, feedback: "Later words.", updatedAt: 300 }];
    rerender(board());
    await waitFor(() => expect(state.pdf).toHaveBeenCalledTimes(2));
    expect(await state.pdf.mock.results[1].value).toBe(true);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("says under the preview when emoji or other characters cannot go on the PDF, and only then", () => {
    state.showings = [lanai];
    const { rerender } = render(board());
    const note = "Emoji and some characters cannot be printed on the PDF and are left out of it. The copied text keeps them.";
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    state.showings = [{ ...lanai, feedback: "Señora García said “too dark” – 50% of rooms." }];
    rerender(board());
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    state.showings = [{ ...lanai, feedback: "Buyers loved it 😍 but the price is high." }];
    rerender(board());
    expect(screen.getByText(note)).toBeInTheDocument();
    state.showings = [{ ...lanai, feedback: "Buyers loved it 😍 but the price is high.", offSellerUpdate: true }];
    rerender(board());
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("a page left open past midnight moves on to the new day, unless the agent picked the To date", () => {
    state.showings = three;
    render(board());
    vi.setSystemTime(new Date(2026, 11, 9, 0, 5));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(field("To").value).toBe("2026-12-09");
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    expect(field("From").value).toBe("2026-12-03");
    fireEvent.change(field("To"), { target: { value: "2026-12-07" } });
    vi.setSystemTime(new Date(2026, 11, 10, 9, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(field("To").value).toBe("2026-12-07");
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    expect(field("To").value).toBe("2026-12-10");
  });

  it("From and To are picked on their own, and the dates come back after a reload; untouched, nothing is kept", () => {
    state.showings = three;
    const kept = () => JSON.parse(window.sessionStorage.getItem("realplatform.sellerUpdate.v1:someone-else:p1") ?? "null");
    render(board());
    expect(kept()).toBeNull();
    fireEvent.change(field("From"), { target: { value: "2026-11-01" } });
    vi.setSystemTime(new Date(2026, 11, 9, 8, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(field("From").value).toBe("2026-11-01");
    expect(field("To").value).toBe("2026-12-09");
    expect(kept()).toEqual({ preset: "all", from: "2026-11-01", to: null });
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    expect(kept()).toEqual({ preset: "last7", from: null, to: null });
    cleanup();
    render(board());
    expect(which().getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "true");
    expect(field("From").value).toBe("2026-12-03");
  });
});

describe("showings: getting back to them", () => {
  const mark = (when: string) => screen.getByRole("button", { name: `Mark as done: the showing on ${when}` });

  it("one press marks it done, from the copy on screen, and the reader is put on that showing's heading; viewers do not get it", async () => {
    state.showings = three;
    render(board());
    expect(screen.getAllByRole("button", { name: /^Mark as done/ })).toHaveLength(2);
    fireEvent.click(mark("December 7, 2026, 2:00 PM"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Marked as done."));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "December 7, 2026, 2:00 PM" }));
    expect(state.calls).toEqual([
      {
        name: "propertyShowings:update",
        args: {
          id: "s1",
          basedOn: 100,
          terms: {
            date: "2026-12-07",
            time: "14:00",
            showingAgent: "Pat Jones",
            brokerage: "Gulf Realty",
            interest: "interested",
            priceCameUp: false,
            conditionCameUp: false,
            feedback: "Loved the lanai.",
            followUp: false,
          },
        },
      },
    ]);
    cleanup();
    render(board(false));
    expect(screen.queryByRole("button", { name: /^Mark as done/ })).not.toBeInTheDocument();
  });

  it("refused because the showing changed or went: one plain message; other refusals say their own", async () => {
    state.showings = three;
    render(board());
    for (const refusal of [
      "This showing was just saved somewhere else. Your details are still on the screen: check them and save again.",
      "Showing not found",
    ]) {
      state.fail = refusal;
      fireEvent.click(mark("December 7, 2026, 2:00 PM"));
      await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith("This showing changed or was removed somewhere else. Look at it again."));
      await waitFor(() => expect(mark("December 7, 2026, 2:00 PM")).not.toBeDisabled());
    }
    state.fail = "Not authorized: insufficient role";
    fireEvent.click(mark("December 7, 2026, 2:00 PM"));
    await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith("Not authorized: insufficient role"));
  });
});

describe("showings: logging it again by mistake, and who showed it before", () => {
  const twin = "This looks like the showing already logged for December 7, 2026, 2:00 PM.";

  it("the same date and time, or the same words on that date, is asked about before logging; Log it anyway logs it", async () => {
    state.showings = three;
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("Date"), { target: { value: "2026-12-07" } });
    fireEvent.change(box("Time"), { target: { value: "14:00" } });
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    expect(screen.getByText(twin)).toBeInTheDocument();
    expect(added()).toEqual([]);
    // Changing anything takes the question away; the same words (any case, spaces aside) on that date bring it back.
    fireEvent.change(box("Time"), { target: { value: "16:00" } });
    expect(screen.queryByText(twin)).not.toBeInTheDocument();
    fireEvent.change(box("What the showing agent said"), { target: { value: "  LOVED the lanai. " } });
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    expect(screen.getByText(twin)).toBeInTheDocument();
    fireEvent.click(editor().getByRole("button", { name: "Log it anyway" }));
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0].args).toMatchObject({ terms: { date: "2026-12-07", time: "16:00", feedback: "LOVED the lanai." } });
  });

  it("another date is never asked about; Close without saving under the question closes", () => {
    state.showings = three;
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("Date"), { target: { value: "2026-12-07" } });
    fireEvent.change(box("Time"), { target: { value: "14:00" } });
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    const question = screen.getByText(twin).parentElement as HTMLElement;
    fireEvent.click(within(question).getByRole("button", { name: "Close without saving" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(added()).toEqual([]);
  });

  it("offers who showed it before, most recent first, at most three, and fills both boxes", () => {
    state.showings = [
      { ...lanai, _id: "a", showingAgent: "Priya Raman", brokerage: "Harbor Key Realty" },
      { ...lanai, _id: "b", date: "2026-12-06", showingAgent: "Priya Raman", brokerage: "Harbor Key Realty" },
      { ...lanai, _id: "c", date: "2026-12-05", showingAgent: "Pat Jones", brokerage: undefined },
      { ...lanai, _id: "d", date: "2026-12-04", showingAgent: undefined, brokerage: "Gulf Realty" },
      { ...lanai, _id: "e", date: "2026-12-03", showingAgent: "Lee Park", brokerage: "Coastline" },
      { ...lanai, _id: "f", date: "2026-12-02", showingAgent: undefined, brokerage: undefined },
    ];
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    const choices = editor().getAllByRole("button", { name: /^Same as before: / });
    expect(choices.map((choice) => choice.getAttribute("aria-label"))).toEqual([
      "Same as before: Priya Raman, Harbor Key Realty",
      "Same as before: Pat Jones",
      "Same as before: Gulf Realty",
    ]);
    fireEvent.change(box("Their brokerage"), { target: { value: "Typed" } });
    fireEvent.click(choices[1]);
    expect(box("Showing agent").value).toBe("Pat Jones");
    expect(box("Their brokerage").value).toBe("");
    fireEvent.click(choices[0]);
    expect(box("Showing agent").value).toBe("Priya Raman");
    expect(box("Their brokerage").value).toBe("Harbor Key Realty");
  });

  it("offers nothing when no earlier showing says who showed it", () => {
    state.showings = [older];
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    expect(screen.queryByText("Same as before:")).not.toBeInTheDocument();
  });

  it("a refused date or time is not read out as the time the showing is for", () => {
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    const said = () =>
      (box("What the showing agent said").getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "");
    expect(said()[0]).toMatch(/^For December 8, 2026/);
    fireEvent.change(box("Date"), { target: { value: "2026-12-09" } });
    expect(said().join(" ")).not.toMatch(/^For |For December/);
    expect(document.getElementById("showing-feedback-when")).toBeNull();
  });
});

describe("showings: the editor and the clock", () => {
  it("a form opened before midnight and saved after takes a showing dated the new day; the latest date follows the clock", async () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 58));
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("Date"), { target: { value: "2026-12-09" } });
    fireEvent.blur(box("Date"));
    expect(screen.getByText(FUTURE_DATE)).toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 11, 9, 0, 2));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(box("Date")).toHaveAttribute("max", "2026-12-09");
    expect(screen.queryByText(FUTURE_DATE)).not.toBeInTheDocument();
    // Saved at once after midnight, before anything redraws: the save checks the clock itself.
    cleanup();
    vi.setSystemTime(new Date(2026, 11, 8, 23, 58));
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("Date"), { target: { value: "2026-12-09" } });
    vi.setSystemTime(new Date(2026, 11, 9, 0, 2));
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(added()[0].args).toMatchObject({ terms: { date: "2026-12-09" } });
  });

});

describe("showings: the fourth pass", () => {
  const banner = /saved again somewhere else/;
  const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
  const which = () => within(screen.getByRole("group", { name: "Which showings" }));

  it("an Include tick on the showing open in the editor changes no detail: no banner, and the save is based on it", async () => {
    state.showings = [lanai, priced, older];
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    fireEvent.change(box("What the showing agent said"), { target: { value: "Mine" } });
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 101 }, priced, older];
    rerender(board());
    expect(screen.queryByText(banner)).not.toBeInTheDocument();
    expect(box("What the showing agent said").value).toBe("Mine");
    fireEvent.click(editor().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toMatchObject({ name: "propertyShowings:update", args: { id: "s1", basedOn: 101, terms: { feedback: "Mine" } } });
  });

  it("with nothing typed, a tick is taken quietly too; a real change of a detail still shows the banner", () => {
    state.showings = [lanai, priced, older];
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Edit the showing on December 7, 2026, 2:00 PM" }));
    state.showings = [{ ...lanai, offSellerUpdate: true, updatedAt: 101 }, priced, older];
    rerender(board());
    expect(screen.queryByText(banner)).not.toBeInTheDocument();
    fireEvent.change(box("What the showing agent said"), { target: { value: "Mine" } });
    state.showings = [{ ...lanai, offSellerUpdate: true, feedback: "Theirs", updatedAt: 102 }, priced, older];
    rerender(board());
    expect(screen.getByText(banner)).toBeInTheDocument();
    expect(box("What the showing agent said").value).toBe("Mine");
  });

  it("an address changed while the PDF is made: nothing is downloaded", async () => {
    state.showings = three;
    let release = () => {};
    state.pdfHold = new Promise((resolve) => (release = resolve));
    const { rerender } = render(board());
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await screen.findByRole("button", { name: "Making the PDF…" });
    rerender(<ShowingsSection property={{ ...house, address: "14 Palm Way" }} agent={agent} canEdit />);
    await act(async () => release());
    expect(await state.pdf.mock.results[0].value).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("The showings changed while the PDF was being made. Press Download PDF again.");
  });

  it("a showing a teammate a time zone ahead dated tomorrow can be included: To reaches it, and no further", () => {
    state.showings = [{ ...lanai, _id: "ahead", _creationTime: 9, date: "2026-12-09", time: "08:00" }, ...three];
    render(board());
    expect(field("To").value).toBe("2026-12-09");
    expect(field("To")).toHaveAttribute("max", "2026-12-09");
    expect(screen.queryByText(/outside these dates/)).not.toBeInTheDocument();
    expect(preview()).toContain("\n\n4 showings.\n\n");
    fireEvent.click(which().getByRole("button", { name: "Last 7 days" }));
    expect(field("To").value).toBe("2026-12-08");
    // The one dated tomorrow is outside too, alongside the November one.
    expect(screen.getByText(/^2 logged showings are outside these dates \(the earliest was November 20, 2026\)\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Include all showings" }));
    expect(field("To").value).toBe("2026-12-09");
    expect(preview()).toContain("\n\n4 showings.\n\n");
    fireEvent.change(field("To"), { target: { value: "2026-12-10" } });
    expect(screen.getByText(FUTURE_DATE)).toBeInTheDocument();
  });
});

describe("showings: the last pass", () => {
  it("the Live checklist step points at the Showings tool, is not coming soon, and stays a tick made by hand", () => {
    state.workspace = workspace("live");
    render(<PropertyWorkspace id={"p1" as never} />);
    const step = screen.getByText("Seller update sent this week").closest("li") as HTMLElement;
    expect(within(step).queryByText("Tool coming soon")).not.toBeInTheDocument();
    expect(within(step).getByText("Make it in Showings, send it to the seller yourself, then tick this.")).toBeInTheDocument();
    expect(within(step).getByRole("checkbox", { name: "Seller update sent this week" })).not.toBeChecked();
    expect(screen.getByText("0 of 3 done")).toBeInTheDocument();
    const row = within(screen.getByRole("group", { name: "Tools for this stage" }));
    fireEvent.click(row.getByRole("button", { name: "Net sheet" }));
    fireEvent.click(within(step).getByRole("button", { name: "Go to showings" }));
    expect(row.getByRole("button", { name: "Showings" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the step's change leaves the Live count and the next step as they were", () => {
    const live = { stage: "live" as const, photoCount: 0, photosReadCount: 0 };
    expect(stepsFor(live).find((step) => step.key === "seller_updated")).toMatchObject({ manual: true, comingSoon: false, tool: "showings", done: false });
    expect(stageProgress(live)).toEqual({ done: 0, total: 3 });
    expect(nextStep(live)?.key).toBe("mls_entered");
    expect(nextStep({ ...live, completedSteps: ["mls_entered"] })?.key).toBe("open_house_held");
    expect(nextStep({ ...live, completedSteps: ["mls_entered", "open_house_held"] })?.key).toBe("seller_updated");
    expect(stageProgress({ ...live, completedSteps: ["seller_updated"] })).toEqual({ done: 1, total: 3 });
    expect(nextStep({ ...live, completedSteps: ["mls_entered", "open_house_held", "seller_updated"] })).toBeNull();
  });

  it("while the already-logged question shows, it takes the place of the usual buttons: one of each", () => {
    state.showings = three;
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Log a showing" }));
    fireEvent.change(box("Date"), { target: { value: "2026-12-07" } });
    fireEvent.change(box("Time"), { target: { value: "14:00" } });
    fireEvent.click(editor().getByRole("button", { name: "Log this showing" }));
    expect(screen.getByText("This looks like the showing already logged for December 7, 2026, 2:00 PM.")).toBeInTheDocument();
    expect(editor().queryByRole("button", { name: "Log this showing" })).not.toBeInTheDocument();
    expect(editor().getAllByRole("button", { name: "Close without saving" })).toHaveLength(1);
    expect(editor().getAllByRole("button", { name: "Log it anyway" })).toHaveLength(1);
    fireEvent.change(box("Time"), { target: { value: "15:00" } });
    expect(editor().getByRole("button", { name: "Log this showing" })).toBeInTheDocument();
  });

  it("the remove question quotes the start of what was said, so two on one day are told apart", () => {
    const long = "The buyers liked the kitchen and the screened lanai, but they thought the guest bathroom needed a full update.";
    state.showings = [{ ...lanai, feedback: long }, { ...older, date: "2026-12-07", time: "15:00", _id: "s5" }];
    render(board());
    fireEvent.click(screen.getByRole("button", { name: "Remove the showing on December 7, 2026, 2:00 PM" }));
    const dialog = within(screen.getByRole("alertdialog"));
    expect(dialog.getByText(`“${Array.from(long).slice(0, 80).join("").trimEnd()}…”`)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove the showing on December 7, 2026, 3:00 PM" }));
    expect(within(screen.getByRole("alertdialog")).getByText("No feedback written.")).toBeInTheDocument();
  });
});
