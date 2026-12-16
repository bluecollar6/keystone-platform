import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";

/**
 * A logged call can be changed from its own Timeline row (who called, when, what was said) by whoever the server lets,
 * in the same form as logging one, filled in; the server keeps Last contacted true.
 */

const state = vi.hoisted(() => ({
  edit: true as boolean | undefined,
  list: null as unknown,
  full: undefined as unknown,
  editCall: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: () => false }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => state.edit }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: never) => {
    const name = getFunctionName(ref);
    return name === "communicationLog:timeline" ? state.list : name === "communicationLog:message" ? state.full : undefined;
  },
}));
vi.mock("convex/react", () => ({ useMutation: (ref: never) => (getFunctionName(ref) === "communicationLog:editCall" ? state.editCall : vi.fn()) }));
vi.mock("sonner", () => ({ toast: { success: state.success, error: state.error } }));

const NOW = new Date(2026, 11, 9, 16, 30).getTime();
// Logged with its seconds: a change of who called alone sends the very same time back.
const AT = new Date(2026, 11, 9, 15, 12, 40).getTime();
const WORDS = "Asked about January.\nCall back Friday.";
const row = (more: Record<string, unknown>) => ({
  _id: "c1", kind: "call", inbound: false, to: null, subject: null, preview: "Asked about January. Call back Friday.", opens: true, status: null, at: AT, mayChange: true, ...more,
});
const give = (rows: unknown[]) => {
  state.list = { rows, more: false, searched: null };
};
const ui = () => <CommunicationTimeline contactId={"contact" as Id<"contacts">} name="Maria Lopez" />;
const CHANGE = "Change: Called Maria, Dec 9, 2026, 3:12 PM";
const form = () => screen.getByRole("form", { name: "Change this call" });
const save = async () => {
  await act(async () => {
    fireEvent.click(within(form()).getByRole("button", { name: "Save changes" }));
  });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  state.editCall.mockResolvedValue(true);
  state.full = { text: WORDS, html: false };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  Object.assign(state, { edit: true, list: null, full: undefined });
});

it("a call the server lets them change has Change on its row; others, notes, and someone who can only look have none", () => {
  give([row({}), row({ _id: "c2", mayChange: false }), row({ _id: "n1", kind: "note", mayChange: false })]);
  render(ui());
  const items = within(screen.getByRole("list", { name: "Timeline, newest first" })).getAllByRole("listitem");
  expect(within(items[0]).getByRole("button", { name: CHANGE })).toHaveTextContent("Change");
  for (const item of items.slice(1)) expect(within(item).queryByRole("button", { name: /^Change/ })).toBeNull();
  cleanup();
  for (const edit of [false, undefined]) {
    state.edit = edit;
    const view = render(ui());
    expect(screen.queryByRole("button", { name: /^Change/ })).toBeNull();
    view.unmount();
  }
});

it("opens filled in with the call as it is, all its words included; who called alone changed sends the same time back", async () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  expect(within(form()).getByLabelText("Who called")).toHaveValue("outbound");
  expect(within(form()).getByLabelText("When")).toHaveValue("2026-12-09T15:12");
  expect(within(form()).getByLabelText("What you talked about (optional)")).toHaveValue(WORDS);
  expect(within(form()).getByLabelText("Who called")).toHaveFocus();
  fireEvent.change(within(form()).getByLabelText("Who called"), { target: { value: "inbound" } });
  await save();
  expect(state.editCall).toHaveBeenCalledWith({ id: "c1", direction: "inbound", callDate: AT, body: WORDS });
  expect(state.success).toHaveBeenCalledWith("The call was changed.");
  expect(screen.queryByRole("form", { name: "Change this call" })).toBeNull();
});

