import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import { POST_CHANGED, STILL_PUBLISHED, TITLE_TOO_LONG } from "../../convex/lib/blogWords";
import BlogPage from "@/app/(dashboard)/dashboard/blog/page";
import NewPostPage from "@/app/(dashboard)/dashboard/blog/new/page";
import EditPostPage from "@/app/(dashboard)/dashboard/blog/[id]/page";

type Post = { _id: string; title: string; slug: string; slugFixed: boolean; content: string; isPublished: boolean; publishedAt?: number; savedAt: number };
const state = vi.hoisted(() => ({
  role: "owner" as string | null,
  websiteOn: false,
  post: undefined as unknown,
  // The post a form has just made ("new1"), as it comes back from the server.
  made: undefined as unknown,
  posts: { status: "Exhausted", results: [] as unknown[] },
  asked: [] as string[],
  calls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  failure: null as Error | null,
  wait: null as Promise<void> | null,
  push: vi.fn(),
  router: null as unknown,
  loadMore: vi.fn(),
}));
// One router for good, as the real one is.
state.router = { push: state.push };
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => state.router }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "me" } }) }));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: () => state.websiteOn }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: () => ({ ...state.posts, loadMore: state.loadMore }),
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      if (state.wait) await state.wait;
      if (state.failure) throw state.failure;
      if (name === "blog:create") return "new1";
      if (name === "blog:update") return { slug: String(args.slug ?? "spring-market") || "spring-market", savedAt: 200 };
      return { savedAt: 300 };
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    if (args !== "skip") state.asked.push(name);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return state.role === null ? undefined : { role: state.role };
    if (args === "skip") return undefined;
    return (args as { id: string }).id === "new1" ? state.made : state.post;
  },
}));
// A plain box in place of the editor. Like the real one it reads its text only when it is made.
vi.mock("@/components/shared/rich-text-editor", () => ({
  RichTextEditor: (props: { content: string; onChange: (html: string) => void; ariaLabelledBy?: string; headings?: boolean; links?: boolean }) => (
    <textarea
      defaultValue={props.content}
      onChange={(event) => props.onChange(event.target.value)}
      aria-labelledby={props.ariaLabelledBy}
      data-options={`${props.headings} ${props.links}`}
    />
  ),
}));

const draft: Post = { _id: "p1", title: "Spring market", slug: "spring-market", slugFixed: false, content: "<p>Prices rose.</p>", isPublished: false, savedAt: 100 };
const up: Post = { ...draft, slugFixed: true, isPublished: true, publishedAt: 50 };
const NOT_OPEN = "Your website is not on the internet yet, so nobody can read this there. Opening it is ours to do, not yours. Posts marked ready go on it when it opens.";

beforeEach(() => {
  Object.assign(state, { role: "owner", websiteOn: false, post: undefined, made: undefined, posts: { status: "Exhausted", results: [] }, asked: [], calls: [], failure: null, wait: null });
  state.push.mockReset();
  state.loadMore.mockReset();
  vi.mocked(toast.error).mockReset();
});
afterEach(cleanup);

const show = async (page: React.ReactNode) => {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(page);
  });
  return view;
};
const edit = (made?: string) => <EditPostPage params={Promise.resolve({ id: "p1" })} searchParams={Promise.resolve(made ? { made } : {})} />;
const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string) => act(async () => void fireEvent.click(button(name)));

// The list

it("the list says where each post stands; only a draft can be deleted", async () => {
  state.posts.results = [{ ...draft }, { ...up, _id: "p2", title: "Moving here" }];
  await show(<BlogPage />);
  const [first, second] = within(screen.getByRole("list", { name: "Posts" })).getAllByRole("listitem");
  expect(within(first).getByText("Draft")).toBeTruthy();
  expect(within(second).getByText("Ready")).toBeTruthy();
  expect(within(second).queryByText("On your website")).toBeNull();
  expect(within(first).getByRole("link", { name: "Edit Spring market" }).getAttribute("href")).toBe("/dashboard/blog/p1");
  expect(within(first).getByRole("button", { name: "Delete Spring market" })).toBeTruthy();
  expect(within(second).queryByRole("button")).toBeNull();
  cleanup();
  state.websiteOn = true;
  await show(<BlogPage />);
  expect(screen.getByText("On your website")).toBeTruthy();
  expect(screen.queryByText(/not on the internet yet/)).toBeNull();
});

