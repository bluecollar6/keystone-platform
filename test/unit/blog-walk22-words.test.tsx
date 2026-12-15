import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

/** Walk 22, Set 3 (b): the list says whose job it is to put the website on the internet. */

const state = vi.hoisted(() => ({ open: false }));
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
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
}));
vi.mock("@/hooks/use-admin-access", () => ({ useAdminAccess: () => true }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/feature-readiness")>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "agentWebsite" ? state.open : real.featureOn(key)) };
});
import BlogPage from "@/app/(dashboard)/dashboard/blog/page";

afterEach(() => {
  cleanup();
  state.open = false;
});

it("websites not open: the list says it is ours to put the website on the internet", () => {
  render(<BlogPage />);
  expect(
    screen.getByText(
      "Your website is not on the internet yet. Opening it is ours to do, not yours. You can write posts now, and the ones marked ready go on it when it opens.",
    ),
  ).toBeInTheDocument();
});

it("websites open: nothing is said about it", () => {
  state.open = true;
  render(<BlogPage />);
  expect(screen.queryByText(/ours to do/)).toBeNull();
});
