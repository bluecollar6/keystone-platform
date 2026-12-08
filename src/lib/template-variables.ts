import {
  fillMergeFields,
  MERGE_FIELD_SAMPLES,
  MERGE_FIELD_TOKENS,
  unknownMergeFields,
  unknownMergeFieldsMessage,
} from "../../convex/lib/mergeFields";

/**
 * Supported template variables and their sample values for preview: the one
 * list the server fills and checks (convex/lib/mergeFields.ts).
 */
export const TEMPLATE_VARIABLES: Record<string, string> = MERGE_FIELD_SAMPLES;

/**
 * Replace every known {{variable}} with its sample value, for previews only. A
 * field we cannot fill is shown as typed, so the agent sees it before saving
 * (saving it is refused).
 */
export function fillTemplateSample(text: string): string {
  return fillMergeFields(text, MERGE_FIELD_SAMPLES, "html");
}

/** The fields that can be filled in, as one line to show under a subject or body box. */
export const MERGE_FIELDS_LINE = `You can use: ${MERGE_FIELD_TOKENS.join(", ")}`;

/**
 * What is wrong with the fields in this text, in the words the server uses when
 * it refuses to save or send it; null when every field can be filled in.
 */
export function mergeFieldProblem(text: string): string | null {
  const unknown = unknownMergeFields(text);
  return unknown.length > 0 ? unknownMergeFieldsMessage(unknown) : null;
}