it.each(["agent", "assistant"])("someone who is %s sees titles and status, with no button or link, and why", async (role) => {
  state.role = role;
  state.posts.results = [draft];
  await show(<BlogPage />);
  expect(screen.getByText("Spring market")).toBeTruthy();
  expect(screen.getByText("Only the owner or an admin can write posts.")).toBeTruthy();
  expect(screen.queryAllByRole("link")).toEqual([]);
  expect(screen.queryAllByRole("button")).toEqual([]);
});

it("deleting asks first, sends the version that was seen, and a refusal keeps the question open", async () => {
  state.posts.results = [draft];
  await show(<BlogPage />);
  await press("Delete Spring market");
  expect(state.calls).toEqual([]);
  state.failure = new Error("Server Error");
  await press("Delete");
  expect(toast.error).toHaveBeenCalledWith("The post could not be deleted. Try again.");
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  state.failure = null;
  await press("Delete");
  expect(state.calls.at(-1)).toEqual({ name: "blog:remove", args: { id: "p1", savedAt: 100 } });
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

it("a post changed while the question is open: it says so, in words about deleting, and Delete then works", async () => {
  state.posts.results = [draft];
  const view = await show(<BlogPage />);
  await press("Delete Spring market");
  state.failure = new ConvexError(POST_CHANGED);
  await press("Delete");
  expect(toast.error).toHaveBeenCalledWith("This post was changed somewhere else just now, so it was not deleted.");
  state.failure = null;
  state.posts = { status: "Exhausted", results: [{ ...draft, savedAt: 150 }] };
  await act(async () => view.rerender(<BlogPage />));
  expect(screen.getByText(/^This post was changed somewhere else since you pressed Delete\./)).toBeTruthy();
  await press("Delete");
  expect(state.calls.at(-1)).toEqual({ name: "blog:remove", args: { id: "p1", savedAt: 150 } });
});

it("a post marked ready while the question is open cannot be deleted, and nothing says it is on the website", async () => {
  state.posts.results = [draft];
  const view = await show(<BlogPage />);
  await press("Delete Spring market");
  state.posts = { status: "Exhausted", results: [{ ...draft, isPublished: true, savedAt: 150 }] };
  await act(async () => view.rerender(<BlogPage />));
  expect(screen.getByText(STILL_PUBLISHED)).toBeTruthy();
  expect(STILL_PUBLISHED).not.toMatch(/website/);
  expect(button("Delete").disabled).toBe(true);
});

it("once the post is gone the question closes and the top of the list has the focus", async () => {
  state.posts.results = [draft];
  const view = await show(<BlogPage />);
  await press("Delete Spring market");
  state.posts = { status: "Exhausted", results: [] };
  await act(async () => view.rerender(<BlogPage />));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Blog" })));
});

it("an empty blog says what to do, and a long one shows more when asked", async () => {
  await show(<BlogPage />);
  expect(screen.getByText("Write your first one with New post.")).toBeTruthy();
  cleanup();
  state.posts = { status: "CanLoadMore", results: [draft] };
  await show(<BlogPage />);
  await press("Show more posts");
  expect(state.loadMore).toHaveBeenCalledWith(20);
});

// Writing

it("a new post is saved as a draft, with its address left to the server, and opens on its own page", async () => {
  await show(<NewPostPage />);
  expect(box("Post").dataset.options).toBe("true true");
  expect(screen.queryByRole("button", { name: "Mark as ready" })).toBeNull();
  type("Title", "Spring market");
  type("Post", "<p>Prices rose.</p>");
  await press("Save draft");
  expect(state.calls).toEqual([{ name: "blog:create", args: { title: "Spring market", content: "<p>Prices rose.</p>", isPublished: false } }]);
  expect(state.push).toHaveBeenCalledWith("/dashboard/blog/new1?made=1");
  expect(button("Saving…").disabled).toBe(true);
});

it("two quick presses make one post", async () => {
  await show(<NewPostPage />);
  type("Title", "Spring market");
  await act(async () => {
    const form = button("Save draft").closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
  });
  expect(state.calls).toHaveLength(1);
});

it("words typed while a new post is saving are kept, saved onto the same post, and only then does its page open", async () => {
  const view = await show(<NewPostPage />);
  type("Title", "First");
  let finish!: () => void;
  state.wait = new Promise<void>((resolve) => (finish = resolve));
  await press("Save draft");
  type("Title", "First, and more");
  type("Post", "<p>More words.</p>");
  await act(async () => finish());
  state.wait = null;
  expect(state.push).not.toHaveBeenCalled();
  // Until the post it made has come back, nothing can be saved a second time.
  expect(button("Saving…").disabled).toBe(true);
  state.made = { ...draft, _id: "new1", title: "First", slug: "first", content: "", savedAt: 150 };
  await act(async () => view.rerender(<NewPostPage />));
  expect(box("Title").value).toBe("First, and more");
  expect(box("Post").value).toBe("<p>More words.</p>");
  expect(screen.getByText("Not saved yet.")).toBeTruthy();
  expect(screen.queryByText(/saved somewhere else/)).toBeNull();
  await press("Save draft");
  expect(state.calls.map((call) => call.name)).toEqual(["blog:create", "blog:update"]);
  expect(state.calls[1].args).toEqual({ id: "new1", title: "First, and more", content: "<p>More words.</p>", slug: "first", savedAt: 150 });
  expect(state.push).toHaveBeenCalledWith("/dashboard/blog/new1?made=1");
});

it("once its page is opening, nothing more can be typed in the form", async () => {
  await show(<NewPostPage />);
  type("Title", "First");
  expect(box("Title").closest("[inert]")).toBeNull();
  await press("Save draft");
  expect(box("Title").closest("[inert]")).not.toBeNull();
});

it("a title that is too long is not sent; one with extra spaces is judged and shown as it is kept", async () => {
  state.post = draft;
  await show(edit());
  type("Title", "a".repeat(151));
  await press("Save draft");
  expect(screen.getByRole("alert").textContent).toBe(TITLE_TOO_LONG);
  expect(state.calls).toEqual([]);
  type("Title", `  Spring${" ".repeat(150)}prices `);
  await press("Save draft");
  expect(state.calls).toHaveLength(1);
  expect(box("Title").value).toBe("Spring prices");
  expect(screen.queryByText("Not saved yet.")).toBeNull();
});

it("deleted somewhere else: with nothing typed it says so, and with words typed they can be saved as a new post", async () => {
  state.post = draft;
  const view = await show(edit());
  state.post = null;
  await act(async () => view.rerender(edit()));
  expect(screen.getByText("This post is not here. It may have been deleted.")).toBeTruthy();
  cleanup();
  state.post = draft;
  const again = await show(edit());
  type("Post", "<p>My words.</p>");
  state.post = null;
  await act(async () => again.rerender(edit()));
  expect(screen.getByText("This post was deleted somewhere else. What you wrote is still here: save it as a new post to keep it.")).toBeTruthy();
  expect(box("Post").value).toBe("<p>My words.</p>");
  expect(screen.queryByRole("button", { name: "Mark as ready" })).toBeNull();
  await press("Save as a new post");
  expect(state.calls).toEqual([{ name: "blog:create", args: { title: "Spring market", content: "<p>My words.</p>", isPublished: false, slug: "spring-market" } }]);
  expect(state.push).toHaveBeenCalledWith("/dashboard/blog/new1?made=1");
});

it("a new post's form and words stay while the sign-in is checked again, and go when the person may no longer write", async () => {
  state.role = null;
  const view = await show(<NewPostPage />);
  expect(screen.getByText("Loading…")).toBeTruthy();
  state.role = "admin";
  await act(async () => view.rerender(<NewPostPage />));
  type("Title", "Mine");
  state.role = null;
  await act(async () => view.rerender(<NewPostPage />));
  expect(box("Title").value).toBe("Mine");
  state.role = "agent";
  await act(async () => view.rerender(<NewPostPage />));
  expect(screen.getByText("Only the owner or an admin can write posts.")).toBeTruthy();
  expect(screen.queryByLabelText("Title")).toBeNull();
});

it("while the sign-in is checked again the form and its words stay", async () => {
  state.post = draft;
  const view = await show(edit());
  type("Title", "Mine");
  state.post = undefined;
  state.role = null;
  await act(async () => view.rerender(edit()));
  expect(box("Title").value).toBe("Mine");
});

it("without a title nothing is sent, and a refusal stays on the screen with the words kept", async () => {
  await show(<NewPostPage />);
  await press("Save draft");
  expect(screen.getByRole("alert").textContent).toBe("Give the post a title first.");
  expect(document.activeElement).toBe(box("Title"));
  expect(state.calls).toEqual([]);
  type("Title", "Spring market");
  state.failure = new ConvexError("You can start 20 posts a day. Try again tomorrow.");
  await press("Save draft");
  expect(screen.getByRole("alert").textContent).toBe("You can start 20 posts a day. Try again tomorrow.");
  expect(box("Title").value).toBe("Spring market");
  expect(button("Save draft").disabled).toBe(false);
  expect(state.push).not.toHaveBeenCalled();
});

it.each(["agent", "assistant"])("someone who is %s cannot open a post, and its text is never asked for", async (role) => {
  state.role = role;
  state.post = draft;
  await show(edit());
  expect(screen.getByText("Only the owner or an admin can write posts.")).toBeTruthy();
  expect(state.asked).not.toContain("blog:get");
  cleanup();
  await show(<NewPostPage />);
  expect(screen.queryByLabelText("Title")).toBeNull();
});

it("a post that is gone says so; while loading, no form shows", async () => {
  state.post = null;
  await show(edit());
  expect(screen.getByText("This post is not here. It may have been deleted.")).toBeTruthy();
  cleanup();
  state.role = null;
  await show(edit());
  expect(screen.getByText("Loading the post…")).toBeTruthy();
});

it("saving a draft sends the version it is based on and shows the address it got", async () => {
  state.post = draft;
  const view = await show(edit("1"));
  expect(screen.getByText("Saved as a draft. Only you and your team can see it.")).toBeTruthy();
  type("Address on your website", "spring-2027");
  expect(screen.getByText("Not saved yet.")).toBeTruthy();
  await press("Save draft");
  expect(state.calls).toEqual([{ name: "blog:update", args: { id: "p1", title: "Spring market", content: "<p>Prices rose.</p>", slug: "spring-2027", savedAt: 100 } }]);
  // The saved post comes back from the server: this form's own save, so no notice.
  state.post = { ...draft, slug: "spring-2027", savedAt: 200 };
  await act(async () => view.rerender(edit("1")));
  expect(screen.queryByText(/saved somewhere else/)).toBeNull();
  expect(screen.getByText(/It is saved as \/blog\/spring-2027\./)).toBeTruthy();
});

it("what is typed while a save is on its way is kept, as not saved yet", async () => {
  state.post = draft;
  const view = await show(edit());
  type("Title", "Spring prices");
  let finish!: () => void;
  state.wait = new Promise<void>((resolve) => (finish = resolve));
  await press("Save draft");
  type("Title", "Spring prices, again");
  state.post = { ...draft, title: "Spring prices", savedAt: 200 };
  await act(async () => view.rerender(edit()));
  await act(async () => finish());
  expect(box("Title").value).toBe("Spring prices, again");
  expect(screen.getByText("Not saved yet.")).toBeTruthy();
  expect(screen.queryByText(/saved somewhere else/)).toBeNull();
});

// Saved somewhere else

it("saved elsewhere with nothing typed here: the saved words are shown, in the editor too", async () => {
  state.post = draft;
  const view = await show(edit());
  state.post = { ...draft, title: "New title", content: "<p>New words.</p>", savedAt: 150 };
  await act(async () => view.rerender(edit()));
  expect(box("Title").value).toBe("New title");
  expect(box("Post").value).toBe("<p>New words.</p>");
  expect(screen.queryByText(/saved somewhere else/)).toBeNull();
});

it("saved elsewhere with words typed here: it is said, and either version can be kept", async () => {
  state.post = draft;
  const view = await show(edit());
  type("Title", "Mine");
  state.post = { ...draft, title: "Theirs", savedAt: 150 };
  await act(async () => view.rerender(edit()));
  expect(screen.getByText(/saved somewhere else since you opened it/)).toBeTruthy();
  expect(box("Title").value).toBe("Mine");
  await press("Save mine over it");
  expect(state.calls[0].args).toMatchObject({ title: "Mine", savedAt: 150 });
  cleanup();
  state.post = draft;
  const again = await show(edit());
  type("Title", "Mine");
  state.post = { ...draft, title: "Theirs", savedAt: 150 };
  await act(async () => again.rerender(edit()));
  // It asks first, as what was typed goes.
  await press("Show the saved version instead");
  expect(box("Title").value).toBe("Mine");
  await press("Keep mine");
  expect(box("Title").value).toBe("Mine");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await press("Show the saved version instead");
  await press("Show the saved version");
  expect(box("Title").value).toBe("Theirs");
  expect(screen.queryByText(/saved somewhere else/)).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(box("Title")));
});

it("a post changed elsewhere as it is marked ready: the words are about that, not about a save", async () => {
  state.post = draft;
  await show(edit());
  state.failure = new ConvexError(POST_CHANGED);
  await press("Mark as ready");
  expect(screen.getByRole("alert").textContent).toBe("This post was changed somewhere else just now. Look at it, then press the button again.");
});

it("links that will not work and fair housing words are said as they are written, and nothing is stopped", async () => {
  state.post = draft;
  await show(edit());
  type("Post", '<p>A safe neighborhood. <a href="/contact">Our office</a></p>');
  expect(await screen.findByText("This link will not work, so only its words are kept: “Our office”.")).toBeTruthy();
  expect(await screen.findByText(/Look at “safe neighborhood”/)).toBeTruthy();
  expect(button("Save draft").disabled).toBe(false);
});

it("taking a post back to a draft does not put away the notice about a save from elsewhere", async () => {
  state.post = up;
  const view = await show(edit());
  type("Title", "Mine");
  state.post = { ...up, title: "Theirs", savedAt: 150 };
  await act(async () => view.rerender(edit()));
  await press("Back to draft");
  state.post = { ...up, title: "Theirs", isPublished: false, savedAt: 300 };
  await act(async () => view.rerender(edit()));
  expect(screen.getByText(/saved somewhere else since you opened it/)).toBeTruthy();
  expect(button("Save mine over it")).toBeTruthy();
});

// Ready, or on the website

it("while the website is not open a post is marked ready, and the screen never says it is on the website", async () => {
  state.post = draft;
  const view = await show(edit());
  expect(screen.getByText(NOT_OPEN)).toBeTruthy();
  // Kept only while it is ready, until websites open (blog-address-words.test.tsx).
  expect(screen.getByText("While this post is marked ready, its address, /blog/spring-market, cannot be changed.")).toBeTruthy();
  await press("Mark as ready");
  expect(state.calls).toEqual([{ name: "blog:publish", args: { id: "p1", savedAt: 100 } }]);
  state.post = { ...up, savedAt: 300 };
  await act(async () => view.rerender(edit()));
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(screen.queryByText(/right away|Anyone can read/)).toBeNull();
  expect(screen.getByText("/blog/spring-market")).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "Address on your website" })).toBeNull();
  await press("Back to draft");
  expect(state.calls.at(-1)).toEqual({ name: "blog:unpublish", args: { id: "p1" } });
});

