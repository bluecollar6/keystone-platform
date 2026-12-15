import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";

/**
 * Set 3 review: the same-title note never speaks for a title that is no longer in the box, its line is kept so nothing
 * below it moves, and the address line says it follows the title only when it does.
 */

const state = vi.hoisted(() => ({ used: null as string | null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => async () => ({ slug: "home", savedAt: 200 }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    if (getFunctionName(ref) === "blog:titleUsed") return (args as { title: string }).title === state.used;
    return undefined;
  },
}));
vi.mock("@/components/shared/rich-text-editor", () => ({ RichTextEditor: () => <div /> }));
import { BlogForm, type SavedPost } from "@/components/dashboard/blog-form";

afterEach(() => {
  cleanup();
  state.used = null;
});

const NOTE = "You already have a post with this title.";
const post = (fields: { isPublished?: boolean; slugFixed?: boolean; publishedAt?: number; slugMade?: boolean } = {}) =>
  ({ _id: "p1", title: "Spring market", slug: "spring-market", content: "<p>Hi</p>", savedAt: 100, isPublished: false, slugFixed: false, ...fields }) as unknown as SavedPost;
const title = () => screen.getByLabelText("Title");
const help = () => document.getElementById("post-address-help")!.textContent;

it("typing on past a used title: the note goes at once, not after the typing stops", async () => {
  state.used = "Home";
  render(<BlogForm />);
  fireEvent.change(title(), { target: { value: "Home" } });
  await screen.findByText(NOTE);
  fireEvent.change(title(), { target: { value: "Home s" } });
  await act(async () => undefined);
  expect(screen.queryByText(NOTE)).toBeNull();
  expect(title().getAttribute("aria-describedby")).not.toContain("post-title-same");
  // Back to the used one: said again once the typing stops.
  fireEvent.change(title(), { target: { value: "Home" } });
  await waitFor(() => expect(screen.getByText(NOTE)).toBeInTheDocument());
});

it("the note's line is kept whether or not it is said, so nothing below it moves", async () => {
  state.used = "Home";
  render(<BlogForm />);
  const place = () => document.querySelector("[data-title-note]")!;
  expect(place().className).toContain("min-h-4");
  expect(place().textContent).toBe("");
  fireEvent.change(title(), { target: { value: "Home" } });
  await screen.findByText(NOTE);
  expect(place().textContent).toBe(NOTE);
});

it("a draft whose address the app made says it follows the title until one is typed", () => {
  render(<BlogForm post={post({ slugMade: true })} />);
  expect(help()).toBe(
    "The last part of the post's web address. It is saved as /blog/spring-market. It follows the title until you type your own. Leave it empty to have it made from the title.",
  );
});

it("a draft whose address was typed does not say it follows; one that has been ready never does", () => {
  const view = render(<BlogForm post={post({ slugMade: false })} />);
  expect(help()).not.toMatch(/follows the title/);
  view.unmount();
  render(<BlogForm post={post({ slugMade: true, publishedAt: 50 })} />);
  expect(help()).toBe("The last part of the post's web address. It is saved as /blog/spring-market. Leave it empty to keep it.");
});
