import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import { RichTextEditor } from "@/components/shared/rich-text-editor-content";
import { linkAddress } from "@/lib/link-address";

/**
 * Walk 21, Set B. In the blog's writing box a heading, a list and a link look like what they are, the toolbar's
 * buttons say their words, and the link box says what it will link. The blog and Newsletters ask for this
 * (formattingShown): Email templates and a contact's email are live, and keep the box exactly as it was.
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

async function open(content: string, props: { headings?: boolean; links?: boolean; formattingShown?: boolean }) {
  render(
    <form onSubmit={(event) => event.preventDefault()}>
      <RichTextEditor content={content} onChange={vi.fn()} {...props} />
    </form>,
  );
  await waitFor(() => expect(box()).not.toBeNull());
  return { html: () => box().editor.getHTML() };
}
const BLOG = { headings: true, links: true, formattingShown: true };
const toolbar = () => screen.getByRole("button", { name: "Bold" }).parentElement!;

it("in the blog a list has its bullets or numbers and indent, a heading its size, a link its colour and underline, paragraphs a gap", async () => {
  await open("<h2>Prices</h2><p>One</p><p>Two</p><ul><li><p>A</p></li></ul><ol><li><p>B</p></li></ol>", BLOG);
  const look = box().className;
  for (const rule of ["[&_ul]:list-disc", "[&_ol]:list-decimal", "[&_ul]:pl-5", "[&_ol]:pl-5", "[&_p+p]:mt-3", "[&_h2]:font-display", "[&_h2]:text-lg", "[&_a]:text-primary", "[&_a]:underline"]) {
    expect(look).toContain(rule);
  }
  // The do-nothing class is gone (no typography plugin is installed, so it never styled anything).
  expect(look).not.toMatch(/\bprose\b/);
});

it("in the blog each toolbar button says its word, and the bar wraps on a phone", async () => {
  await open("<p>Hello</p>", BLOG);
  const words = within(toolbar()).getAllByRole("button").map((button) => button.textContent?.trim());
  expect(words).toEqual(["Bold", "Italic", "Bullet list", "Numbered list", "Heading", "Link"]);
  expect(toolbar().className).toContain("flex-wrap");
});

it("without it (Email templates, a contact's email) the box and its toolbar are exactly as before", async () => {
  await open("<p>Hello</p>", {});
  expect(box().className).toContain("prose prose-sm max-w-none min-h-[200px]");
  expect(box().className).not.toContain("list-disc");
  const buttons = within(toolbar()).getAllByRole("button");
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["Bold", "Italic", "Bullet list", "Numbered list"]);
  expect(buttons.map((button) => button.textContent)).toEqual(["", "", "", ""]);
  expect(toolbar().className).not.toContain("flex-wrap");
});

it("only the blog's and the newsletter's forms ask for it; the live screens' forms do not", () => {
  const source = (file: string) => readFileSync(join(process.cwd(), "src/components/dashboard", file), "utf8");
  // The newsletter asks for it since its walk of 2026-12-15 (paragraphs had no gap); it is not live yet.
  for (const file of ["blog-form.tsx", "newsletter-form.tsx"]) expect(source(file)).toMatch(/<RichTextEditor[\s\S]*?formattingShown[\s\S]*?\/>/);
  for (const file of ["template-form.tsx", "email-compose-modal.tsx"]) {
    expect(source(file)).not.toContain("formattingShown");
  }
});

it("with words chosen, the link box quotes them and they stay marked in the post until the box goes", async () => {
  const { html } = await open("<p>Visit our office</p>", BLOG);
  await select(7, 17);
  await press("Link");
  expect(screen.getByText("The words to link: “our office”")).toBeInTheDocument();
  expect([...box().querySelectorAll("[data-chosen]")].map((mark) => mark.textContent).join("")).toBe("our office");
  fireEvent.change(screen.getByLabelText("Where the link goes"), { target: { value: "www.example.com" } });
  await press("Add the link");
  expect(html()).toMatch(/^<p>Visit <a href="https:\/\/www\.example\.com\/">our office<\/a><\/p>$/);
  expect(box().querySelector("[data-chosen]")).toBeNull();
});

it("Cancel takes the mark away too", async () => {
  await open("<p>Visit our office</p>", BLOG);
  await select(7, 17);
  await press("Link");
  await press("Cancel");
  expect(box().querySelector("[data-chosen]")).toBeNull();
});

it("with nothing chosen it says what will happen, and still puts the address in as the link", async () => {
  const { html } = await open("<p></p>", BLOG);
  await press("Link");
  expect(screen.getByText("No words are chosen, so the address itself goes in as the link.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Where the link goes"), { target: { value: "www.example.com" } });
  await press("Add the link");
  expect(html()).toContain('<a href="https://www.example.com/">www.example.com</a>');
});

it("a bare www address gets https:// in front of it", () => {
  expect(linkAddress("www.yourname.com")).toBe("https://www.yourname.com/");
});
