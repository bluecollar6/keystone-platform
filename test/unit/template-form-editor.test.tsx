import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";

// The real TipTap editor, not a stand-in: it reads its text only when it is made.
const calls = vi.hoisted(() => [] as unknown[]);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => async (args: unknown) => {
    calls.push(args);
    return null;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => undefined }));
vi.mock("@/components/shared/rich-text-editor", async () => {
  const real = await import("@/components/shared/rich-text-editor-content");
  return { RichTextEditor: real.RichTextEditor };
});
import { TemplateForm } from "@/components/dashboard/template-form";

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

const v1 = { _id: "t1" as Id<"emailTemplates">, name: "Follow-up", subject: "Hi {{firstName}}", body: "<p>Old body</p>" };
const v2 = { ...v1, body: "<p>New body from the other tab</p>" };
type WithEditor = HTMLElement & {
  editor: {
    commands: { insertContent: (text: string) => void; setTextSelection: (at: number) => void };
    state: { selection: { from: number } };
    view: { posAtDOM: (node: Node, offset: number) => number };
  };
};
const editorBox = () => document.querySelector(".ProseMirror") as WithEditor | null;
const shown = async (text: string) => waitFor(() => expect(editorBox()?.textContent).toBe(text));

it("saved elsewhere with nothing typed: the editor shows the new email, and a keystroke then saves on top of it", async () => {
  const view = render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  view.rerender(<TemplateForm template={v2} canEdit />);
  await shown("New body from the other tab");
  await act(async () => editorBox()!.editor.commands.insertContent(" more"));
  fireEvent.click(screen.getByRole("button", { name: "Save template" }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect((calls[0] as { body: string }).body).toContain("New body from the other tab");
  expect((calls[0] as { body: string }).body).not.toContain("Old body");
});

it("when the caret was in the email, the new editor takes it; when it was elsewhere, it stays there", async () => {
  const view = render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  await act(async () => editorBox()!.focus());
  expect(editorBox()!.contains(document.activeElement) || editorBox() === document.activeElement).toBe(true);
  view.rerender(<TemplateForm template={v2} canEdit />);
  await shown("New body from the other tab");
  await waitFor(() => expect(editorBox()!.contains(document.activeElement) || editorBox() === document.activeElement).toBe(true));

  const name = screen.getByLabelText("Template name");
  act(() => name.focus());
  view.rerender(<TemplateForm template={{ ...v2, body: "<p>Third</p>" }} canEdit />);
  await shown("Third");
  expect(document.activeElement).toBe(name);
});

it("Insert first name goes into the email: at the end before they have been in it, then where the caret is", async () => {
  render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  const insert = within(screen.getByRole("group", { name: "Insert into the email" })).getByRole("button", { name: "Insert first name" });
  await act(async () => fireEvent.click(insert));
  await shown("Old body{{firstName}}");
  await act(async () => editorBox()!.editor.commands.insertContent(", hello"));
  await act(async () => fireEvent.click(insert));
  await shown("Old body{{firstName}}, hello{{firstName}}");
  fireEvent.click(screen.getByRole("button", { name: "Save template" }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0]).toMatchObject({ body: "<p>Old body{{firstName}}, hello{{firstName}}</p>" });
});

it("after an insert the caret is in the email at once, so a key typed straight after lands there, never on the button", async () => {
  render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  const insert = within(screen.getByRole("group", { name: "Insert into the email" })).getByRole("button", { name: "Insert first name" });
  act(() => insert.focus());
  act(() => void fireEvent.click(insert));
  // Not a frame later: a comma there would be lost, and a space would press the button a second time.
  expect(editorBox()!.contains(document.activeElement)).toBe(true);
  await shown("Old body{{firstName}}");
  // Pressed again from the button: one more, and the caret back in the email at once.
  act(() => insert.focus());
  act(() => void fireEvent.click(insert));
  expect(editorBox()!.contains(document.activeElement)).toBe(true);
  await shown("Old body{{firstName}}{{firstName}}");
});

it("what is typed a moment after an insert lands right after the field: in an email not clicked into, and with the caret mid-text", async () => {
  const later = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));
  const insertButton = () => within(screen.getByRole("group", { name: "Insert into the email" })).getByRole("button", { name: "Insert first name" });
  // The browser's own caret, as the editor will read it back: focusing a box puts it at the start (jsdom does as
  // browsers do), so at once after the press it must already be where the editor's caret is.
  const browserCaretIsTheEditors = () => {
    const selection = window.getSelection()!;
    const { editor } = editorBox()!;
    expect(editorBox()!.contains(selection.anchorNode)).toBe(true);
    expect(editor.view.posAtDOM(selection.anchorNode!, selection.anchorOffset)).toBe(editor.state.selection.from);
  };
  // Not clicked into yet: the field goes at the end, and the caret stays after it, not at the start of the email.
  render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  act(() => insertButton().focus());
  act(() => void fireEvent.click(insertButton()));
  browserCaretIsTheEditors();
  // Past the moment the editor would read a caret the browser left at the start.
  await later(300);
  await act(async () => editorBox()!.editor.commands.insertContent(", thank you"));
  expect(editorBox()!.textContent).toBe("Old body{{firstName}}, thank you");
  cleanup();

  // Left mid-text: the field goes there, and typing goes on after it.
  render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  await act(async () => editorBox()!.focus());
  act(() => editorBox()!.editor.commands.setTextSelection(4));
  await later(30);
  act(() => insertButton().focus());
  act(() => void fireEvent.click(insertButton()));
  browserCaretIsTheEditors();
  await later(300);
  await act(async () => editorBox()!.editor.commands.insertContent("!"));
  expect(editorBox()!.textContent).toBe("Old{{firstName}}! body");
});

