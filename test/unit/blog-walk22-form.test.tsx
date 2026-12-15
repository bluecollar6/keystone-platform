import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";

/**
 * Walk 22, Set 3: the address words are true on both pages ((a): empty makes it from the title on a post never marked
 * ready, and keeps it on one that has been), and a title already used is said quietly under the title box (d).
 */

/** `used`: the title, as sent, that another post has. */
const state = vi.hoisted(() => ({ used: null as string | null, asked: [] as unknown[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => async () => ({ slug: "spring-market", savedAt: 200 }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    if (getFunctionName(ref) === "blog:titleUsed") {
      state.asked.push(args);
      return (args as { title: string }).title === state.used;
    }
    return undefined;
  },
}));
vi.mock("@/components/shared/rich-text-editor", () => ({ RichTextEditor: () => <div /> }));
import { BlogForm, type SavedPost } from "@/components/dashboard/blog-form";

afterEach(() => {
  cleanup();
  state.used = null;
  state.asked = [];
});

const post = (fields: { isPublished: boolean; slugFixed: boolean; publishedAt?: number }) =>
  ({ _id: "p1", title: "Spring market", slug: "spring-market", content: "<p>Hi</p>", savedAt: 100, ...fields }) as unknown as SavedPost;
const help = () => document.getElementById("post-address-help")!.textContent;

it("a new post: empty makes the address from the title, as before", () => {
  render(<BlogForm />);
  expect(help()).toBe("The last part of the post's web address, for example march-home-sales. Leave it empty to have it made from the title.");
});

it("a draft never marked ready: empty makes it from the title, on this page too", () => {
  render(<BlogForm post={post({ isPublished: false, slugFixed: false })} />);
  expect(help()).toBe("The last part of the post's web address. It is saved as /blog/spring-market. Leave it empty to have it made from the title.");
});

it("a draft that has been ready: empty keeps the address it has", () => {
  render(<BlogForm post={post({ isPublished: false, slugFixed: false, publishedAt: 50 })} />);
  expect(help()).toBe("The last part of the post's web address. It is saved as /blog/spring-market. Leave it empty to keep it.");
});

it("a title another post has: said quietly under the box once typing stops, and Save still works", async () => {
  state.used = "  Market   update ";
  render(<BlogForm post={post({ isPublished: false, slugFixed: false })} />);
  // Its own title, which only it has: nothing is said.
  await waitFor(() => expect(state.asked).toContainEqual({ title: "Spring market", except: "p1" }));
  expect(screen.queryByText("You already have a post with this title.")).toBeNull();
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  Market   update " } });
  const line = await screen.findByText("You already have a post with this title.");
  expect(line.id).toBe("post-title-same");
  expect(line.getAttribute("role")).toBeNull();
  expect(screen.getByLabelText("Title").getAttribute("aria-describedby")).toContain("post-title-same");
  expect(state.asked.at(-1)).toEqual({ title: "  Market   update ", except: "p1" });
  expect(screen.getByRole("button", { name: /^Save/ })).toBeEnabled();
});

it("a new post asks without an id, and nothing is said while the title is unused or empty", async () => {
  render(<BlogForm />);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Rates" } });
  await waitFor(() => expect(state.asked).toContainEqual({ title: "Rates" }));
  expect(screen.queryByText("You already have a post with this title.")).toBeNull();
  state.asked = [];
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "   " } });
  await new Promise((resolve) => setTimeout(resolve, 450));
  expect(state.asked).toEqual([]);
});
