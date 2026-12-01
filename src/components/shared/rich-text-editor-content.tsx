"use client";

import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Button } from "@/components/ui/button";
import { Bold, Italic, List, ListOrdered } from "lucide-react";

export interface RichTextEditorProps {
  content: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export function RichTextEditor({
  content,
  onChange,
  placeholder: _placeholder,
}: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({ openOnClick: false }),
    ],
    content,
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        class:
          "prose prose-sm max-w-none min-h-[200px] rounded-xl border border-outline-variant/30 bg-surface-container-lowest px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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

  if (!editor) return null;

  return (
    <div className="space-y-2">
      <div className="flex gap-1 rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-1">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold"
          aria-pressed={formatting?.bold ?? false}
          className={
            formatting?.bold ? "bg-surface-container-high text-primary" : ""
          }
        >
          <Bold className="h-4 w-4" strokeWidth={2} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Italic"
          aria-pressed={formatting?.italic ?? false}
          className={
            formatting?.italic ? "bg-surface-container-high text-primary" : ""
          }
        >
          <Italic className="h-4 w-4" strokeWidth={2} />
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
              ? "bg-surface-container-high text-primary"
              : ""
          }
        >
          <List className="h-4 w-4" strokeWidth={2} />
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
              ? "bg-surface-container-high text-primary"
              : ""
          }
        >
          <ListOrdered className="h-4 w-4" strokeWidth={2} />
        </Button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
