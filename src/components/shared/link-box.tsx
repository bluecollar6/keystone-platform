"use client";

import { useId, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { linkAddress } from "@/lib/link-address";

/**
 * The box under the editor's buttons where a link's address is typed. It links the words that are selected, changes the
 * link the caret is in, or, with neither, puts the address itself in the text. Not a form of its own: it sits inside one.
 */
export function LinkBox({
  editor,
  onClose,
  sayChosen = false,
  chosen = "",
}: {
  editor: Editor;
  onClose: () => void;
  /** Say what Add will link: the words chosen in the post now (`chosen`, kept up to date by the editor), or the address. */
  sayChosen?: boolean;
  chosen?: string;
}) {
  const id = useId();
  const inLink = editor.isActive("link");
  const [typed, setTyped] = useState(() => (inLink ? String(editor.getAttributes("link").href ?? "").replace(/^mailto:/i, "") : ""));
  const [problem, setProblem] = useState("");

  function apply() {
    const href = linkAddress(typed);
    if (!href) {
      setProblem(typed.trim() ? "Use a web address or an email address." : "Type the address first.");
      return;
    }
    const chain = editor.chain().focus();
    if (inLink) chain.extendMarkRange("link").setLink({ href }).run();
    else if (!editor.state.selection.empty) chain.setLink({ href }).run();
    // The space after it is plain, so what is typed next is not part of the link.
    else chain.insertContent([{ type: "text", text: typed.trim(), marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
    onClose();
  }

  return (
    <div role="group" aria-label="Link" className="space-y-3 rounded-md border border-border bg-paper p-3">
      {sayChosen && !inLink ? (
        <p className="break-words text-sm">
          {chosen ? `The words to link: “${chosen}”` : "No words are chosen, so the address itself goes in as the link."}
        </p>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor={id}>Where the link goes</Label>
        <Input
          id={id}
          autoFocus
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setProblem("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // It adds the link, and does not send the form around it.
              event.preventDefault();
              apply();
            } else if (event.key === "Escape") {
              event.stopPropagation();
              editor.commands.focus();
              onClose();
            }
          }}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-help ${id}-problem` : `${id}-help`}
        />
        <p id={`${id}-help`} className="text-xs leading-5 text-muted-foreground">
          For example: www.yourname.com or pat@example.com.
        </p>
        {problem ? (
          <p id={`${id}-problem`} role="alert" className="text-xs font-medium text-error">
            {problem}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={apply}>
          {inLink ? "Change the link" : "Add the link"}
        </Button>
        {inLink ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              onClose();
            }}
          >
            Take the link off
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            editor.commands.focus();
            onClose();
          }}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
