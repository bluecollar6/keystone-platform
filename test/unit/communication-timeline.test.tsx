import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";

type Args = { limit: number; channel?: string; search?: string; id?: string };
const state = vi.hoisted(() => ({
  edit: true as boolean | undefined,
  lists: {} as Record<string, unknown>,
  messages: {} as Record<string, unknown>,
  asked: [] as unknown[],
  logCall: vi.fn(),
  undoCall: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  /** The switches that are on: as for beta users, neither Compose email nor texting. */
  on: {} as Record<string, boolean>,
}));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: (key: string) => Boolean(state.on[key]) }));
const keyOf = ({ channel, search, limit }: Partial<Args>) => `${channel ?? "all"}/${search ?? ""}/${limit ?? 20}`;
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => state.edit }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: never, args: Args) => {
    if (getFunctionName(ref) === "communicationLog:message") return state.messages[args.id!];
    state.asked.push(args);
    return state.lists[keyOf(args)];
  },
}));
vi.mock("convex/react", () => ({
  useMutation: (ref: never) => (getFunctionName(ref) === "communicationLog:logCall" ? state.logCall : state.undoCall),
}));
vi.mock("sonner", () => ({ toast: { success: state.success, error: state.error } }));

const AT = new Date(2026, 11, 9, 15, 12).getTime();
const row = (more: Record<string, unknown>) => ({
  _id: "m1", kind: "note", inbound: false, to: null, subject: null, preview: "", opens: false, status: null, at: AT, ...more,
});
const give = (rows: unknown[], at: Partial<Args> = {}, rest: Record<string, unknown> = {}) => {
  state.lists[keyOf(at)] = { rows, more: false, searched: null, ...rest };
};
const many = (count: number) => Array.from({ length: count }, (_, at) => row({ _id: `n${at}`, preview: `note ${at}` }));
const ui = () => <CommunicationTimeline contactId={"contact" as Id<"contacts">} />;
const items = () => within(screen.getByRole("list", { name: "Timeline, newest first" })).getAllByRole("listitem");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 11, 9, 16, 30, 20));
  state.logCall.mockResolvedValue("call1");
  state.undoCall.mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  Object.assign(state, { edit: true, lists: {}, messages: {}, asked: [], on: {} });
});

it("says what each one is, to or from whom, and what became of what was sent", () => {
  give([
    row({ _id: "1", kind: "email", to: "dana@example.test", subject: "Homes", preview: "Two homes", status: "opened" }),
    row({ _id: "2", kind: "email", status: "unconfirmed" }),
    row({ _id: "3", kind: "sms", inbound: true, preview: "Yes" }),
    row({ _id: "4", kind: "sms", status: "failed" }),
    row({ _id: "5", kind: "call" }),
    row({ _id: "6", kind: "call", inbound: true }),
    row({ _id: "7", preview: "Likes blue" }),
    row({ _id: "8", kind: "inquiry", inbound: true, preview: "Still for sale?" }),
    row({ _id: "9", kind: "newsletter", subject: "March market update", status: "clicked" }),
  ]);
  render(ui());
  const date = "Dec 9, 2026, 3:12 PM";
  expect(items().map((item) => item.textContent)).toEqual([
    `Email to dana@example.testOpened${date}HomesTwo homes`,
    `Email to themCould not be confirmed${date}`,
    `Text from them${date}Yes`,
    `Text to themDid not go through${date}`,
    `Called them${date}`,
    `They called${date}`,
    `Note${date}Likes blue`,
    `Website inquiry${date}Still for sale?`,
    `Newsletter: March market updateClicked a link${date}`,
  ]);
  expect(screen.getByText("Replies to your emails go to your own inbox, not here.")).toBeInTheDocument();
});

