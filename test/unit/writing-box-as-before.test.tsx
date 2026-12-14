import { createHash } from "node:crypto";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { Editor } from "@tiptap/react";
import { RichTextEditor } from "@/components/shared/rich-text-editor-content";

/**
 * Set B review: without `formattingShown` (Email templates, a contact's email, Newsletters) the writing box is the one
 * saved before Set B, to the letter. Each fingerprint below is the SHA-256 of the HTML the editor as saved before Set B
 * drew for the same props and text (the reviewer's copy of it, 2026-12-14), with its extensions and plugin count.
 * Should a change to a shared part (the Button, an icon) move them on purpose, draw them again from that old copy.
 */

afterEach(cleanup);

// jsdom does not lay text out, so a Range has no boxes; ProseMirror asks for them to scroll to the caret on focus.
if (!("getClientRects" in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => Object.assign([], { item: () => null }) as unknown as DOMRectList,
    getBoundingClientRect: () => new DOMRect(),
  });
}

const box = () => document.querySelector(".ProseMirror") as (HTMLElement & { editor: Editor }) | null;
const TEXT = "<p>Hello <strong>there</strong></p><ul><li><p>A</p></li></ul>";
const EXTENSIONS = [
  "paragraph", "link", "listItemBranchingDeleteKeymap", "editable", "clipboardTextSerializer", "commands", "focusEvents",
  "keymap", "tabindex", "drop", "paste", "delete", "textDirection", "starterKit", "bold", "blockquote", "bulletList", "code",
  "codeBlock", "doc", "dropCursor", "gapCursor", "hardBreak", "heading", "undoRedo", "horizontalRule", "italic", "listItem",
  "listKeymap", "orderedList", "strike", "text", "underline", "trailingNode",
];

it.each([
  ["no options (Email templates, Newsletters)", {}, "1d1a4391b3be5be6003678917f66a70aa59a3c1b371d0806d9ae0586c003fe69"],
  [
    "labels, autofocus and the insert hook (a contact's email, templates)",
    { ariaLabelledBy: "x", ariaDescribedBy: "y", autoFocus: true, onInsertReady: () => {} },
    // Drawn once the box has taken the focus (it does a moment after it appears), as it then stays.
    "13b0ea4ec537367919a9c83416b7851d63c438aa04088af2bdebcf974b1f7cb1",
  ],
  ["headings and links, with formattingShown off", { headings: true, links: true }, "50d31541802f86f67fcccb1eb8a83a169a31bee5d1964f04e8e85afd658e73c3"],
])("%s: drawn exactly as before Set B", async (_name, props, fingerprint) => {
  const view = render(<RichTextEditor content={TEXT} onChange={() => {}} {...props} />);
  await waitFor(() => expect(box()).not.toBeNull());
  const editor = box()!.editor;
  // Settled first: a box asked to take the focus is drawn again once it has, so wait for that, then let React finish.
  if ("autoFocus" in props) await waitFor(() => expect(editor.isFocused).toBe(true));
  await act(async () => undefined);
  expect(createHash("sha256").update(view.container.innerHTML).digest("hex")).toBe(fingerprint);
  expect(editor.extensionManager.extensions.map((extension) => extension.name)).toEqual(EXTENSIONS);
  expect(editor.state.plugins).toHaveLength(69);
});
