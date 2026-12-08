"use client";

import { MERGE_FIELDS_LINE, mergeFieldProblem } from "@/lib/template-variables";

/**
 * The lines under a subject or body box that can hold merge fields: which
 * fields can be used (the one shared list), and, as they type, a plain message
 * naming any field that cannot be filled in. The message area is always there
 * (role="status"), so a screen reader hears it when it appears. The server
 * still refuses such a field on save and send.
 */
export function MergeFieldHints({ id, text }: { id: string; text: string }) {
  const problem = mergeFieldProblem(text);
  return (
    <>
      <p id={`${id}-fields`} className="mt-1 text-xs text-on-surface-variant">
        {MERGE_FIELDS_LINE}
      </p>
      <p id={`${id}-problem`} role="status" className="text-xs font-medium text-error empty:hidden">
        {problem ?? ""}
      </p>
    </>
  );
}

/** The ids of the hint lines for a box, for its aria-describedby. */
export const mergeFieldHintIds = (id: string) => `${id}-fields ${id}-problem`;