it("opens a row by a real button, reads the whole message only then, and never runs what an email carries", () => {
  give([row({ kind: "email", subject: "Homes", preview: "Two homes", opens: true, status: "sent" })]);
  const { container, rerender } = render(ui());
  const button = screen.getByRole("button", { name: "Show all: Email to them, Dec 9, 2026, 3:12 PM" });
  expect(button).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Loading…")).toBeInTheDocument();
  state.messages.m1 = { text: "<p>Two <b>homes</b></p><script>bad()</script><img src=x onerror=bad()>", html: true };
  rerender(ui());
  expect(container.querySelector("b")).toHaveTextContent("homes");
  expect(container.querySelector("script, img")).toBeNull();
  expect(screen.queryByText("Two homes")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Show less/ }));
  expect(screen.getByText("Two homes")).toBeInTheDocument();
});

it("a message without more to read has no button; markup in a note is only words", () => {
  give([row({ preview: "<b>bold</b>" })]);
  const { container } = render(ui());
  expect(within(items()[0]).queryByRole("button")).toBeNull();
  expect(container.querySelector("li b")).toBeNull();
});

it("filters by kind and searches after a pause, with words for nothing yet, no match, and older ones not searched", () => {
  give(many(1));
  give([], { channel: "call" });
  give([], { channel: "call", search: "dock" }, { searched: { count: 200, older: true } });
  render(ui());
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "call" } });
  expect(screen.getByText("No calls yet.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: " dock " } });
  act(() => void vi.advanceTimersByTime(299));
  expect(state.asked.some((args) => (args as Args).search)).toBe(false);
  act(() => void vi.advanceTimersByTime(1));
  expect(state.asked.at(-1)).toEqual({ contactId: "contact", limit: 20, channel: "call", search: "dock" });
  expect(screen.getByText("Nothing here matches “dock”.")).toBeInTheDocument();
  expect(screen.getByText("Only the newest 200 calls were searched. There are older ones.")).toBeInTheDocument();
});

it("another filter never shows the last one's rows while it loads", () => {
  give(many(2));
  render(ui());
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "email" } });
  expect(screen.getByRole("status")).toHaveTextContent("Loading timeline…");
  expect(screen.queryByText("note 0")).toBeNull();
});

it("Show older keeps what is here while it loads, up to 100, and then says so", () => {
  for (const limit of [20, 40, 60, 80]) give(many(limit), { limit }, { more: true });
  const view = render(ui());
  for (let press = 0; press < 4; press++) fireEvent.click(screen.getByRole("button", { name: "Show older" }));
  expect(items()).toHaveLength(80);
  expect(screen.getByRole("button", { name: "Loading…" })).toBeInTheDocument();
  give(many(100), { limit: 100 }, { more: true });
  view.rerender(ui());
  expect(screen.getByText("These are the newest 100.")).toBeInTheDocument();
  expect(items()[80]).toHaveFocus();
});

it("very large emails: no Show older that would add nothing, only how many of the newest these are", () => {
  give(many(7), {}, { more: true });
  render(ui());
  expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  expect(screen.getByText("These are the newest 7.")).toBeInTheDocument();
});