describe("an insert pressed the moment after a click or arrow keys mid-text, before the editor has read where the caret went", () => {
  // The browser has the caret where the click put it; the editor reads a moved caret only while it has focus, so with
  // the button pressed at once it still has the old one (here the end, as after an earlier insert).
  const insertButton = () => within(screen.getByRole("group", { name: "Insert into the email" })).getByRole("button", { name: "Insert first name" });
  const text = () => editorBox()!.querySelector("p")!.firstChild!;
  const outAtTheEnd = async () => {
    render(<TemplateForm template={v1} canEdit />);
    await shown("Old body");
    await act(async () => editorBox()!.focus());
    act(() => editorBox()!.editor.commands.setTextSelection(9));
    act(() => insertButton().focus());
  };
  const caretIsAfter = (at: number) => {
    const selection = window.getSelection()!;
    expect(editorBox()!.contains(selection.anchorNode)).toBe(true);
    expect(editorBox()!.editor.view.posAtDOM(selection.anchorNode!, selection.anchorOffset)).toBe(at);
    expect(editorBox()!.editor.state.selection.from).toBe(at);
  };

  it("goes where the browser's caret is", async () => {
    await outAtTheEnd();
    act(() => void window.getSelection()!.collapse(text(), 3));
    act(() => void fireEvent.click(insertButton()));
    await shown("Old{{firstName}} body");
    caretIsAfter(4 + "{{firstName}}".length);
  });

  it("a range chosen there is replaced by the field, as typing would", async () => {
    await outAtTheEnd();
    act(() => void window.getSelection()!.setBaseAndExtent(text(), 0, text(), 3));
    act(() => void fireEvent.click(insertButton()));
    await shown("{{firstName}} body");
  });

  it("a caret the editor cannot place is left alone: the field goes where the editor's own caret is", async () => {
    await outAtTheEnd();
    act(() => void window.getSelection()!.collapse(text(), 3));
    const { view } = editorBox()!.editor;
    const place = vi.spyOn(view, "posAtDOM").mockImplementation(() => {
      throw new Error("not in the document");
    });
    act(() => void fireEvent.click(insertButton()));
    place.mockRestore();
    await shown("Old body{{firstName}}");
  });

  it("with the caret in the subject, the subject's own buttons fill the subject; the email's then go where its caret was left", async () => {
    render(<TemplateForm template={v1} canEdit />);
    await shown("Old body");
    await act(async () => editorBox()!.focus());
    act(() => editorBox()!.editor.commands.setTextSelection(4));
    // To the subject: the page's selection may stay in the email (some browsers keep it there).
    const subject = screen.getByLabelText("Subject") as HTMLInputElement;
    act(() => subject.focus());
    act(() => subject.setSelectionRange(2, 2));
    act(() => void window.getSelection()!.collapse(text(), 3));
    act(() => void fireEvent.click(within(screen.getByRole("group", { name: "Insert into the subject" })).getByRole("button", { name: "Insert first name" })));
    expect(subject).toHaveValue("Hi{{firstName}} {{firstName}}");
    expect(editorBox()!.textContent).toBe("Old body");
    act(() => insertButton().focus());
    act(() => void fireEvent.click(insertButton()));
    await shown("Old{{firstName}} body");
  });

  it("with no caret in the email at all, never clicked into: still at the end", async () => {
    render(<TemplateForm template={v1} canEdit />);
    await shown("Old body");
    act(() => void window.getSelection()!.removeAllRanges());
    act(() => insertButton().focus());
    act(() => void fireEvent.click(insertButton()));
    await shown("Old body{{firstName}}");
  });
});

it("Show the saved version instead: the editor shows the saved email", async () => {
  const view = render(<TemplateForm template={v1} canEdit />);
  await shown("Old body");
  await act(async () => editorBox()!.editor.commands.insertContent("Mine "));
  view.rerender(<TemplateForm template={v2} canEdit />);
  expect(screen.getByText(/saved somewhere else since you opened it/)).toBeInTheDocument();
  expect(editorBox()!.textContent).toContain("Mine");
  fireEvent.click(screen.getByRole("button", { name: "Show the saved version instead" }));
  await shown("New body from the other tab");
  expect(screen.queryByText("Not saved yet.")).toBeNull();
});
