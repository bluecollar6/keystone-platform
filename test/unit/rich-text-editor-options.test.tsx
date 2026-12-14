import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import { RichTextEditor } from "@/components/shared/rich-text-editor-content";

afterEach(cleanup);

// jsdom does not lay text out, so a Range has no boxes; ProseMirror asks for them to scroll to the caret on focus.
if (!("getClientRects" in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => Object.assign([], { item: () => null }) as unknown as DOMRectList,
    getBoundingClientRect: () => new DOMRect(),
  });
}

const editor = () => (document.querySelector(".ProseMirror") as HTMLElement & { editor: Editor }).editor;
const toolbar = () => screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
const select = (from: number, to: number) => act(async () => void editor().commands.setTextSelection({ from, to }));
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

async function open(content: string, props: { headings?: boolean; links?: boolean } = { headings: true, links: true }) {
  const onChange = vi.fn();
  const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <form onSubmit={onSubmit}>
      <RichTextEditor content={content} onChange={onChange} {...props} />
    </form>,
  );
  await waitFor(() => expect(document.querySelector(".ProseMirror")).not.toBeNull());
  return { onChange, onSubmit, html: () => editor().getHTML() };
}
const type = (address: string) => fireEvent.change(screen.getByLabelText("Where the link goes"), { target: { value: address } });

it("without the options the toolbar is the one emails have: no heading and no link button", async () => {
  await open("<p>Hello</p>", {});
  expect(toolbar()).toEqual(["Bold", "Italic", "Bullet list", "Numbered list"]);
  // In a link too, which a pasted email can have.
  cleanup();
  await open('<p><a href="https://example.com">Hello</a></p>', {});
  await select(2, 2);
  expect(toolbar()).toEqual(["Bold", "Italic", "Bullet list", "Numbered list"]);
  expect(screen.queryByLabelText("Where the link goes")).toBeNull();
});

it("each option adds its own button", async () => {
  await open("<p>Hello</p>", { headings: true });
  expect(toolbar()).toEqual(["Bold", "Italic", "Bullet list", "Numbered list", "Heading"]);
  cleanup();
  await open("<p>Hello</p>", { links: true });
  expect(toolbar()).toEqual(["Bold", "Italic", "Bullet list", "Numbered list", "Link"]);
});

it("Heading makes the line a heading and, pressed again, plain text; a smaller pasted heading goes back too", async () => {
  const { html } = await open("<p>Prices</p>");
  await press("Heading");
  // The editor keeps an empty line under a heading, to go on typing in.
  expect(html()).toBe("<h2>Prices</h2><p></p>");
  expect(screen.getByRole("button", { name: "Heading" }).getAttribute("aria-pressed")).toBe("true");
  await press("Heading");
  expect(html()).toBe("<p>Prices</p><p></p>");
  cleanup();
  const pasted = await open("<h3>Prices</h3>");
  await press("Heading");
  expect(pasted.html()).toMatch(/^<p>Prices<\/p>/);
});

it("links the selected words, with the address written out in full", async () => {
  const { html } = await open("<p>Visit our office</p>");
  await select(7, 17);
  await press("Link");
  type("example.com");
  await press("Add the link");
  expect(html()).toContain('href="https://example.com/"');
  expect(html()).toMatch(/^<p>Visit <a [^>]*>our office<\/a><\/p>$/);
  expect(screen.queryByLabelText("Where the link goes")).toBeNull();
});

it("with nothing selected the address itself goes in, and the next words are not part of the link", async () => {
  const { html } = await open("<p></p>");
  await press("Link");
  type("pat@example.com");
  await press("Add the link");
  await act(async () => void editor().commands.insertContent("for details"));
  expect(html()).toMatch(/^<p><a [^>]*href="mailto:pat@example\.com"[^>]*>pat@example\.com<\/a> for details<\/p>$/);
});

it("changes a link or takes it off when the caret is in it", async () => {
  const { html } = await open('<p>Visit <a href="https://old.example">our office</a></p>');
  await select(10, 10);
  await press("Link");
  expect((screen.getByLabelText("Where the link goes") as HTMLInputElement).value).toBe("https://old.example");
  type("new.example");
  await press("Change the link");
  expect(html()).toMatch(/<a [^>]*href="https:\/\/new\.example\/"[^>]*>our office<\/a>/);
  await select(10, 10);
  await press("Link");
  await press("Take the link off");
  expect(html()).toBe("<p>Visit our office</p>");
});

it("says what is wrong with an address, links nothing, and Enter never sends the form around it", async () => {
  const { html, onSubmit } = await open("<p>Visit our office</p>");
  await select(7, 17);
  await press("Link");
  const box = screen.getByLabelText("Where the link goes");
  await act(async () => void fireEvent.keyDown(box, { key: "Enter" }));
  expect(screen.getByRole("alert").textContent).toBe("Type the address first.");
  type("javascript:alert(1)");
  expect(screen.queryByRole("alert")).toBeNull();
  await act(async () => void fireEvent.keyDown(box, { key: "Enter" }));
  expect(screen.getByRole("alert").textContent).toBe("Use a web address or an email address.");
  expect(html()).toBe("<p>Visit our office</p>");
  type("example.com");
  await act(async () => void fireEvent.keyDown(box, { key: "Enter" }));
  expect(html()).toContain("<a ");
  expect(onSubmit).not.toHaveBeenCalled();
});

it("the box goes away when the caret moves out of the link it is about", async () => {
  await open('<p>Visit <a href="https://old.example">our office</a></p>');
  await select(10, 10);
  await press("Link");
  expect(screen.getByLabelText("Where the link goes")).toBeTruthy();
  await select(2, 2);
  await waitFor(() => expect(screen.queryByLabelText("Where the link goes")).toBeNull());
});

it("every toolbar button is 40 px on a phone, and as small as before from a wider screen up", async () => {
  await open("<p>Hello</p>");
  for (const button of screen.getAllByRole("button")) {
    expect(button.className.split(/\s+/)).toEqual(expect.arrayContaining(["size-10", "sm:size-7"]));
  }
});
