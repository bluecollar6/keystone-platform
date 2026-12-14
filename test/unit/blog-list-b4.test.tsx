import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

/**
 * Walk 21, Set B (B4), the list of posts: the title opens the post, two changed the same day are told apart by the
 * time, and a ready post says why it has no Delete.
 */

const state = vi.hoisted(() => ({ access: true as boolean | undefined, open: false, results: [] as unknown[] }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useMutation: () => vi.fn(),
  usePaginatedQuery: () => ({ results: state.results, status: "Exhausted", loadMore: vi.fn() }),
}));
vi.mock("@/hooks/use-admin-access", () => ({ useAdminAccess: () => state.access }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/feature-readiness")>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "agentWebsite" ? state.open : real.featureOn(key)) };
});
import BlogPage from "@/app/(dashboard)/dashboard/blog/page";

afterEach(() => {
  cleanup();
  state.access = true;
  state.open = false;
});

const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).getTime();
state.results = [
  { _id: "p1", title: "Spring market", slug: "spring-market", isPublished: false, createdAt: 1, savedAt: at(14, 15, 5) },
  { _id: "p2", title: "Open houses", slug: "open-houses", isPublished: true, publishedAt: 2, createdAt: 2, savedAt: at(14, 9, 30) },
  { _id: "p3", title: "Rates", slug: "rates", isPublished: false, createdAt: 3, savedAt: at(10, 11, 0) },
];
const row = (title: string) => screen.getByRole("heading", { name: title }).closest("li")!;

it("the title opens the post, for those who can edit it, and is big enough to tap on a phone", () => {
  render(<BlogPage />);
  const title = within(row("Spring market")).getByRole("link", { name: "Spring market" });
  expect(title.getAttribute("href")).toBe("/dashboard/blog/p1");
  expect(title.className).toContain("min-h-10");
});

it("for those who cannot edit, the title is only words", () => {
  state.access = false;
  render(<BlogPage />);
  expect(within(row("Spring market")).queryByRole("link")).toBeNull();
});

it("two posts changed the same day show the time as well; one alone that day shows the day only", () => {
  render(<BlogPage />);
  expect(within(row("Spring market")).getByText(/Last changed/).textContent).toBe("Last changed December 14, 2026 at 3:05 PM");
  expect(within(row("Open houses")).getByText(/Last changed/).textContent).toBe("Last changed December 14, 2026 at 9:30 AM");
  expect(within(row("Rates")).getByText(/Last changed/).textContent).toBe("Last changed December 10, 2026");
});

it("a ready post says why it has no Delete; a draft has Delete", () => {
  render(<BlogPage />);
  expect(within(row("Open houses")).queryByRole("button", { name: /Delete/ })).toBeNull();
  expect(within(row("Open houses")).getByText("Open it and press Back to draft to delete it.")).toBeInTheDocument();
  expect(within(row("Spring market")).getByRole("button", { name: "Delete Spring market" })).toBeInTheDocument();
  expect(within(row("Spring market")).queryByText(/to delete it\./)).toBeNull();
});

it("once websites are open, a post on the website says to take it off first", () => {
  state.open = true;
  render(<BlogPage />);
  expect(within(row("Open houses")).getByText("Take it off your website to delete it.")).toBeInTheDocument();
});
