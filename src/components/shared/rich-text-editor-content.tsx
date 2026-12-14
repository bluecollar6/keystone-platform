"use client";

import { useEffect, useState } from "react";
import { useEditor, useEditorState, EditorContent, Extension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { LinkBox } from "@/components/shared/link-box";
import { Button } from "@/components/ui/button";
import { Bold, Heading2, Italic, Link2, List, ListOrdered } from "lucide-react";

/** A toolbar button: 40 px to tap on a phone, as small as before from a wider screen up; marked while it is on. */
const marked = (on: boolean | undefined) => (on ? " bg-card text-primary shadow-sm ring-1 ring-foreground/[0.07]" : "");
const tool = (on: boolean | undefined) => `size-10 sm:size-7${marked(on)}`;
/** The same button with its word beside the icon: as tall, as wide as its word. */
const wordTool = (on: boolean | undefined) => `h-10 gap-1.5 px-2.5 text-xs sm:h-7${marked(on)}`;

/** The box as it always was. `prose` styles nothing (no typography plugin is installed), so lists and links look plain. */
const PLAIN_LOOK = "prose prose-sm max-w-none";
/** Headings, lists, links and paragraph gaps drawn as what they are, with the design's own tokens. */
const SHOWN_LOOK = [
  "max-w-none [&_p+p]:mt-3 [&_p+ul]:mt-3 [&_p+ol]:mt-3 [&_ul+p]:mt-3 [&_ol+p]:mt-3",
  "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5",
  "[&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:font-display [&_h2]:text-lg [&_h2]:text-primary [&_h2:first-child]:mt-0",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold",
].join(" ");

/**
 * The words chosen for a link, kept marked in the post while the link box has the focus (the browser's own selection is
 * not shown then). Set with a transaction's meta: a range to mark, or null to clear.
 */
const chosenKey = new PluginKey<DecorationSet>("chosenWords");
const ChosenWords = Extension.create({
  name: "chosenWords",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: chosenKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const range = tr.getMeta(chosenKey) as { from: number; to: number } | null | undefined;
            if (range === null) return DecorationSet.empty;
            if (range) return DecorationSet.create(tr.doc, [Decoration.inline(range.from, range.to, { class: "rounded-sm bg-gold-wash", "data-chosen": "" })]);
            return set.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => chosenKey.getState(state) },
      }),
    ];
  },
});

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
  /** Given the content once, as the editor itself writes it, before anything is typed: what later changes compare with. */
  onReady?: (html: string) => void;
  /** Also show a Heading button, and a Link button. Off unless asked for: emails do without them. */
  headings?: boolean;
  links?: boolean;
  /**
   * Draw headings, lists and links as what they are, put each button's word beside its icon, and have the link box say
   * what it will link. Only the blog asks for it for now; for every screen, make the default true.
   */
  formattingShown?: boolean;
}