it("nothing yet, loading, and no box holds grey example words", () => {
  const view = render(ui());
  expect(screen.getByRole("status")).toHaveTextContent("Loading timeline…");
  give([]);
  view.rerender(ui());
  expect(screen.getByText(/^Nothing here yet\. Calls you log/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Log a call" }));
  expect(view.container.querySelector("[placeholder]")).toBeNull();
});

it("someone who can only look, or whose access is not known yet, is offered no Log a call", () => {
  give([]);
  for (const edit of [false, undefined]) {
    state.edit = edit;
    const { unmount } = render(ui());
    expect(screen.queryByRole("button", { name: "Log a call" })).toBeNull();
    unmount();
  }
});

it("opened by See all notes: starts on the notes, with the reader there", () => {
  give(many(2), { channel: "note" });
  render(<CommunicationTimeline contactId={"contact" as Id<"contacts">} onNotes />);
  expect(screen.getByLabelText("Show")).toHaveValue("note");
  expect(screen.getByLabelText("Show")).toHaveFocus();
  expect(items()).toHaveLength(2);
});

const openLog = () => {
  give([]);
  render(ui());
  const button = screen.getByRole("button", { name: "Log a call" });
  fireEvent.click(button);
  return button;
};
const press = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
};

it("logs a call as now unless told otherwise, then offers Undo", async () => {
  const button = openLog();
  expect(screen.getByLabelText("Who called")).toHaveFocus();
  expect(screen.getByLabelText("When")).toHaveValue("2026-12-09T16:30");
  fireEvent.change(screen.getByLabelText("Who called"), { target: { value: "inbound" } });
  fireEvent.change(screen.getByLabelText(/^What you talked about/), { target: { value: "  January  " } });
  await press("Save call");
  expect(state.logCall).toHaveBeenCalledWith({ contactId: "contact", direction: "inbound", body: "January", callDate: new Date(2026, 11, 9, 16, 30).getTime() });
  expect(screen.queryByRole("form", { name: "Log a call" })).toBeNull();
  expect(button).toHaveFocus();
  const [words, { action }] = state.success.mock.calls[0];
  expect([words, action.label]).toEqual(["Call logged", "Undo"]);
  await act(async () => action.onClick());
  expect(state.undoCall).toHaveBeenCalledWith({ id: "call1" });
  expect(state.success).toHaveBeenLastCalledWith("The call was taken back.");
});

it("an Undo that is too late says so, and one that fails can be tried again", async () => {
  openLog();
  await press("Save call");
  const undo = state.success.mock.calls[0][1].action.onClick;
  state.undoCall.mockResolvedValueOnce(false);
  await act(async () => undo());
  expect(state.error).toHaveBeenLastCalledWith("This call can no longer be taken back.");
  state.undoCall.mockRejectedValueOnce(new Error("offline"));
  await act(async () => undo());
  expect(state.error.mock.calls.at(-1)![0]).toBe("The call could not be taken back.");
  await act(async () => state.error.mock.calls.at(-1)![1].action.onClick());
  expect(state.success).toHaveBeenLastCalledWith("The call was taken back.");
});

it("no date, a nonsense one or one still to come is refused with the reason; a failed save keeps what was written", async () => {
  openLog();
  const time = screen.getByLabelText("When");
  for (const [value, words] of [
    ["", "Choose the day and time of the call."],
    ["0202-12-09T10:00", "Choose the day and time of the call."],
    ["2026-12-10T10:00", "That time has not come yet. Choose when the call was."],
  ]) {
    fireEvent.change(time, { target: { value } });
    await press("Save call");
    expect(screen.getByRole("alert")).toHaveTextContent(words);
  }
  expect(state.logCall).not.toHaveBeenCalled();
  fireEvent.change(time, { target: { value: "2026-12-01T10:00" } });
  fireEvent.change(screen.getByLabelText(/^What you talked about/), { target: { value: "January" } });
  state.logCall.mockRejectedValueOnce(new Error("offline"));
  await press("Save call");
  expect(screen.getByRole("alert")).toHaveTextContent("still here: try again");
  expect(screen.getByLabelText(/^What you talked about/)).toHaveValue("January");
  await press("Save call");
  expect(state.logCall).toHaveBeenCalledTimes(2);
});

it("names, when there is nothing yet, only what can show here; and offers Texts only while texting is on", () => {
  give([]);
  const view = render(ui());
  const options = () => [...(screen.getByLabelText("Show") as HTMLSelectElement).options].map((option) => option.text);
  expect(screen.getByText("Nothing here yet. Calls you log and notes show here.")).toBeInTheDocument();
  expect(options()).toEqual(["Everything", "Emails", "Calls", "Notes"]);
  state.on = { contactCompose: true };
  view.rerender(ui());
  expect(screen.getByText("Nothing here yet. Calls you log, notes, and the emails sent from here show here.")).toBeInTheDocument();
  state.on = { contactTexting: true };
  view.rerender(ui());
  expect(screen.getByText("Nothing here yet. Calls you log, notes, and the texts sent from here show here.")).toBeInTheDocument();
  expect(options()).toEqual(["Everything", "Emails", "Texts", "Calls", "Notes"]);
  state.on = { contactCompose: true, contactTexting: true };
  view.rerender(ui());
  expect(screen.getByText("Nothing here yet. Calls you log, notes, and the emails and texts sent from here show here.")).toBeInTheDocument();
});
