import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import { RichTextEditor } from "@/components/shared/rich-text-editor-content";

/**
 * Set B review, must-fix: the link box says what Add will do with the words chosen NOW, and the mark in the post follows
 * them, so a newcomer may open the box first and then choose, or change their mind, and is never told the wrong thing.
 */

afterEach(cleanup);

// jsdom does not lay text out, so a Range has no boxes; ProseMirror asks for them to scroll to the caret on focus.
if (!("getClientRects" in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => Object.assign([], { item: () => null }) as unknown as DOMRectList,
    getBoundingClientRect: () => new DOMRect(),
  });
}

const box = () => document.querySelector(".ProseMirror") as HTMLElement & { editor: Editor };
const select = (from: number, to: number) => act(async () => void box().editor.commands.setTextSelection({ from, to }));
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const marked = () => [...box().querySelectorAll("[data-chosen]")].map((mark) => mark.textContent).join("");
const NONE = "No words are chosen, so the address itself goes in as the link.";

async function open(content: string) {
  render(
    <form onSubmit={(event) => event.preventDefault()}>
      <RichTextEditor content={content} onChange={vi.fn()} headings links formattingShown />
    </form>,
  );
  await waitFor(() => expect(box()).not.toBeNull());
  return { html: () => box().editor.getHTML() };
}
const type = (address: string) => fireEvent.change(screen.getByLabelText("Where the link goes"), { target: { value: address } });

it("box opened with nothing chosen, then words chosen: it quotes them and marks them, and Add links them", async () => {
  const { html } = await open("<p>Visit our office</p>");
  await press("Link");
  expect(screen.getByText(NONE)).toBeInTheDocument();
  await select(7, 17);
  expect(screen.getByText("The words to link: “our office”")).toBeInTheDocument();
  expect(screen.queryByText(NONE)).not.toBeInTheDocument();
  expect(marked()).toBe("our office");
  type("example.com");
  await press("Add the link");
  expect(html()).toMatch(/^<p>Visit <a href="https:\/\/example\.com\/">our office<\/a><\/p>$/);
});

it("words chosen, box opened, then the caret put elsewhere: it says no words are chosen, the mark goes, and Add puts the address in", async () => {
  const { html } = await open("<p>Visit our office</p>");
  await select(7, 17);
  await press("Link");
  expect(marked()).toBe("our office");
  await select(17, 17);
  expect(screen.getByText(NONE)).toBeInTheDocument();
  expect(screen.queryByText(/The words to link/)).not.toBeInTheDocument();
  expect(marked()).toBe("");
  type("example.com");
  await press("Add the link");
  expect(html()).toBe('<p>Visit our office<a href="https://example.com/">example.com</a> </p>');
});

it("other words chosen while it is open: it quotes and marks the new ones", async () => {
  await open("<p>Visit our office today</p>");
  await select(7, 10);
  await press("Link");
  expect(screen.getByText("The words to link: “our”")).toBeInTheDocument();
  await select(18, 23);
  expect(screen.getByText("The words to link: “today”")).toBeInTheDocument();
  expect(marked()).toBe("today");
});
