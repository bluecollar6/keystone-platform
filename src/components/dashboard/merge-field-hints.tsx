"use client";

import { MERGE_FIELD_BUTTONS, MERGE_FIELDS_LINE, mergeFieldProblem } from "@/lib/template-variables";

/**
 * The lines under a subject or body box that can hold merge fields: which
 * fields can be used (the one shared list), and, as they type, a plain message
 * naming any field that cannot be filled in. The message area is always there
 * (role="status"), so a screen reader hears it when it appears. The server
 * still refuses such a field on save and send. With `onInsert`, buttons put a
 * field in at the caret, instead of a list to type from.
 */
export function MergeFieldHints({ id, text, into, onInsert }: { id: string; text: string; into?: string; onInsert?: (token: string) => void }) {
  const problem = mergeFieldProblem(text);
  return (
    <>
      {onInsert ? (
        <>
          <p id={`${id}-fields`} className="mt-1 text-xs text-on-surface-variant">
            For words that change with each person. {"{{firstName}}"} here becomes their first name in the email.
          </p>
          <div role="group" aria-label={`Insert into the ${into}`} className="flex flex-wrap gap-1.5">
            {MERGE_FIELD_BUTTONS.map(({ token, name }) => (
              <button
                key={token}
                type="button"
                className="inline-flex min-h-8 items-center rounded-md border border-border bg-card px-2 text-xs font-medium text-primary hover:border-gold/60 hover:bg-muted"
                onClick={() => onInsert(token)}
              >
                Insert {name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p id={`${id}-fields`} className="mt-1 text-xs text-on-surface-variant">
          {MERGE_FIELDS_LINE}
        </p>
      )}
      <p id={`${id}-problem`} role="status" className="text-xs font-medium text-error empty:hidden">
        {problem ?? ""}
      </p>
    </>
  );
}

/** The ids of the hint lines for a box, for its aria-describedby. */
export const mergeFieldHintIds = (id: string) => `${id}-fields ${id}-problem`;
