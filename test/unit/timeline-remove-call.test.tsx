import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";

/**
 * A logged call can be removed from its own Timeline row, by whoever undoCall lets (the server says until when, on the
 * row), for its ten minutes, after a confirm; the same mutation and the same words as the toast's Undo. No editing.
 */

const state = vi.hoisted(() => ({
  edit: true as boolean | undefined,
  list: null as unknown,
  undoCall: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: () => false }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => state.edit }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: never) => (getFunctionName(ref) === "communicationLog:timeline" ? state.list : undefined),
}));
vi.mock("convex/react", () => ({ useMutation: (ref: never) => (getFunctionName(ref) === "communicationLog:undoCall" ? state.undoCall : vi.fn()) }));
vi.mock("sonner", () => ({ toast: { success: state.success, error: state.error } }));

const NOW = new Date(2026, 11, 9, 16, 30).getTime();
const MINUTE = 60_000;
const AT = new Date(2026, 11, 9, 15, 12).getTime();
const row = (more: Record<string, unknown>) => ({
  _id: "m1", kind: "call", inbound: false, to: null, subject: null, preview: "", opens: false, status: null, at: AT, removableUntil: null, ...more,
});
const give = (rows: unknown[]) => {
  state.list = { rows, more: false, searched: null };
};
const ui = () => <CommunicationTimeline contactId={"contact" as Id<"contacts">} name="Maria Lopez" />;
const REMOVE = "Remove: Called Maria, Dec 9, 2026, 3:12 PM";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(NOW);
  state.undoCall.mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  Object.assign(state, { edit: true, list: null });
});

it("a call the server says may still be taken back has Remove on its own row; others, and notes, have none", () => {
  give([
    row({ _id: "c1", removableUntil: NOW + 5 * MINUTE }),
    row({ _id: "c2", inbound: true }),
    row({ _id: "c3", removableUntil: NOW - 1 }),
    row({ _id: "n1", kind: "note", preview: "Likes blue" }),
  ]);
  render(ui());
  const items = within(screen.getByRole("list", { name: "Timeline, newest first" })).getAllByRole("listitem");
  expect(within(items[0]).getByRole("button", { name: REMOVE })).toHaveTextContent("Remove");
  for (const item of items.slice(1)) expect(within(item).queryByRole("button", { name: /^Remove/ })).toBeNull();
});

it("someone who can only look, or whose access is not known yet, is offered no Remove", () => {
  give([row({ _id: "c1", removableUntil: NOW + 5 * MINUTE })]);
  for (const edit of [false, undefined]) {
    state.edit = edit;
    const view = render(ui());
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
    view.unmount();
  }
});

it("asks first, in words; Cancel leaves it be; Yes takes it back with the same mutation and words as Undo", async () => {
  give([row({ _id: "c1", removableUntil: NOW + 5 * MINUTE })]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: REMOVE }));
  expect(screen.getByText("Remove this call? This cannot be undone.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByText("Remove this call? This cannot be undone.")).toBeNull();
  expect(state.undoCall).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: REMOVE }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
  });
  expect(state.undoCall).toHaveBeenCalledWith({ id: "c1" });
  expect(state.success).toHaveBeenCalledWith("The call was taken back.");
});

it("refused by the server, or not reached, it says so as Undo does, with Try again", async () => {
  give([row({ _id: "c1", removableUntil: NOW + 5 * MINUTE })]);
  render(ui());
  state.undoCall.mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole("button", { name: REMOVE }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
  });
  expect(state.error).toHaveBeenLastCalledWith("This call can no longer be taken back.");
  state.undoCall.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: REMOVE }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
  });
  expect(state.error.mock.calls.at(-1)![0]).toBe("The call could not be taken back.");
  await act(async () => state.error.mock.calls.at(-1)![1].action.onClick());
  expect(state.success).toHaveBeenLastCalledWith("The call was taken back.");
});

it("once its ten minutes are over the Remove goes; a press after the limit says it can no longer be taken back", async () => {
  give([row({ _id: "c1", removableUntil: NOW + MINUTE })]);
  render(ui());
  fireEvent.click(screen.getByRole("button", { name: REMOVE }));
  // The confirm was opened in time; Yes is pressed after the limit.
  vi.setSystemTime(NOW + MINUTE + 1);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
  });
  expect(state.undoCall).not.toHaveBeenCalled();
  expect(state.error).toHaveBeenLastCalledWith("This call can no longer be taken back.");
  expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();

  cleanup();
  vi.setSystemTime(NOW);
  render(ui());
  expect(screen.getByRole("button", { name: REMOVE })).toBeInTheDocument();
  await act(async () => {
    vi.setSystemTime(NOW + MINUTE + 1);
    vi.advanceTimersByTime(MINUTE + 1);
  });
  expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
});
