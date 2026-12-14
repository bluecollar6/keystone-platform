"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * What is typed on a page and not saved yet, by the part of the page it is in, in words a person can copy. `sending`
 * when all of it is on its way to being saved, so leaving does not lose it.
 */
export type Unsaved = Record<string, { label: string; words: string; sending: boolean }>;
/** Says what is typed in one part; "" when nothing is. */
export type ReportUnsaved = (part: string, label: string, words: string, sending?: boolean) => void;

/**
 * Kept by the page and not by its parts, so that it outlives them: when what they belong to is deleted somewhere else,
 * the words are still there to be shown.
 */
export function useUnsaved(): [Unsaved, ReportUnsaved] {
  const [unsaved, setUnsaved] = useState<Unsaved>({});
  const report = useCallback<ReportUnsaved>((part, label, words, sending = false) => {
    setUnsaved((all) => {
      const was = all[part];
      if (was ? was.words === words && was.label === label && was.sending === sending : !words) return all;
      const { [part]: _before, ...rest } = all;
      return words ? { ...rest, [part]: { label, words, sending } } : rest;
    });
  }, []);
  return [unsaved, report];
}

/** Reports one part's words as they change. Not taken back when the part goes: a part closed on purpose reports "". */
export function useReportUnsaved(report: ReportUnsaved | undefined, part: string, label: string, words: string, sending = false) {
  useEffect(() => {
    report?.(part, label, words, sending);
  }, [report, part, label, words, sending]);
}

/** A box as typed, when that is another thing than was there: emptied is a change too. "" when nothing changed. */
export const changedWords = (now: string, was: string) => (now.trim() === was.trim() ? "" : now.trim() ? now : "(emptied)");

/** What the question before leaving says: what is only on its way is not lost, and saved while it is asked there is nothing. */
export function leavingSays(unsaved: Unsaved[string][], lost: string, sending: string): string {
  if (unsaved.length === 0) return "Nothing here is waiting to be saved any more.";
  return unsaved.every((one) => one.sending) ? sending : lost;
}

/** One line for each box with something in it. */
export const unsavedLines = (lines: [label: string, value: string | false | null | undefined][]) =>
  lines.flatMap(([label, value]) => (value && value.trim() ? [`${label}: ${value.trim()}`] : [])).join("\n");
