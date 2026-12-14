import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import AlertsPage from "@/app/(dashboard)/dashboard/alerts/page";

/**
 * Walk 21, Set N: a notice that names a screen carries a button to it. The place is one of a fixed list (the server
 * never sends an address); a screen that is not open in this product shows no button.
 */

const state = vi.hoisted(() => ({
  calls: [] as Array<{ name: string; args: unknown }>,
  closed: new Set<string>(),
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
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/feature-readiness")>();
  return { ...real, isFeatureRouteAvailable: (href: string) => !state.closed.has(href) && real.isFeatureRouteAvailable(href) };
});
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
  { _id: "m", type: "system", message: "Follow-up emails are waiting and have not been sent. Add your mailing address in Settings.", isRead: false, place: "mailing_address", createdAt: Date.now() - 60_000 },
  { _id: "c", type: "system", message: '"Welcome" was not deleted: people are still in it.', isRead: false, place: "campaigns", createdAt: Date.now() - 120_000 },
  { _id: "t", type: "system", message: 'Follow-up emails that use the template "Welcome" are waiting.', isRead: true, place: "templates", createdAt: Date.now() - 180_000 },
  { _id: "g", type: "system", message: "Renaming Buyer to Buyers stopped part way.", isRead: true, place: "contact_tags", createdAt: Date.now() - 240_000 },
  { _id: "n", type: "activity", message: "New text from Ann: hello", isRead: true, createdAt: Date.now() - 300_000 },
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
  state.closed = new Set();
});

const item = (words: RegExp) => screen.getByText(words).closest("li")!;

it("each place shows as a button with its own words, to its own screen", () => {
  render(<AlertsPage />);
  const links = screen.getAllByRole("link").map((link) => [link.textContent?.trim(), link.getAttribute("href")]);
  expect(links).toEqual([
    ["Open Settings", "/dashboard/settings"],
    ["Open Campaigns", "/dashboard/campaigns"],
    ["Open Email templates", "/dashboard/templates"],
    ["Open Contact tags", "/dashboard/settings/tags"],
  ]);
  expect(item(/New text from Ann/).querySelector("a")).toBeNull();
});

it("opening an unread one from its button marks it as read, as Open contact does", async () => {
  render(<AlertsPage />);
  fireEvent.click(screen.getByRole("link", { name: "Open Settings" }));
  await act(async () => undefined);
  expect(state.calls).toEqual([{ name: "alerts:markAsRead", args: { id: "m" } }]);
});

it("a screen that is not open in this product shows no button", () => {
  state.closed = new Set(["/dashboard/templates"]);
  render(<AlertsPage />);
  expect(screen.queryByRole("link", { name: "Open Email templates" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open Campaigns" })).toBeInTheDocument();
});
