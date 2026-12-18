import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import CampaignsPage from "@/app/(dashboard)/dashboard/campaigns/page";
import NewslettersPage from "@/app/(dashboard)/dashboard/newsletters/page";
import NotificationsPage from "@/app/(dashboard)/dashboard/alerts/page";
import BlogPage from "@/app/(dashboard)/dashboard/blog/page";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
import { LIST_ROW, LIST_ROW_HOVER } from "@/components/dashboard/page-shell";

/**
 * One row style for lists, as Properties, Tasks, Showings and Content have: the rows sit on one paper sheet with
 * hairlines between them (not each on its own card); a row that opens as a whole answers the pointer in linen.
 */
const state = vi.hoisted(() => ({
  campaigns: [{ _id: "c1", name: "Open house follow-up", isActive: true, steps: [{ delayDays: 0, templateId: "t1", channel: "email" }] }],
  newsletters: [{ _id: "n1", name: "December news", status: "draft", createdAt: 1, updatedAt: 1 }],
  alerts: [
    { _id: "a1", type: "system", title: "One", message: "First.", isRead: false, createdAt: 2 },
    { _id: "a2", type: "system", title: "Two", message: "Second.", isRead: true, createdAt: 1 },
  ],
  posts: [{ _id: "p1", title: "Spring market", slug: "spring-market", isPublished: false, createdAt: 1, savedAt: 1 }],
  contacts: [{ _id: "k1", primaryName: "Ann Reachable", tags: [] }],
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashboard",
  useParams: () => ({}),
}));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
  usePaginatedQuery: () => ({ results: state.posts, status: "Exhausted", loadMore: vi.fn() }),
}));
vi.mock("@/hooks/use-admin-access", () => ({ useAdminAccess: () => true }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => true }));
vi.mock("@/hooks/use-contact-pages", () => ({
  useContactPages: () => ({ results: state.contacts, status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false }),
}));
vi.mock("@/components/dashboard/contact-details", () => ({ ContactDetails: () => null }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { _id: "o1", ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "templates:list") return { templates: [{ _id: "t1", name: "Welcome", cannotFill: [] }], full: false, usedInComplete: true };
    if (name === "campaigns:sendingProblems") return [];
    if (name === "campaigns:list") return state.campaigns;
    if (name === "newsletters:list") return state.newsletters;
    if (name === "newsletters:sender") return null;
    if (name === "alerts:list") return state.alerts;
    if (name === "alerts:unreadCount") return { count: 1, more: false };
    return undefined;
  },
}));

afterEach(cleanup);

/** The list is one sheet; each of its rows has the shared row style and is not a card of its own. */
function onOneSheet(list: HTMLElement) {
  expect(list).toHaveClass("bg-card", "rounded-xl");
  const rows = within(list).getAllByRole("listitem").filter((row) => row.parentElement === list);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row).toHaveClass(...LIST_ROW.split(" "));
    expect(row).not.toHaveClass("rounded-xl");
    expect(row).not.toHaveClass("shadow-soft");
  }
  return rows;
}

describe("the lists that were separate cards", () => {
  it("Campaigns", () => {
    render(<CampaignsPage />);
    onOneSheet(screen.getByRole("list", { name: "Campaigns" }));
  });

  it("Newsletters, whose row opens as a whole and answers the pointer in linen", () => {
    render(<NewslettersPage />);
    const [row] = onOneSheet(screen.getByRole("list", { name: "Newsletters" }));
    expect(row).toHaveClass(...LIST_ROW_HOVER.split(" "));
  });

  it("Notifications, an unread one still told from a read one", () => {
    render(<NotificationsPage />);
    const [unread, read] = onOneSheet(screen.getByRole("list", { name: "Notifications" }));
    expect(unread.className).not.toBe(read.className);
  });
});

it("Blog's rows take the same padding as the rest", () => {
  render(<BlogPage />);
  onOneSheet(screen.getByRole("list", { name: "Posts" }));
});

it("the Contacts index answers the pointer, and marks the open person, in linen", () => {
  render(<ContactWorkspace />);
  const row = within(screen.getByRole("complementary", { name: "Contact index" })).getByRole("link", { name: /Ann Reachable/ });
  expect(row).toHaveClass("hover:bg-linen/60", "aria-[current=page]:bg-linen");
  expect(row.className).not.toMatch(/secondary-fixed|aria-\[current=page\]:bg-muted/);
});
