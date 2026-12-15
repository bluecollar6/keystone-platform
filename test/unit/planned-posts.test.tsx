import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import PlannedPostsPage from "@/app/(dashboard)/dashboard/social/page";
import { weeksOf } from "@/components/dashboard/planned-month";
import { PLANNED_CHANGED, PLANNED_DELETED, PLANNED_FULL, plannedVersion } from "../../convex/lib/plannedPosts";

const state = vi.hoisted(() => ({
  planned: undefined as unknown,
  properties: [] as unknown[],
  social: undefined as unknown,
  access: true as boolean | undefined,
  calls: [] as Array<{ name: string; args: unknown }>,
  failure: "" as string | Error,
  asked: [] as Array<{ name: string; args: unknown }>,
  /** The window is wide enough for a month; false on a phone. */
  wide: true,
  /** Whether the post being changed is still there, when the list no longer has it. */
  exists: undefined as boolean | undefined,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.failure) throw typeof state.failure === "string" ? new Error(state.failure) : state.failure;
    return null;
  },
}));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => state.access }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    state.asked.push({ name, args });
    if (args === "skip") return undefined;
    if (name === "social:exists") return state.exists;
    return name === "social:planned" ? state.planned : name === "content:list" ? state.properties : state.social;
  },
}));
vi.mock("@/hooks/use-local-today", async (original) => ({ ...(await original<object>()), useLocalToday: () => "2026-12-10" }));

const post = (change: Record<string, unknown> = {}) => ({
  _id: "p1", words: "Come and see it.", places: ["facebook"], day: "2026-12-10", at: null, property: null, sourceChanged: false, posted: null, ...change,
});
const open = (toPost: unknown[] = [], posted: unknown[] = [], more: Record<string, unknown> = {}) => {
  state.planned = { toPost, posted, morePosted: false, full: false, ...more };
  return render(<PlannedPostsPage />);
};
const part = (name: string) => within(screen.getByRole("region", { name }));
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const writeText = vi.fn();

