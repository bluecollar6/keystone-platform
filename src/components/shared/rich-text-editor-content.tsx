"use client";

import { useEffect } from "react";
import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Button } from "@/components/ui/button";
import { Bold, Italic, List, ListOrdered } from "lucide-react";

export interface RichTextEditorProps {
  content: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** The id of the label naming this box, and of the lines that describe it. */
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** Put the caret at the end when the editor is made (when it replaces one the person was typing in). */
  autoFocus?: boolean;
  /** Given what puts text in at the caret once the editor is made, and null when it goes (keep this one function stable). */
  onInsertReady?: (insert: ((text: string) => void) | null) => void;
}

export function RichTextEditor({
  content,
  onChange,
  placeholder: _placeholder,
  ariaLabelledBy,
  ariaDescribedBy,
  autoFocus = false,
  onInsertReady,
}: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({ openOnClick: false }),
    ],
    content,
    autofocus: autoFocus ? "end" : false,
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        ...(ariaLabelledBy ? { "aria-labelledby": ariaLabelledBy } : {}),
        ...(ariaDescribedBy ? { "aria-describedby": ariaDescribedBy } : {}),
        class:
          "prose prose-sm max-w-none min-h-[200px] rounded-md border border-input bg-card px-3 py-2.5 text-sm transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20",
      },
    },
  });

  const formatting = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      bulletList: editor?.isActive("bulletList") ?? false,
      orderedList: editor?.isActive("orderedList") ?? false,
    }),
  });

  useEffect(() => {
    if (!editor || !onInsertReady) return;
    // At the caret where they left it; at the end when they have not been in the box yet.
    let touched = editor.isFocused;
    const onFocus = () => {
      touched = true;
    };
    editor.on("focus", onFocus);
    onInsertReady((text) => void editor.chain().focus(touched ? null : "end").insertContent(text).run());
    return () => {
      editor.off("focus", onFocus);
      onInsertReady(null);
    };
  }, [editor, onInsertReady]);

  if (!editor) return null;

  return (
    <div className="space-y-2">
      <div className="flex gap-1 rounded-md border border-border bg-muted/60 p-1">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold"
          aria-pressed={formatting?.bold ?? false}
          className={
            formatting?.bold ? "bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]" : ""
          }
        >
          <Bold className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Italic"
          aria-pressed={formatting?.italic ?? false}
          className={
            formatting?.italic ? "bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]" : ""
          }
        >
          <Italic className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          aria-label="Bullet list"
          aria-pressed={formatting?.bulletList ?? false}
          className={
            formatting?.bulletList
              ? "bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]"
              : ""
          }
        >
          <List className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          aria-label="Numbered list"
          aria-pressed={formatting?.orderedList ?? false}
          className={
            formatting?.orderedList
              ? "bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]"
              : ""
          }
        >
          <ListOrdered className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
