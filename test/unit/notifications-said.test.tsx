import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import AlertsPage from "@/app/(dashboard)/dashboard/alerts/page";

/**
 * Walk 21: the page's words agree with Remove (which offers Undo for a few seconds), and marking as read says so quietly,
 * in a status line rather than a pop-up.
 */

const state = vi.hoisted(() => ({
  markAllResult: { marked: 2, more: false } as unknown,
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async () => (name === "alerts:markAllAsRead" ? state.markAllResult : null);
  },
}));
const rows = [
  { _id: "a1", type: "system", message: "Follow-up emails are waiting and have not been sent.", isRead: false, createdAt: Date.now() - 60_000 },
  { _id: "a2", type: "system", message: "Renaming Buyer to Buyers stopped part way.", isRead: false, createdAt: Date.now() - 120_000 },
];
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "alerts:unreadCount") return { count: 2, more: false };
    return rows;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.markAllResult = { marked: 2, more: false };
});

const status = () => screen.getAllByRole("status").map((one) => one.textContent).join("|");

it("says that a removed one can be brought back with Undo for a few seconds, then is gone for good", () => {
  render(<AlertsPage />);
  expect(screen.getByText(/Ones you remove can be brought back with Undo for a few seconds; after that they are gone for good\./)).toBeInTheDocument();
  expect(screen.queryByText(/Ones you remove are gone for good\./)).not.toBeInTheDocument();
});

it("marking one as read says so quietly, without a pop-up", async () => {
  render(<AlertsPage />);
  expect(status()).not.toContain("Marked as read.");
  fireEvent.click(screen.getByRole("button", { name: /^Mark as read: Follow-up emails/ }));
  await act(async () => undefined);
  expect(status()).toContain("Marked as read.");
  expect(state.toast).not.toHaveBeenCalled();
  expect(state.toast.success).not.toHaveBeenCalled();
});

it("Mark all as read says so quietly when it is done; with more left, the pop-up says what to do, as before", async () => {
  const view = render(<AlertsPage />);
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  await act(async () => undefined);
  expect(status()).toContain("All marked as read.");
  expect(state.toast).not.toHaveBeenCalled();
  view.unmount();

  state.markAllResult = { marked: 500, more: true };
  render(<AlertsPage />);
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  await act(async () => undefined);
  expect(state.toast).toHaveBeenCalledWith("Marked 500 as read. Press Mark all as read again for the rest.");
  expect(status()).not.toContain("All marked as read.");
});
