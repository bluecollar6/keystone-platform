import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ShowingsPage from "@/app/(dashboard)/dashboard/showings/page";

/**
 * The all-showings list: Done on each "Get back to them" line clears just that tick (setFollowUp, from the copy the list
 * showed), says "Marked as done.", and puts the reader on the page's heading. Only for people who can edit; a refusal
 * is said beside its own row.
 */

const state = vi.hoisted(() => ({
  found: undefined as unknown,
  access: true as boolean | undefined,
  setFollowUp: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => state.found }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => state.access }));
vi.mock("convex/react", () => ({ useMutation: () => state.setFollowUp }));
vi.mock("sonner", () => ({ toast: state.toast }));

const base = { priceCameUp: false, conditionCameUp: false, followUp: false };
const rows = [
  { ...base, _id: "s1", propertyId: "p1", address: "12 Palm Way", date: "2026-12-06", time: "14:00", followUp: true, updatedAt: 7 },
  { ...base, _id: "s2", propertyId: "p2", address: "9 Bay St", date: "2026-12-02", time: "10:30", updatedAt: 3 },
  { ...base, _id: "s3", propertyId: "p2", address: "9 Bay St", date: "2026-12-01", time: "09:00", followUp: true, updatedAt: 5 },
];
const DONE_PALM = "Done: get back to them about 12 Palm Way, December 6, 2026, 2:00 PM";
const DONE_BAY = "Done: get back to them about 9 Bay St, December 1, 2026, 9:00 AM";
const rowOf = (button: HTMLElement) => button.closest("li")!;

beforeEach(() => {
  state.found = { showings: rows, older: false };
  state.access = true;
  state.setFollowUp.mockReset();
  state.toast.success.mockReset();
  state.toast.error.mockReset();
});
afterEach(cleanup);

it("for someone who can edit: a Done on each ticked line only, named for its house and time", () => {
  render(<ShowingsPage />);
  const done = screen.getAllByRole("button", { name: /^Done:/ });
  expect(done.map((button) => button.getAttribute("aria-label"))).toEqual([DONE_PALM, DONE_BAY]);
  for (const button of done) {
    expect(button.textContent).toBe("Done");
    expect(rowOf(button)).toHaveTextContent("Get back to them");
  }
  const [, unticked] = within(screen.getByRole("list", { name: "Showings, newest first" })).getAllByRole("listitem");
  expect(within(unticked).queryByRole("button")).toBeNull();
});

it("hidden for someone who cannot edit, and while that is still being found out", () => {
  for (const access of [false, undefined]) {
    state.access = access;
    const view = render(<ShowingsPage />);
    expect(screen.queryByRole("button", { name: /^Done:/ })).toBeNull();
    expect(screen.getAllByText("Get back to them")).toHaveLength(2);
    view.unmount();
  }
});

it("clears just that tick, from the copy the list showed; says Marked as done. and puts the reader on the heading", async () => {
  state.setFollowUp.mockResolvedValue({ ok: true, updatedAt: 8 });
  render(<ShowingsPage />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: DONE_PALM }));
  });
  expect(state.setFollowUp).toHaveBeenCalledTimes(1);
  expect(state.setFollowUp).toHaveBeenCalledWith({ id: "s1", followUp: false, basedOn: 7 });
  expect(state.toast.success).toHaveBeenCalledWith("Marked as done.");
  expect(state.toast.error).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

it("is disabled while it saves, and only that row's", async () => {
  let finish: (answer: unknown) => void = () => {};
  state.setFollowUp.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  render(<ShowingsPage />);
  fireEvent.click(screen.getByRole("button", { name: DONE_PALM }));
  expect(screen.getByRole("button", { name: DONE_PALM })).toBeDisabled();
  expect(screen.getByRole("button", { name: DONE_BAY })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: DONE_PALM }));
  expect(state.setFollowUp).toHaveBeenCalledTimes(1);
  await act(async () => finish({ ok: true, updatedAt: 8 }));
  expect(screen.getByRole("button", { name: DONE_PALM })).toBeEnabled();
});

it("changed or removed somewhere else since: said beside that row in the house's own words, and nothing is said done", async () => {
  state.setFollowUp.mockResolvedValue({ ok: false });
  render(<ShowingsPage />);
  const button = screen.getByRole("button", { name: DONE_PALM });
  await act(async () => {
    fireEvent.click(button);
  });
  expect(within(rowOf(button)).getByRole("alert")).toHaveTextContent(
    "This showing changed or was removed somewhere else. Look at it again.",
  );
  expect(state.toast.success).not.toHaveBeenCalled();
  expect(screen.getAllByRole("alert")).toHaveLength(1);
});

it("a refusal is said beside the row through the server's own words, and a bare server error by a plain fallback", async () => {
  state.setFollowUp.mockRejectedValueOnce(new ConvexError("Only members who can edit can change showings."));
  render(<ShowingsPage />);
  const palm = screen.getByRole("button", { name: DONE_PALM });
  await act(async () => {
    fireEvent.click(palm);
  });
  expect(within(rowOf(palm)).getByRole("alert")).toHaveTextContent("Only members who can edit can change showings.");

  state.setFollowUp.mockRejectedValueOnce(new Error("[Request ID: 1] Server Error"));
  const bay = screen.getByRole("button", { name: DONE_BAY });
  await act(async () => {
    fireEvent.click(bay);
  });
  expect(within(rowOf(bay)).getByRole("alert")).toHaveTextContent("The showing could not be saved. Try again.");
  expect(state.toast.success).not.toHaveBeenCalled();

  // Pressing again clears the row's old words while it tries.
  state.setFollowUp.mockResolvedValueOnce({ ok: true, updatedAt: 9 });
  await act(async () => {
    fireEvent.click(palm);
  });
  expect(within(rowOf(palm)).queryByRole("alert")).toBeNull();
});