it("a new time is sent as the time in the box; the words are sent trimmed, and emptied when cleared", async () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  fireEvent.change(within(form()).getByLabelText("When"), { target: { value: "2026-12-09T14:00" } });
  fireEvent.change(within(form()).getByLabelText("What you talked about (optional)"), { target: { value: "  " } });
  await save();
  expect(state.editCall).toHaveBeenCalledWith({ id: "c1", direction: "outbound", callDate: new Date(2026, 11, 9, 14, 0).getTime(), body: "" });
});

it("no time, or one still to come, is said under the form and nothing is sent", async () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  fireEvent.change(within(form()).getByLabelText("When"), { target: { value: "" } });
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Choose the day and time of the call.");
  fireEvent.change(within(form()).getByLabelText("When"), { target: { value: "2026-12-10T09:00" } });
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("That time has not come yet. Choose when the call was.");
  expect(state.editCall).not.toHaveBeenCalled();
});

it("refused by the server it says so and closes; not reached, it keeps what was written and says to try again", async () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  state.editCall.mockRejectedValueOnce(new Error("offline"));
  fireEvent.change(within(form()).getByLabelText("What you talked about (optional)"), { target: { value: "New words" } });
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("The call could not be changed. What you wrote is still here: try again.");
  expect(within(form()).getByLabelText("What you talked about (optional)")).toHaveValue("New words");
  state.editCall.mockResolvedValueOnce(false);
  await save();
  expect(state.error).toHaveBeenCalledWith("This call can no longer be changed.");
  expect(screen.queryByRole("form", { name: "Change this call" })).toBeNull();
});

it("Cancel closes it, sends nothing, and puts the reader back on Change", () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  fireEvent.click(within(form()).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("form", { name: "Change this call" })).toBeNull();
  expect(state.editCall).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: CHANGE })).toHaveFocus();
});

it("while its words load it says so; a call gone in the meantime says it is no longer here", () => {
  give([row({})]);
  state.full = undefined;
  const view = render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  expect(screen.getByRole("status")).toHaveTextContent("Loading the call…");
  state.full = null;
  view.rerender(ui());
  expect(screen.getByText("This call is no longer here.")).toBeInTheDocument();
  expect(screen.queryByRole("form", { name: "Change this call" })).toBeNull();
});

it("a time touched and put back as it was still sends the call's exact time", async () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  fireEvent.change(within(form()).getByLabelText("When"), { target: { value: "2026-12-09T14:00" } });
  fireEvent.change(within(form()).getByLabelText("When"), { target: { value: "2026-12-09T15:12" } });
  await save();
  expect(state.editCall).toHaveBeenCalledWith({ id: "c1", direction: "outbound", callDate: AT, body: WORDS });
});

it("changed somewhere else while the form was open: Save says so and sends nothing, the time box untouched or not", async () => {
  give([row({})]);
  const view = render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  // A colleague moves the call an hour earlier.
  give([row({ at: AT - 60 * 60_000 })]);
  view.rerender(ui());
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("This call was changed somewhere else. Look at it again.");
  fireEvent.change(within(form()).getByLabelText("Who called"), { target: { value: "inbound" } });
  await save();
  expect(state.editCall).not.toHaveBeenCalled();
  cleanup();
  // Who called, changed elsewhere, the same.
  give([row({})]);
  const again = render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  give([row({ inbound: true })]);
  again.rerender(ui());
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("This call was changed somewhere else. Look at it again.");
  expect(state.editCall).not.toHaveBeenCalled();
});

it("refused by the server in its own words, those words are shown", async () => {
  give([row({})]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: CHANGE }));
  state.editCall.mockRejectedValueOnce(new ConvexError("Keep the notes to 5000 characters."));
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Keep the notes to 5000 characters.");
});

it("Cancel is there while the call loads, and when it is gone; it puts the reader back on Change", () => {
  give([row({})]);
  for (const full of [undefined, null]) {
    state.full = full;
    const view = render(ui());
    fireEvent.click(screen.getByRole("button", { name: CHANGE }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/Loading the call…|This call is no longer here\./)).toBeNull();
    expect(screen.getByRole("button", { name: CHANGE })).toHaveFocus();
    view.unmount();
  }
});