it("with the website open the buttons and words are about the website", async () => {
  state.websiteOn = true;
  state.post = draft;
  const view = await show(edit());
  expect(button("Put on my website").disabled).toBe(false);
  expect(screen.queryByText(NOT_OPEN)).toBeNull();
  state.post = { ...up, savedAt: 101 };
  await act(async () => view.rerender(edit()));
  expect(button("Take off my website")).toBeTruthy();
  expect(button("Save changes")).toBeTruthy();
  expect(screen.getByText("Saving changes what is on your website right away.")).toBeTruthy();
});

it("a post with changes not saved, or with no words, cannot be marked ready, and the button says why", async () => {
  state.post = draft;
  await show(edit());
  type("Title", "Changed");
  expect(button("Mark as ready").disabled).toBe(true);
  expect(screen.getByText("Save your changes first.").id).toBe(button("Mark as ready").getAttribute("aria-describedby"));
  cleanup();
  state.post = { ...draft, content: "<p>&nbsp;</p>" };
  await show(edit());
  expect(button("Mark as ready").disabled).toBe(true);
  expect(screen.getByText("Write something in the post first.")).toBeTruthy();
});

it("a ready post cannot be saved empty, and its fixed address is not sent", async () => {
  state.post = up;
  await show(edit());
  type("Post", "<p></p>");
  await press("Save changes");
  expect(screen.getByRole("alert").textContent).toBe("A post marked ready needs some words. Write something, or take it back to a draft first.");
  expect(state.calls).toEqual([]);
  type("Post", "<p>Prices fell.</p>");
  await press("Save changes");
  expect(state.calls).toEqual([{ name: "blog:update", args: { id: "p1", title: "Spring market", content: "<p>Prices fell.</p>", savedAt: 100 } }]);
});
