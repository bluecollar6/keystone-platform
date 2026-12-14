import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import AlertsPage from "@/app/(dashboard)/dashboard/alerts/page";
import { NotificationsBell } from "@/components/dashboard/notifications-bell";

type ToastOptions = { action?: { label: string; onClick: () => void }; duration?: number };
const state = vi.hoisted(() => ({
  list: undefined as unknown,
  unread: undefined as unknown,
  role: "owner",
  markAllResult: { marked: 0, more: false } as unknown,
  dismissFailure: null as Error | null,
  calls: [] as Array<{ name: string; args: unknown }>,
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest} onClick={(event) => { (rest as { onClick?: (e: unknown) => void }).onClick?.(event); event.preventDefault(); }}>
      {children}
    </a>
  ),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (name === "alerts:dismiss" && state.dismissFailure) throw state.dismissFailure;
      return name === "alerts:markAllAsRead" ? state.markAllResult : null;
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "alerts:unreadCount") return state.unread;
    return state.list;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  state.list = undefined;
  state.unread = undefined;
  state.role = "owner";
  state.calls = [];
  state.markAllResult = { marked: 0, more: false };
  state.dismissFailure = null;
});

// Midday: "3 hours ago" is then the same day whatever time the tests are run (before 3 in the morning it is "Yesterday").
const now = new Date(2026, 11, 9, 12, 0).getTime();
const rows = [
  { _id: "a1", type: "activity", message: "New text from Ann: hello", isRead: false, contactId: "c1", createdAt: now - 5 * 60_000 },
  { _id: "a2", type: "behavioral", message: "Bob looked at 4 homes today", isRead: false, createdAt: now - 3 * 3_600_000 },
  { _id: "a3", type: "system", message: "The drip email to Cy could not be sent", isRead: true, createdAt: now - 2 * 86_400_000 },
];
const messages = () =>
  within(screen.getByRole("list", { name: "Notifications" }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("p + p")?.textContent);
const dismissed = () => state.calls.filter((call) => call.name === "alerts:dismiss").map((call) => call.args);
const lastToast = () => state.toast.mock.calls.at(-1) as [string, ToastOptions];

describe("the notifications page", () => {
  it("says it is loading, then lists them in plain words with no kind labels", () => {
    vi.useFakeTimers({ now });
    const { rerender } = render(<AlertsPage />);
    // Two status lines: this one, and the quiet "Marked as read." line under the description (empty until then).
    expect(screen.getAllByRole("status").map((line) => line.textContent)).toContain("Loading your notifications…");
    state.list = rows;
    state.unread = { count: 2, more: false };
    rerender(<AlertsPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Notifications2 unread");
    expect(screen.getByText("Things that need you, newest first, such as a campaign email that could not be sent. Ones you have read stay in this list. Ones you remove can be brought back with Undo for a few seconds; after that they are gone for good.")).toBeInTheDocument();
    expect(messages()).toEqual(["New text from Ann: hello", "Bob looked at 4 homes today", "The drip email to Cy could not be sent"]);
    expect(screen.getByText("5 min ago")).toBeInTheDocument();
    expect(screen.getByText("3 hours ago")).toBeInTheDocument();
    expect(screen.getAllByText("Unread.")).toHaveLength(2);
    expect(screen.queryByText(/^(System|Activity|Behavioral)$/)).toBeNull();
    // Every button has a name and shows without hovering.
    // Each named with the notification's first words, so a screen reader hears which one.
    expect(screen.getAllByRole("button", { name: /^Mark as read: / }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Mark as read: New text from Ann: hello",
      "Mark as read: Bob looked at 4 homes today",
    ]);
    expect(screen.getAllByRole("button", { name: /^Remove: / })[2]).toHaveAccessibleName("Remove: The drip email to Cy could…");
    expect(screen.getAllByRole("button", { name: /^Remove: / })).toHaveLength(3);
  });

  it("with none: a true empty state, and no Mark all", () => {
    state.list = [];
    state.unread = { count: 0, more: false };
    render(<AlertsPage />);
    expect(screen.getByText("Nothing new")).toBeInTheDocument();
    expect(screen.getByText("When something needs you, such as a campaign email that could not be sent, it shows here.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
  });

  it("Remove hides it at once with an Undo; Undo brings it back and nothing is deleted", () => {
    vi.useFakeTimers();
    state.list = rows;
    render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[1]);
    expect(messages()).toEqual(["New text from Ann: hello", "The drip email to Cy could not be sent"]);
    const [words, options] = lastToast();
    expect(words).toBe("Notification removed.");
    expect(options.action?.label).toBe("Undo");
    act(() => options.action?.onClick());
    expect(messages()).toHaveLength(3);
    act(() => vi.advanceTimersByTime(10_000));
    expect(dismissed()).toEqual([]);
  });

  it("the delete is sent when the Undo time ends, once", () => {
    vi.useFakeTimers();
    state.list = rows;
    render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    act(() => vi.advanceTimersByTime(5_999));
    expect(dismissed()).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    expect(dismissed()).toEqual([{ id: "a1" }]);
    // Undo too late does nothing.
    act(() => lastToast()[1].action?.onClick());
    expect(messages()).toHaveLength(2);
    act(() => vi.advanceTimersByTime(10_000));
    expect(dismissed()).toEqual([{ id: "a1" }]);
  });

  it("removing another sends the first at once", () => {
    vi.useFakeTimers();
    state.list = rows;
    render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    const firstUndo = lastToast()[1].action;
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    expect(dismissed()).toEqual([{ id: "a1" }]);
    expect(messages()).toEqual(["The drip email to Cy could not be sent"]);
    // The first one's Undo no longer brings it back (it is deleted); the second's still does.
    act(() => firstUndo?.onClick());
    expect(messages()).toEqual(["The drip email to Cy could not be sent"]);
    act(() => lastToast()[1].action?.onClick());
    expect(messages()).toEqual(["Bob looked at 4 homes today", "The drip email to Cy could not be sent"]);
    expect(dismissed()).toEqual([{ id: "a1" }]);
  });

  it("leaving the page sends a waiting delete at once: going elsewhere in the app, or closing the tab", () => {
    state.list = rows;
    const first = render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    first.unmount();
    expect(dismissed()).toEqual([{ id: "a1" }]);

    render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[2]);
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(dismissed()).toEqual([{ id: "a1" }, { id: "a3" }]);
  });

  it("opening the contact marks it read, for someone who may edit", () => {
    state.list = rows;
    render(<AlertsPage />);
    const open = screen.getByRole("link", { name: "Open contact" });
    expect(open).toHaveAttribute("href", "/dashboard/contacts/c1");
    fireEvent.click(open);
    expect(state.calls).toEqual([{ name: "alerts:markAsRead", args: { id: "a1" } }]);
  });

  it("someone who may not edit sees the list, the line, no buttons, and opening a contact marks nothing", () => {
    state.list = rows;
    state.unread = { count: 2, more: false };
    state.role = "assistant";
    render(<AlertsPage />);
    expect(screen.getByText("Only people who can edit can clear notifications.")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toEqual([]);
    fireEvent.click(screen.getByRole("link", { name: "Open contact" }));
    expect(state.calls).toEqual([]);
  });

  it("Mark all as read; when more are left, it says to press again", async () => {
    state.list = rows;
    state.unread = { count: 99, more: true };
    state.markAllResult = { marked: 500, more: true };
    render(<AlertsPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Notifications99+ unread");
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith("Marked 500 as read. Press Mark all as read again for the rest."));
    expect(state.calls).toEqual([{ name: "alerts:markAllAsRead", args: {} }]);
  });
});

describe("after review", () => {
  it("once the delete is sent, the Undo toast leaves the screen: when its time ends, or when the page is left", () => {
    vi.useFakeTimers();
    state.list = rows;
    const view = render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    expect(state.toast.dismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(6_000));
    expect(state.toast.dismiss).toHaveBeenCalledWith("notification-removed");
    state.toast.dismiss.mockClear();
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    view.unmount();
    expect(state.toast.dismiss).toHaveBeenCalledWith("notification-removed");
    expect(dismissed()).toEqual([{ id: "a1" }, { id: "a2" }]);
  });

  it("one already removed elsewhere counts as removed (the server answers quietly); a failure brings it back and says so", async () => {
    state.list = rows;
    // The server no longer refuses one that is gone: it returns without doing anything.
    state.dismissFailure = null;
    const first = render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    await act(async () => undefined);
    expect(messages()).toEqual(["The drip email to Cy could not be sent"]);
    expect(state.toast.error).not.toHaveBeenCalled();
    first.unmount();

    // Any refusal now is a real one, even with the old words in it: it is shown again and the agent is told.
    state.dismissFailure = new Error("[CONVEX M(alerts:dismiss)] Server Error\nUncaught Error: Alert not found");
    const second = render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("That notification could not be removed. Try again."));
    second.unmount();
    state.toast.error.mockClear();

    state.dismissFailure = new Error("Connection lost");
    render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("That notification could not be removed. Try again."));
    expect(messages()).toEqual(["New text from Ann: hello", "The drip email to Cy could not be sent"]);
  });

  it("a removed unread one waiting for its Undo is left out of the count and of Mark all as read", () => {
    state.list = rows;
    state.unread = { count: 2, more: false };
    render(<AlertsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Notifications1 unread$/);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove: / })[0]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Notifications$/);
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
  });

  it("'Yesterday' is by calendar day; earlier today is in hours", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 9, 1, 0) });
    state.list = [
      { ...rows[0], _id: "x1", createdAt: new Date(2026, 11, 9, 0, 10).getTime() },
      { ...rows[0], _id: "x2", createdAt: new Date(2026, 11, 8, 23, 0).getTime() },
      { ...rows[0], _id: "x3", createdAt: new Date(2026, 11, 6, 23, 0).getTime() },
    ];
    const view = render(<AlertsPage />);
    expect(Array.from(document.querySelectorAll("time")).map((time) => time.textContent)).toEqual(["50 min ago", "Yesterday", "3 days ago"]);
    view.unmount();
    vi.setSystemTime(new Date(2026, 11, 9, 20, 0));
    state.list = [{ ...rows[0], _id: "x4", createdAt: new Date(2026, 11, 9, 1, 0).getTime() }];
    render(<AlertsPage />);
    expect(document.querySelector("time")).toHaveTextContent("19 hours ago");
  });
});

describe("the bell", () => {
  it("says how many are unread, 99+ past 99, and nothing at none", () => {
    state.unread = { count: 0, more: false };
    const { rerender } = render(<NotificationsBell />);
    const bell = () => screen.getByRole("link");
    expect(bell()).toHaveAccessibleName("Notifications");
    expect(bell()).toHaveAttribute("href", "/dashboard/alerts");
    expect(bell()).toHaveTextContent("");
    state.unread = { count: 3, more: false };
    rerender(<NotificationsBell />);
    expect(bell()).toHaveAccessibleName("Notifications, 3 unread");
    expect(bell()).toHaveTextContent("3");
    state.unread = { count: 99, more: true };
    rerender(<NotificationsBell />);
    expect(bell()).toHaveAccessibleName("Notifications, 99+ unread");
    expect(bell()).toHaveTextContent("99+");
  });
});
