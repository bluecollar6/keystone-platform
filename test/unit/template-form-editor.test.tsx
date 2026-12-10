import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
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
vi.mock("@/components/shared/rich-text-editor", async () => {
  const real = await import("@/components/shared/rich-text-editor-content");
  return { RichTextEditor: real.RichTextEditor };
});
import { TemplateForm } from "@/components/dashboard/template-form";

afterEach(() => {
  cleanup();
  calls.length = 0;
});

const v1 = { _id: "t1" as Id<"emailTemplates">, name: "Follow-up", subject: "Hi {{firstName}}", body: "<p>Old body</p>" };
const v2 = { ...v1, body: "<p>New body from the other tab</p>" };
type WithEditor = HTMLElement & { editor: { commands: { insertContent: (text: string) => void } } };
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
