"use client";

import { MERGE_FIELD_BUTTONS, MERGE_FIELDS_LINE, mergeFieldProblem } from "@/lib/template-variables";

/**
 * The lines under a subject or body box that can hold merge fields: which
 * fields can be used (the one shared list), and, as they type, a plain message
 * naming any field that cannot be filled in. The message area is always there
 * (role="status"), so a screen reader hears it when it appears. The server
 * still refuses such a field on save and send. With `onInsert`, buttons put a
 * field in at the caret, instead of a list to type from.
 *
 * With buttons, the line saying what they are for is under the subject only, said once: the email box points to it
 * (mergeFieldHintIds with the subject's id). The buttons show short words after "Insert:", so on a phone they take
 * two rows, not four; each one's name to a screen reader is the whole "Insert first name", the seen words inside it.
 */
export function MergeFieldHints({ id, text, into, onInsert }: { id: string; text: string; into?: string; onInsert?: (token: string) => void }) {
  const problem = mergeFieldProblem(text);
  return (
    <>
      {onInsert ? (
        <>
          {into === "email" ? null : (
            <p id={`${id}-fields`} className="mt-1 text-xs text-on-surface-variant">
              For words that change with each person. {"{{firstName}}"} here becomes their first name in the email.
            </p>
          )}
          <div role="group" aria-label={`Insert into the ${into}`} className="flex flex-wrap items-center gap-1.5">
            <span aria-hidden="true" className="text-xs text-on-surface-variant">
              Insert:
            </span>
            {MERGE_FIELD_BUTTONS.map(({ token, name }) => (
              <button
                key={token}
                type="button"
                aria-label={`Insert ${name}`}
                // At least 40 px high: a thumb on a phone hits the one it means.
                className="inline-flex min-h-10 items-center rounded-md border border-border bg-card px-2 text-xs font-medium text-primary hover:border-gold/60 hover:bg-muted"
                // A key held down presses a button again with each repeat: one press, one field.
                onKeyDown={(event) => {
                  if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
                }}
                onClick={() => onInsert(token)}
              >
                {name.charAt(0).toUpperCase() + name.slice(1)}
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

/**
 * The ids of the hint lines for a box, for its aria-describedby. `lineFrom`: the box whose hints carry the line about
 * the fields, when it is said under another box (the email box gives the subject's).
 */
export const mergeFieldHintIds = (id: string, lineFrom: string = id) => `${lineFrom}-fields ${id}-problem`;
