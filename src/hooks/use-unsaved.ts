"use client";

import { useCallback, useEffect, useState } from "react";

/** What is typed on a page and not saved yet, by the part of the page it is in, in words a person can copy. */
export type Unsaved = Record<string, { label: string; words: string }>;
/** Says what is typed in one part; "" when nothing is. */
export type ReportUnsaved = (part: string, label: string, words: string) => void;

/**
 * Kept by the page and not by its parts, so that it outlives them: when what they belong to is deleted somewhere else,
 * the words are still there to be shown.
 */
export function useUnsaved(): [Unsaved, ReportUnsaved] {
  const [unsaved, setUnsaved] = useState<Unsaved>({});
  const report = useCallback<ReportUnsaved>((part, label, words) => {
    setUnsaved((all) => {
      if ((all[part]?.words ?? "") === words) return all;
      const { [part]: _before, ...rest } = all;
      return words ? { ...rest, [part]: { label, words } } : rest;
    });
  }, []);
  return [unsaved, report];
}

/** Reports one part's words as they change. Not taken back when the part goes: a part closed on purpose reports "". */
export function useReportUnsaved(report: ReportUnsaved | undefined, part: string, label: string, words: string) {
  useEffect(() => {
    report?.(part, label, words);
  }, [report, part, label, words]);
}

/** One line for each box with something in it. */
export const unsavedLines = (lines: [label: string, value: string | false | null | undefined][]) =>
  lines.flatMap(([label, value]) => (value && value.trim() ? [`${label}: ${value.trim()}`] : [])).join("\n");
