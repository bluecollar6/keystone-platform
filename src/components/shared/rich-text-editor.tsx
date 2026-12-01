"use client";

import dynamic from "next/dynamic";
import type { RichTextEditorProps } from "./rich-text-editor-content";

const Editor = dynamic(() => import("./rich-text-editor-content").then((module) => module.RichTextEditor), {
  ssr: false,
  loading: () => <div role="status" className="min-h-[240px] rounded-xl border border-outline-variant/30 p-3 text-sm text-on-surface-variant">Loading editor…</div>,
});

export function RichTextEditor(props: RichTextEditorProps) {
  return <Editor {...props} />;
}
