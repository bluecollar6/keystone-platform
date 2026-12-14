import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

/**
 * Walk 21, Set B (B5): what the post form says about its address. Before agent websites open, a ready post's address is
 * kept only while it is ready; once they are open, a post that has been up keeps it for good (as before).
 */

const state = vi.hoisted(() => ({ open: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => async () => ({ slug: "spring-market", savedAt: 200 }) }));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => undefined }));
vi.mock("@/components/shared/rich-text-editor", () => ({ RichTextEditor: () => <div /> }));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/feature-readiness")>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "agentWebsite" ? state.open : real.featureOn(key)) };
});
import { BlogForm, type SavedPost } from "@/components/dashboard/blog-form";

afterEach(() => {
  cleanup();
  state.open = false;
});

const post = (fields: { isPublished: boolean; slugFixed: boolean }) =>
  ({ _id: "p1", title: "Spring market", slug: "spring-market", content: "<p>Hi</p>", savedAt: 100, ...fields }) as unknown as SavedPost;

it("websites not open, a draft: its address is kept only while it is marked ready", () => {
  render(<BlogForm post={post({ isPublished: false, slugFixed: false })} />);
  expect(screen.getByText("While this post is marked ready, its address, /blog/spring-market, cannot be changed.")).toBeInTheDocument();
  expect(screen.queryByText(/Once this post is marked ready/)).not.toBeInTheDocument();
});

it("websites not open, a ready post: it says how to change the address, not that links keep working", () => {
  render(<BlogForm post={post({ isPublished: true, slugFixed: true })} />);
  expect(screen.getByText("It cannot be changed while the post is marked ready. Press Back to draft to change it.")).toBeInTheDocument();
  expect(screen.queryByText(/links to the post keep working/)).not.toBeInTheDocument();
});

it("websites open: the words are as before", () => {
  state.open = true;
  const view = render(<BlogForm post={post({ isPublished: false, slugFixed: false })} />);
  expect(screen.getByText("Once this post is on your website, its address, /blog/spring-market, cannot be changed.")).toBeInTheDocument();
  view.unmount();
  render(<BlogForm post={post({ isPublished: false, slugFixed: true })} />);
  expect(screen.getByText("It stays the same now, so links to the post keep working.")).toBeInTheDocument();
});