export function RichTextEditor({
  content,
  onChange,
  placeholder: _placeholder,
  ariaLabelledBy,
  ariaDescribedBy,
  autoFocus = false,
  onInsertReady,
  onReady,
  headings = false,
  links = false,
  formattingShown = false,
}: RichTextEditorProps) {
  /** The link the caret was in when the link box was opened ("" for none), or null while it is closed. */
  const [linkBoxFor, setLinkBoxFor] = useState<string | null>(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      // With the Link button a link carries its address only, as a post is kept, so opening a saved one changes nothing.
      Link.configure({ openOnClick: false, ...(links ? { HTMLAttributes: { target: null, rel: null } } : {}) }),
      ...(formattingShown ? [ChosenWords] : []),
    ],
    content,
    autofocus: autoFocus ? "end" : false,
    immediatelyRender: false,
    onCreate: ({ editor }) => onReady?.(editor.getHTML()),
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
          `${formattingShown ? SHOWN_LOOK : PLAIN_LOOK} min-h-[200px] rounded-md border border-input bg-card px-3 py-2.5 text-sm transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20`,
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
      heading: editor?.isActive("heading") ?? false,
      link: editor?.isActive("link") ? String(editor.getAttributes("link").href ?? "") : "",
      // The words chosen now, so the link box and its mark follow them (only where they are shown).
      chosen: formattingShown && editor && !editor.state.selection.empty ? [editor.state.selection.from, editor.state.selection.to] : null,
    }),
  });
  const chosenFrom = formatting?.chosen?.[0] ?? null;
  const chosenTo = formatting?.chosen?.[1] ?? null;
  // Moving the caret to another link, or out of one, puts the box away: what it shows is no longer about that place.
  const linkBoxOpen = linkBoxFor !== null && linkBoxFor === (formatting?.link ?? "");

  // The chosen words stay marked while the link box is open: the mark follows the words chosen now, and goes with the
  // box (added, taken out, or put away) or when nothing is chosen.
  useEffect(() => {
    if (!editor || !formattingShown || editor.isDestroyed) return;
    const range = linkBoxOpen && chosenFrom !== null && chosenTo !== null ? { from: chosenFrom, to: chosenTo } : null;
    if (!range && (chosenKey.getState(editor.state)?.find().length ?? 0) === 0) return;
    editor.view.dispatch(editor.state.tr.setMeta(chosenKey, range));
  }, [editor, formattingShown, linkBoxOpen, chosenFrom, chosenTo]);
  // Those words, as the link box says them.
  const chosenWords = (() => {
    if (!editor || chosenFrom === null || chosenTo === null) return "";
    const words = editor.state.doc.textBetween(chosenFrom, chosenTo, " ").replace(/\s+/g, " ").trim();
    return words.length > 80 ? `${words.slice(0, 79).trimEnd()}…` : words;
  })();

  // Each button's look, and its word beside the icon when asked for.
  const look = (on: boolean | undefined) => (formattingShown ? wordTool(on) : tool(on));
  const toolSize = formattingShown ? "sm" : "icon-sm";
  const word = (text: string) => (formattingShown ? <span>{text}</span> : null);

  useEffect(() => {
    if (!editor || !onInsertReady) return;
    // At the caret where they left it; at the end when they have not been in the box yet.
    let touched = editor.isFocused;
    const onFocus = () => {
      touched = true;
    };
    editor.on("focus", onFocus);
    // Where the person put the caret (or chose some words) in the email, read from the browser at this moment. The
    // editor reads a moved caret only while it has focus, so a click or arrow keys just before the button took focus
    // can still be unread there, and the field went where the caret had been before. Null when the browser's selection
    // is not in the email, or is somewhere the editor cannot place.
    const placed = (): { from: number; to: number } | null => {
      const { view } = editor;
      const selection = view.dom.ownerDocument.getSelection();
      const { anchorNode, focusNode } = selection ?? {};
      if (!selection || selection.rangeCount === 0 || !anchorNode || !focusNode) return null;
      if (!view.dom.contains(anchorNode) || !view.dom.contains(focusNode)) return null;
      try {
        const anchor = view.posAtDOM(anchorNode, selection.anchorOffset);
        const head = view.posAtDOM(focusNode, selection.focusOffset);
        const size = view.state.doc.content.size;
        if (![anchor, head].every((at) => Number.isInteger(at) && at >= 0 && at <= size)) return null;
        return { from: Math.min(anchor, head), to: Math.max(anchor, head) };
      } catch {
        return null;
      }
    };
    onInsertReady((text) => {
      const at = placed();
      // Chosen words are replaced by the field, as typing would.
      const chain = editor.chain().focus(at || touched ? null : "end");
      (at ? chain.setTextSelection(at) : chain).insertContent(text).run();
      // The caret into the text at once: focus() above gets there only a frame later, and until then the button that
      // was pressed keeps it, so a comma typed straight after was lost and a space pressed the button a second time.
      // The editor's own focus, not its box's: focusing the box puts the browser's caret at the start of the email,
      // which the editor could then read back, so what was typed next went in before everything. This one puts the
      // browser's caret where the editor's is, after the field, in the same moment, and does not scroll.
      editor.view.focus();
    });
    return () => {
      editor.off("focus", onFocus);
      onInsertReady(null);
    };
  }, [editor, onInsertReady]);

  if (!editor) return null;

  return (
    <div className="space-y-2">
      <div className={`flex ${formattingShown ? "flex-wrap " : ""}gap-1 rounded-md border border-border bg-muted/60 p-1`}>
        <Button
          type="button"
          variant="ghost"
          size={toolSize}
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold"
          aria-pressed={formatting?.bold ?? false}
          className={look(formatting?.bold)}
        >
          <Bold className="h-4 w-4" strokeWidth={1.75} />
          {word("Bold")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size={toolSize}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Italic"
          aria-pressed={formatting?.italic ?? false}
          className={look(formatting?.italic)}
        >
          <Italic className="h-4 w-4" strokeWidth={1.75} />
          {word("Italic")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size={toolSize}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          aria-label="Bullet list"
          aria-pressed={formatting?.bulletList ?? false}
          className={look(formatting?.bulletList)}
        >
          <List className="h-4 w-4" strokeWidth={1.75} />
          {word("Bullet list")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size={toolSize}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          aria-label="Numbered list"
          aria-pressed={formatting?.orderedList ?? false}
          className={look(formatting?.orderedList)}
        >
          <ListOrdered className="h-4 w-4" strokeWidth={1.75} />
          {word("Numbered list")}
        </Button>
        {headings ? (
          <Button
            type="button"
            variant="ghost"
            size={toolSize}
            onClick={() => {
              // Pressed inside a heading of any size, it goes back to plain text. Asked of the editor itself, as
              // `formatting` is not filled in until something has happened in it.
              if (editor.isActive("heading")) editor.chain().focus().setParagraph().run();
              else editor.chain().focus().setHeading({ level: 2 }).run();
            }}
            aria-label="Heading"
            aria-pressed={formatting?.heading ?? false}
            className={look(formatting?.heading)}
          >
            <Heading2 className="h-4 w-4" strokeWidth={1.75} />
            {word("Heading")}
          </Button>
        ) : null}
        {links ? (
          <Button
            type="button"
            variant="ghost"
            size={toolSize}
            onClick={() => setLinkBoxFor(linkBoxOpen ? null : (formatting?.link ?? ""))}
            aria-label="Link"
            aria-expanded={linkBoxOpen}
            className={look(Boolean(formatting?.link) || linkBoxOpen)}
          >
            <Link2 className="h-4 w-4" strokeWidth={1.75} />
            {word("Link")}
          </Button>
        ) : null}
      </div>
      {links && linkBoxOpen ? <LinkBox editor={editor} onClose={() => setLinkBoxFor(null)} sayChosen={formattingShown} chosen={chosenWords} /> : null}
      <EditorContent editor={editor} />
    </div>
  );
}
