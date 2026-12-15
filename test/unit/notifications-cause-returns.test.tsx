import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import AlertsPage from "@/app/(dashboard)/dashboard/alerts/page";

/**
 * Walk 22: a notice that goes out of sight once its cause is fixed (it has a `kind`) is not marked read by opening its
 * screen, so if the cause comes back the notice comes back unread and is counted. Every other button marks it read, as
 * before.
 */

const state = vi.hoisted(() => ({
  calls: [] as Array<{ name: string; args: unknown }>,
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest} onClick={(event) => { (rest as { onClick?: (e: unknown) => void }).onClick?.(event); event.preventDefault(); }}>
      {children}
    </a>
  ),
}));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      return null;
    };
  },
}));
const rows = [
  {
    _id: "m", type: "system", message: "Follow-up emails are waiting and have not been sent. Add your mailing address in Settings.",
    isRead: false, kind: "mailing_address", place: "mailing_address", createdAt: Date.now() - 60_000,
  },
  {
    _id: "p", type: "system", contactId: "k1", place: "campaigns", isRead: false, createdAt: Date.now() - 120_000,
    message: 'The follow-up email to Cy Reyes could not be sent after 3 tries because the email service refused it, so they are paused in "New buyers".',
  },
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
  state.calls = [];
});
const opened = async (name: string) => {
  fireEvent.click(screen.getByRole("link", { name }));
  await act(async () => undefined);
};

it("opening Settings from the mailing address notice leaves it unread", async () => {
  render(<AlertsPage />);
  await opened("Open Settings");
  expect(state.calls).toEqual([]);
  // Still says so, and can still be marked read by hand.
  expect(screen.getByRole("button", { name: /^Mark as read: Follow-up emails are waiting/ })).toBeInTheDocument();
});

it("a notice with no such cause is marked read by either of its buttons, as before", async () => {
  render(<AlertsPage />);
  await opened("Open Campaigns");
  expect(state.calls).toEqual([{ name: "alerts:markAsRead", args: { id: "p" } }]);
  state.calls = [];
  await opened("Open contact");
  expect(state.calls).toEqual([{ name: "alerts:markAsRead", args: { id: "p" } }]);
});

it("the paused notice shows both its buttons: to the contact and to Campaigns", () => {
  render(<AlertsPage />);
  const links = screen.getAllByRole("link").map((link) => [link.textContent?.trim(), link.getAttribute("href")]);
  expect(links).toEqual([
    ["Open Settings", "/dashboard/settings"],
    ["Open contact", "/dashboard/contacts/k1"],
    ["Open Campaigns", "/dashboard/campaigns"],
  ]);
});
