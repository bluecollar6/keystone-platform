import { fillMergeFields, MERGE_FIELD_SAMPLES } from "../../convex/lib/mergeFields";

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