beforeEach(() => {
  Object.assign(state, { planned: undefined, properties: [], social: undefined, access: true, calls: [], failure: "", asked: [], wide: true, exists: undefined });
  vi.stubGlobal("matchMedia", () => ({ matches: state.wide, addEventListener: () => undefined, removeEventListener: () => undefined }));
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("the list", () => {
  it("says nothing is posted for them, and never that the program posts, schedules or is connected", () => {
    open([post()], [post({ _id: "p9", posted: { day: "2026-12-08", at: null, byYou: true } })]);
    expect(screen.getByText("Nothing is posted for you. On the day, copy the words and paste them yourself.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/schedul|publish|connect|likes|retry/i);
  });

  it("groups by day: late, today, coming up, none yet, posted; the soonest first", () => {
    open(
      [
        post({ _id: "a", words: "Later", day: "2026-12-20" }), post({ _id: "b", words: "Soon", day: "2026-12-11" }),
        post({ _id: "c", words: "Missed", day: "2026-12-01" }), post({ _id: "d", words: "Now" }), post({ _id: "e", words: "Some day", day: null }),
        // From before days were kept: its time, on this device's calendar.
        post({ _id: "f", words: "Timed", day: null, at: new Date(2026, 11, 12, 9).getTime() }),
      ],
      [post({ _id: "g", words: "Done", posted: { day: "2026-12-08", at: null, byYou: true } })],
    );
    expect(screen.getAllByRole("region").map((one) => one.getAttribute("aria-label"))).toEqual(["Late", "Today", "Coming up", "No day yet", "Posted"]);
    expect(part("Late").getByText("Missed")).toBeInTheDocument();
    expect(part("Coming up").getAllByRole("listitem").map((one) => one.textContent)).toEqual([
      expect.stringMatching(/^Fri, Dec 11.*Soon/), expect.stringMatching(/^Sat, Dec 12.*Timed/), expect.stringMatching(/^Sun, Dec 20.*Later/),
    ]);
    expect(part("Posted").getByText("You marked this as posted on Tue, Dec 8")).toBeInTheDocument();
  });

  it("one a teammate marked, and an old sample one, are only marked as posted", () => {
    open([], [post({ _id: "a", posted: { day: "2026-12-08", at: null, byYou: false } }), post({ _id: "b", posted: { day: null, at: null, byYou: false } })], { morePosted: true });
    expect(screen.getByText("Marked as posted on Tue, Dec 8")).toBeInTheDocument();
    expect(screen.getByText("Marked as posted")).toBeInTheDocument();
    expect(screen.getByText("Only the newest 2 are shown.")).toBeInTheDocument();
  });

  it("links to the property and its pictures only where there are some to make; says when its post has changed", () => {
    const property = { _id: "h1", address: "12 Palm Ave", toolOpen: true };
    const view = open([post({ property, sourceChanged: true })]);
    expect(screen.getByRole("link", { name: "12 Palm Ave" })).toHaveAttribute("href", "/dashboard/properties/h1?show=social");
    // A house may have no picture post: the line says where one would be, not that there is one (walk 24).
    expect(screen.getByText(/^If you made a picture post for this home, it is in/)).toHaveTextContent(
      "If you made a picture post for this home, it is in this property's posts.",
    );
    expect(screen.getByRole("link", { name: "this property's posts" })).toHaveAttribute("href", "/dashboard/properties/h1?show=social");
    expect(screen.queryByText(/For a picture|download one there/)).toBeNull();
    expect(screen.getByText(/has been changed since you planned this one\. These are the words from before\./)).toBeInTheDocument();
    view.unmount();
    open([post({ property: { ...property, toolOpen: false } })]);
    expect(screen.getByRole("link", { name: "12 Palm Ave" })).toHaveAttribute("href", "/dashboard/properties/h1");
    expect(screen.queryByText(/picture post/)).toBeNull();
  });

  it("copies the words and says where to paste them; when the browser refuses, shows them all and says so", async () => {
    const words = `First line.\n${"More words. ".repeat(30)}`;
    open([post({ words, places: ["facebook", "linkedin"] })]);
    expect(screen.getByRole("button", { name: "Show all the words" })).toHaveAttribute("aria-expanded", "false");
    await press(/^Copy the words/);
    expect(writeText).toHaveBeenCalledWith(words);
    expect(screen.getByRole("status")).toHaveTextContent("Copied. Paste it into Facebook and LinkedIn.");
    writeText.mockRejectedValue(new Error("no"));
    await press(/^Copy the words/);
    expect(screen.getByRole("status")).toHaveTextContent("This browser did not let us copy. Select the words above and copy them yourself.");
    expect(screen.getByRole("button", { name: "Show less" })).toBeInTheDocument();
  });

  it("I posted it marks it for today, once however often it is pressed; Undo takes it back", async () => {
    const view = open([post()]);
    const button = screen.getByRole("button", { name: "I posted it: Facebook, Thu, Dec 10" });
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(state.calls).toEqual([{ name: "social:markPosted", args: { id: "p1", day: "2026-12-10" } }]);
    view.unmount();
    state.calls = [];
    open([], [post({ posted: { day: "2026-12-10", at: null, byYou: true } })]);
    expect(screen.queryByRole("button", { name: /Copy|Change|Delete|I posted it/ })).toBeNull();
    await press(/^Undo/);
    expect(state.calls).toEqual([{ name: "social:undoPosted", args: { id: "p1" } }]);
  });

  it("a refusal is said, and nothing reads as posted", async () => {
    state.failure = "This post was deleted.";
    open([post()]);
    await press(/^I posted it/);
    expect(toast.error).toHaveBeenCalledWith("This post was deleted.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("a refusal of a live backend is said in its own words, beside the list and on the form", async () => {
    state.failure = Object.assign(new ConvexError(PLANNED_CHANGED), { message: "[Request ID: 1] Server Error" });
    open([post()]);
    await press(/^I posted it/);
    expect(toast.error).toHaveBeenCalledWith(PLANNED_CHANGED);
    await press(/^Change/);
    await press("Save");
    expect(screen.getByRole("alert")).toHaveTextContent(PLANNED_CHANGED);
  });

  it("while the list is full, Undo is off and says why; with room again it is on", () => {
    const posted = [post({ _id: "p9", posted: { day: "2026-12-08", at: null, byYou: true } })];
    const view = open([post()], posted, { full: true });
    expect(screen.getByRole("button", { name: /^Undo/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Undo/ })).toHaveAccessibleDescription("This cannot be undone while your list of planned posts is full.");
    view.unmount();
    open([post()], posted);
    expect(screen.getByRole("button", { name: /^Undo/ })).toBeEnabled();
    expect(screen.queryByText(/cannot be undone while/)).toBeNull();
  });

  it("asks before deleting", async () => {
    open([post()]);
    await press(/^Delete/);
    const asked = within(screen.getByRole("alertdialog", { name: "Delete this planned post?" }));
    expect(state.calls).toEqual([]);
    await act(async () => void fireEvent.click(asked.getByRole("button", { name: "Delete" })));
    expect(state.calls).toEqual([{ name: "social:remove", args: { id: "p1" } }]);
  });

  it("someone who may only look can read and copy, and is told why there is nothing else", () => {
    state.access = false;
    open([post()], [post({ _id: "p2", posted: { day: "2026-12-08", at: null, byYou: false } })]);
    expect(screen.getByText("Only people who can edit can plan posts or mark them as posted.")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["List", "Month", "Copy the words"]);
  });

  it("with none planned: says what to do, with one button; someone who may only look gets no button", () => {
    const view = open();
    expect(screen.getByRole("heading", { name: "No posts planned" })).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["Plan a post"]);
    view.unmount();
    state.access = false;
    open();
    expect(screen.getByText("When somebody in this workspace plans one, it is shown here.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("one main button on the page: Plan a post", () => {
    open([post(), post({ _id: "p2" })]);
    expect(screen.getAllByRole("button").filter((one) => /(^| )bg-primary( |$)/.test(one.className)).map((one) => one.textContent)).toEqual(["Plan a post"]);
  });

  it("with the most there can be, Plan a post is off and says why", () => {
    open([post()], [], { full: true });
    expect(screen.getByRole("button", { name: "Plan a post" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Plan a post" })).toHaveAccessibleDescription(PLANNED_FULL);
  });
});

describe("planning one", () => {
  const start = async () => {
    open();
    await press("Plan a post");
  };
  const HOME = { _id: "h1", address: "12 Palm Ave" };
  const WRITTEN = { posts: [{ occasion: "open_house", platform: "facebook", text: "Come on Saturday." }, { occasion: "open_house", platform: "short", text: "Open Saturday" }] };

  it("has a name on every box, no grey example text, and says that nothing is written for LinkedIn", async () => {
    await start();
    for (const box of screen.getAllByRole("textbox")) expect(box).not.toHaveAttribute("placeholder");
    expect(screen.getByRole("checkbox", { name: "LinkedIn" })).toHaveAccessibleDescription(
      "The posts written for a property are for Facebook and Instagram. For LinkedIn, type or change the words yourself.",
    );
  });

  it("says what is missing only after pressing, and sends nothing", async () => {
    await start();
    type("Day to post it", "2026-12-09");
    expect(screen.queryByText("Write the words first.")).toBeNull();
    await press("Plan this post");
    expect(screen.getByLabelText("What to post")).toHaveAccessibleDescription("Write the words first.");
    expect(screen.getByText("Tick at least one place.")).toBeInTheDocument();
    expect(screen.getByLabelText("Day to post it")).toHaveAccessibleDescription("That day has passed. Choose today or a later day.");
    expect(state.calls).toEqual([]);
  });

  it("in their own words: planned once, and the form closes", async () => {
    await start();
    type("What to post", "Hello Naples");
    fireEvent.click(screen.getByRole("checkbox", { name: "LinkedIn" }));
    const form = screen.getByRole("form", { name: "Plan a post" });
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(state.calls).toEqual([{ name: "social:plan", args: { words: "Hello Naples", places: ["linkedin"], day: "2026-12-10" } }]);
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("from a property's post: its words and its place, and where they came from", async () => {
    state.properties = [HOME];
    state.social = WRITTEN;
    await start();
    type("Property", "h1");
    type("Words", "open_house:facebook");
    expect(screen.getByLabelText("What to post")).toHaveValue("Come on Saturday.");
    expect(screen.getByRole("checkbox", { name: "Facebook" })).toBeChecked();
    await press("Plan this post");
    expect(state.calls[0].args).toEqual({
      words: "Come on Saturday.", places: ["facebook"], day: "2026-12-10", propertyId: "h1", from: { occasion: "open_house", platform: "facebook", text: "Come on Saturday." },
    });
  });

  it("back to their own words after choosing one: it is no longer a copy of that post", async () => {
    state.properties = [HOME];
    state.social = WRITTEN;
    await start();
    type("Property", "h1");
    type("Words", "open_house:facebook");
    type("Words", "");
    type("What to post", "My own");
    await press("Plan this post");
    expect(state.calls[0].args).toEqual({ words: "My own", places: ["facebook"], day: "2026-12-10", propertyId: "h1" });
  });

  it("never writes over what they typed: it offers the property's words instead", async () => {
    state.properties = [HOME];
    state.social = WRITTEN;
    await start();
    type("What to post", "My own");
    type("Property", "h1");
    type("Words", "open_house:short");
    expect(screen.getByLabelText("What to post")).toHaveValue("My own");
    await press("Use its words in place of yours");
    expect(screen.getByLabelText("What to post")).toHaveValue("Open Saturday");
    expect(screen.queryByRole("button", { name: "Use its words in place of yours" })).toBeNull();
  });

  it("a property with nothing written says so", async () => {
    state.properties = [HOME];
    state.social = { posts: [] };
    await start();
    type("Property", "h1");
    expect(screen.getByLabelText("Words")).toBeDisabled();
    expect(screen.getByLabelText("Words")).toHaveAccessibleDescription("No posts are written for this property yet, so type your own words.");
  });

  it("a save that is refused keeps the form and what was typed", async () => {
    state.failure = "Not now.";
    await start();
    type("What to post", "Hello");
    fireEvent.click(screen.getByRole("checkbox", { name: "Facebook" }));
    await press("Plan this post");
    expect(screen.getByRole("alert")).toHaveTextContent("Not now.");
    expect(screen.getByLabelText("What to post")).toHaveValue("Hello");
    state.failure = "";
    await press("Plan this post");
    expect(state.calls).toHaveLength(2);
  });

  it("changing a late one: its words can change while its day stays; a new day cannot be a past one", async () => {
    open([post({ day: "2026-12-01" })]);
    await press(/^Change/);
    type("What to post", "New words");
    type("Day to post it", "2026-12-02");
    await press("Save");
    expect(state.calls).toEqual([]);
    type("Day to post it", "2026-12-01");
    await press("Save");
    expect(state.calls).toEqual([{ name: "social:change", args: {
      id: "p1", words: "New words", places: ["facebook"], day: "2026-12-01", basedOn: plannedVersion({ words: "Come and see it.", places: ["facebook"], day: "2026-12-01" }),
    } }]);
  });

  it("saved by a teammate while it is open: what was typed stays, and the save still says what it was based on", async () => {
    const view = open([post()]);
    await press(/^Change/);
    type("What to post", "Mine");
    state.planned = { ...(state.planned as object), toPost: [post({ words: "From the teammate" })] };
    view.rerender(<PlannedPostsPage />);
    expect(screen.getByLabelText("What to post")).toHaveValue("Mine");
    await press("Save");
    expect(state.calls[0].args).toMatchObject({ words: "Mine", basedOn: plannedVersion({ words: "Come and see it.", places: ["facebook"], day: "2026-12-10" }) });
  });
});

describe("what is open stays open, whatever a teammate does to it", () => {
  const changeIt = async () => {
    const view = open([post({ property: { _id: "h1", address: "12 Palm Ave", toolOpen: true } }), post({ _id: "p2", words: "Other" })]);
    await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: /^Change/ })[0]));
    type("What to post", "Mine");
    const now = (toPost: unknown[], posted: unknown[] = []) => {
      state.planned = { ...(state.planned as object), toPost, posted };
      view.rerender(<PlannedPostsPage />);
    };
    return { now };
  };

  it("deleted: says so, keeps the words, and saves them as a new post for the same property", async () => {
    const { now } = await changeIt();
    // Refused first for another reason: that is not said of a post that is gone.
    state.failure = "Not now.";
    await press("Save");
    expect(screen.getByRole("alert")).toHaveTextContent("Not now.");
    state.exists = false;
    now([post({ _id: "p2", words: "Other" })]);
    expect(screen.getByRole("alert")).toHaveTextContent(PLANNED_DELETED);
    await press("Save as a new post");
    expect(screen.getAllByRole("alert").map((one) => one.textContent)).toEqual([PLANNED_DELETED, "Not now."]);
    state.failure = "";
    state.calls = [];
    expect(screen.getByLabelText("What to post")).toHaveValue("Mine");
    await press("Save as a new post");
    expect(state.calls).toEqual([{ name: "social:plan", args: { words: "Mine", places: ["facebook"], day: "2026-12-10", propertyId: "h1" } }]);
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("moved to another day, or marked as posted: the form and its words stay, and nothing says it was deleted", async () => {
    const { now } = await changeIt();
    now([post({ day: "2026-12-20" })]);
    // Still in the list: the server is not asked whether it is there.
    const asked = () => state.asked.filter((one) => one.name === "social:exists" && one.args !== "skip");
    expect(asked()).toEqual([]);
    expect(screen.getByLabelText("What to post")).toHaveValue("Mine");
    now([], [post({ posted: { day: "2026-12-10", at: null, byYou: false } })]);
    expect(screen.getByLabelText("What to post")).toHaveValue("Mine");
    expect(screen.queryByText(PLANNED_DELETED)).toBeNull();
    // Posted, and pushed off the list by newer ones: still there, so it was not deleted.
    for (const exists of [undefined, true]) {
      state.exists = exists;
      now([], [post({ _id: "p3", posted: { day: "2026-12-10", at: null, byYou: false } })]);
      expect(asked()[0].args).toEqual({ id: "p1" });
      expect(screen.queryByText(PLANNED_DELETED)).toBeNull();
      expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    }
  });

  it("one form at a time: the others say to finish this one first, and its own row says it is open above", async () => {
    await changeIt();
    const others = screen.getAllByRole("button", { name: /^Change/ });
    expect(others).toHaveLength(1);
    expect(others[0]).toBeDisabled();
    expect(others[0]).toHaveAccessibleDescription("Save or cancel this one before you open another.");
    expect(screen.getByText("You are changing this post above.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Plan a post" })).toBeNull();
  });
});

describe("the month", () => {
  const month = () => within(screen.getByRole("table"));
  const DONE = post({ _id: "g", words: "Done", day: "2026-12-20", posted: { day: "2026-12-08", at: null, byYou: true } });

  it("weeks start on Sunday and hold every day once, also in a month of four weeks", () => {
    const december = weeksOf("2026-12");
    expect([december.length, december[0], december.at(-1)]).toEqual([
      5, [null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"], ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null],
    ]);
    expect(weeksOf("2026-02")).toHaveLength(4);
    expect(weeksOf("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });

  it("each post on its day, one posted on the day it was posted; a day shows its posts below with all their buttons", async () => {
    open([post(), post({ _id: "b", words: "Twelfth", day: "2026-12-12" }), post({ _id: "n", words: "Some day", day: null })], [DONE]);
    expect(screen.queryByRole("table")).toBeNull();
    await press("Month");
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    expect(month().getByRole("button", { name: "Thu, Dec 10: 1 post" })).toHaveAttribute("aria-current", "date");
    expect(month().getByRole("button", { name: "Tue, Dec 8: 1 post" })).toHaveTextContent("Posted: Done");
    expect(month().getByRole("button", { name: "Sun, Dec 20: no posts" })).toBeInTheDocument();
    expect(screen.getByText("1 post has no day, so it is only in the list.")).toBeInTheDocument();
    expect(part("Thu, Dec 10").getByRole("button", { name: /^I posted it/ })).toBeInTheDocument();
    await press("Sat, Dec 12: 1 post");
    expect(part("Sat, Dec 12").getByText("Twelfth")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I posted it: Facebook, Thu, Dec 10" })).toBeNull();
  });

  it("goes to the months around it and back, across the year", async () => {
    open([post({ day: "2027-01-01", words: "New year" })]);
    await press("Month");
    await press("Month after");
    expect(screen.getByRole("heading", { name: "January 2027" })).toBeInTheDocument();
    expect(part("Fri, Jan 1, 2027").getByText("New year")).toBeInTheDocument();
    await press("This month");
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "This month" })).toBeNull();
  });

  it("says when late ones are in an earlier month, and goes to the first of them", async () => {
    const DONE_BEFORE = post({ _id: "z", posted: { day: "2026-10-02", at: null, byYou: true } });
    open([post({ _id: "a", day: "2026-12-01" }), post({ _id: "b", words: "Autumn", day: "2026-10-05" }), post({ _id: "c", day: "2026-11-30" })], [DONE_BEFORE]);
    await press("Month");
    expect(screen.getByText(/^2 late posts are in earlier months\./)).toBeInTheDocument();
    await press("Show the first");
    expect(screen.getByRole("heading", { name: "October 2026" })).toBeInTheDocument();
    expect(part("Mon, Oct 5").getByText("Autumn")).toBeInTheDocument();
    expect(screen.queryByText(/late post/)).toBeNull();
  });

  it("plans one for the day picked, never for one that has passed", async () => {
    open([post()]);
    await press("Month");
    await press("Wed, Dec 9: no posts");
    expect(screen.queryByRole("button", { name: "Plan a post for this day" })).toBeNull();
    await press("Tue, Dec 15: no posts");
    await press("Plan a post for this day");
    expect(screen.getByLabelText("Day to post it")).toHaveValue("2026-12-15");
    expect(screen.queryByRole("button", { name: "Plan a post for this day" })).toBeNull();
  });

  it("a day with more than fits says how many more", async () => {
    open(["a", "b", "c", "d"].map((_id) => post({ _id, words: `Post ${_id}` })));
    await press("Month");
    expect(month().getByRole("button", { name: "Thu, Dec 10: 4 posts" })).toHaveTextContent("and 2 more");
  });

  it("on a phone it stays a list; someone who may only look sees the month and can plan nothing in it", async () => {
    state.wide = false;
    const view = open([post()]);
    await press("Month");
    expect(screen.queryByRole("table")).toBeNull();
    expect(part("Today").getByText("Come and see it.")).toBeInTheDocument();
    view.unmount();
    Object.assign(state, { wide: true, access: false });
    open([post()]);
    await press("Month");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Plan a post/ })).toBeNull();
  });
});
