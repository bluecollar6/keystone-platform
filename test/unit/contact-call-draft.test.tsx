import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline, type CallDraft } from "@/components/dashboard/communication-timeline";

/**
 * A half-typed call in "Log a call" is kept by the page around the Timeline (as the note box's words are), so going to
 * another tab and back finds it as it was. Saved, cancelled or closed, it is gone.
 */

const state = vi.hoisted(() => ({ logCall: vi.fn(), success: vi.fn(), error: vi.fn(), empty: { rows: [], more: false, searched: null } }));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: () => false }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => true }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: never) => (getFunctionName(ref) === "communicationLog:timeline" ? state.empty : undefined),
}));
vi.mock("convex/react", () => ({ useMutation: (ref: never) => (getFunctionName(ref) === "communicationLog:logCall" ? state.logCall : vi.fn()) }));
vi.mock("sonner", () => ({ toast: { success: state.success, error: state.error } }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 9, 16, 30, 20));
  state.logCall.mockResolvedValue("call1");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

/** The page around the Timeline: it keeps the draft; "Other tab" takes the Timeline away, as a tab switch does. */
function Page() {
  const [draft, setDraft] = useState<CallDraft | null>(null);
  const [onTimeline, setOnTimeline] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOnTimeline((now) => !now)}>
        Other tab
      </button>
      {onTimeline && <CommunicationTimeline contactId={"contact" as Id<"contacts">} draft={draft} onDraft={setDraft} />}
    </>
  );
}
const awayAndBack = () => {
  fireEvent.click(screen.getByRole("button", { name: "Other tab" }));
  expect(screen.queryByRole("form", { name: "Log a call" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Other tab" }));
};
const when = () => screen.getByLabelText("When") as HTMLInputElement;
const typeCall = () => {
  fireEvent.click(screen.getByRole("button", { name: "Log a call" }));
  fireEvent.change(screen.getByLabelText("Who called"), { target: { value: "inbound" } });
  fireEvent.change(when(), { target: { value: "2026-12-09T10:15" } });
  fireEvent.change(screen.getByLabelText("What you talked about (optional)"), { target: { value: "Wants to see homes in January" } });
};

it("a half-typed call is there as it was after going to another tab and back, and the reader is not pulled into it", () => {
  render(<Page />);
  typeCall();
  awayAndBack();
  expect(screen.getByRole("form", { name: "Log a call" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Log a call" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByLabelText("Who called")).toHaveValue("inbound");
  expect(when().value).toBe("2026-12-09T10:15");
  expect(screen.getByLabelText("What you talked about (optional)")).toHaveValue("Wants to see homes in January");
  expect(screen.getByLabelText("Who called")).not.toHaveFocus();
});

it("opened afresh it starts as before: I called them, now, nothing written, and the reader is put in it", () => {
  render(<Page />);
  fireEvent.click(screen.getByRole("button", { name: "Log a call" }));
  expect(screen.getByLabelText("Who called")).toHaveValue("outbound");
  expect(screen.getByLabelText("Who called")).toHaveFocus();
  expect(when().value).toBe("2026-12-09T16:30");
  expect(screen.getByLabelText("What you talked about (optional)")).toHaveValue("");
});

it.each([
  ["Cancel", () => fireEvent.click(screen.getByRole("button", { name: "Cancel" }))],
  ["pressing Log a call again", () => fireEvent.click(screen.getByRole("button", { name: "Log a call" }))],
])("closed by %s, it is gone: back from another tab it is shut, and opens empty", (_how, close) => {
  render(<Page />);
  typeCall();
  close();
  awayAndBack();
  expect(screen.queryByRole("form", { name: "Log a call" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Log a call" }));
  expect(screen.getByLabelText("What you talked about (optional)")).toHaveValue("");
  expect(screen.getByLabelText("Who called")).toHaveValue("outbound");
});

it("saved, it is gone; a save that failed keeps the words, also across tabs", async () => {
  render(<Page />);
  typeCall();
  state.logCall.mockRejectedValueOnce(new Error("offline"));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save call" }));
  });
  expect(screen.getByRole("alert")).toHaveTextContent("The call could not be saved.");
  awayAndBack();
  expect(screen.getByLabelText("What you talked about (optional)")).toHaveValue("Wants to see homes in January");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save call" }));
  });
  expect(state.logCall).toHaveBeenLastCalledWith({
    contactId: "contact", direction: "inbound", body: "Wants to see homes in January", callDate: new Date(2026, 11, 9, 10, 15).getTime(),
  });
  expect(screen.queryByRole("form", { name: "Log a call" })).toBeNull();
  awayAndBack();
  expect(screen.queryByRole("form", { name: "Log a call" })).toBeNull();
});
