import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import { cleanPost } from "../../convex/lib/blogPost";

// The form with the real editor, not a stand-in: what it does to a saved post by only being clicked.
const calls = vi.hoisted(() => [] as Array<{ content?: string }>);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => async (args: { content?: string }) => {
    calls.push(args);
    return { slug: "spring-market", savedAt: 200 };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => undefined }));
vi.mock("@/components/shared/rich-text-editor", async () => {
  const real = await import("@/components/shared/rich-text-editor-content");
  return { RichTextEditor: real.RichTextEditor };
});
import { BlogForm, type SavedPost } from "@/components/dashboard/blog-form";

afterEach(() => {
  cleanup();
  calls.length = 0;
});

// jsdom does not lay text out, so a Range has no boxes; ProseMirror asks for them to scroll to the caret on focus.
if (!("getClientRects" in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => Object.assign([], { item: () => null }) as unknown as DOMRectList,
    getBoundingClientRect: () => new DOMRect(),
  });
}

const CONTENT = '<h2>Prices</h2><p>See <a href="https://example.com/?a=1&amp;b=2">the numbers</a>.</p><ul><li><p>Up</p></li><li><p>Down</p></li></ul>';
const post = { _id: "p1", title: "Spring market", slug: "spring-market", slugFixed: false, content: CONTENT, isPublished: false, savedAt: 100 } as unknown as SavedPost;
const editor = () => (document.querySelector(".ProseMirror") as HTMLElement & { editor: Editor }).editor;

it("clicking in a saved post that ends in a list is not a change", async () => {
  // As the server keeps it, so this is what really comes back.
  expect(cleanPost(CONTENT)).toBe(CONTENT);
  render(<BlogForm post={post} />);
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
  await act(async () => void editor().commands.setTextSelection({ from: 3, to: 3 }));
  expect(screen.getByText("Saved.")).toBeTruthy();
  expect(screen.queryByText("Not saved yet.")).toBeNull();
});

// The server writes "<br />", "<hr />" and a hard space its own way; the editor writes them another.
it.each([
  ["a line break", "<p>One<br>two</p><ul><li><p>Up</p></li></ul>"],
  ["a line at the end", "<p>One</p><hr>"],
  ["a line in the middle", "<p>One</p><hr><p>two</p><h2>End</h2>"],
  ["a hard space", "<p>One&nbsp;two</p><h2>End</h2>"],
  ["signs", '<p>He said "hi" &amp; it\'s &lt;ok&gt;</p><h2>End</h2>'],
  ["code", "<pre><code>x = 1</code></pre>"],
  ["a quote", "<blockquote><p>q</p></blockquote>"],
  ["old tags", "<p><b>a</b> <i>b</i> <s>c</s> <u>d</u></p><ul><li>plain</li></ul>"],
])("opening a saved post with %s, and clicking in it, is not a change", async (_name, written) => {
  render(<BlogForm post={{ ...post, content: cleanPost(written) }} />);
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
  await act(async () => void editor().commands.setTextSelection({ from: 2, to: 2 }));
  await act(async () => void editor().commands.focus());
  expect(screen.getByText("Saved.")).toBeTruthy();
  expect(screen.queryByText("Not saved yet.")).toBeNull();
  // And typing still is one.
  await act(async () => void editor().commands.insertContentAt(1, "x"));
  expect(screen.getByText("Not saved yet.")).toBeTruthy();
});

it("after a save the words just sent are the ones compared with", async () => {
  render(<BlogForm post={{ ...post, content: cleanPost("<p>One<br>two</p><h2>End</h2>") }} />);
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
  await act(async () => void editor().commands.insertContentAt(1, "x"));
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save draft" })));
  await act(async () => void editor().commands.setTextSelection({ from: 2, to: 2 }));
  expect(screen.queryByText("Not saved yet.")).toBeNull();
});

it("a post with no words left says why on the editor box itself", async () => {
  render(<BlogForm post={{ ...post, content: "<p>One</p>", isPublished: true, slugFixed: true }} />);
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
  await act(async () => void editor().commands.clearContent(true));
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
  await waitFor(() => expect(document.querySelector(".ProseMirror")!.getAttribute("aria-describedby")).toBe("post-text-help post-text-problem"));
  expect(calls).toEqual([]);
});

it("what is typed is saved as the server keeps it, with no empty line at the end", async () => {
  render(<BlogForm post={post} />);
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
  await act(async () => void editor().commands.insertContentAt(1, "New "));
  expect(screen.getByText("Not saved yet.")).toBeTruthy();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save draft" })));
  expect(calls[0].content).toBe(CONTENT.replace("Prices", "New Prices"));
  expect(cleanPost(calls[0].content!)).toBe(calls[0].content);
});
