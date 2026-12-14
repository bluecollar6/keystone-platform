import {
  contactMergeValues,
  fillMergeFields,
  MERGE_FIELD_SAMPLES,
  MERGE_FIELD_TOKENS,
  unknownMergeFields,
  unknownMergeFieldsMessage,
  type MergeFieldToken,
} from "../../convex/lib/mergeFields";

/**
 * Supported template variables and their sample values for preview: the one
 * list the server fills and checks (convex/lib/mergeFields.ts).
 */
export const TEMPLATE_VARIABLES: Record<string, string> = MERGE_FIELD_SAMPLES;

/**
 * The agent's and the company's own details, as the sent email carries them (templates.previewAgent). `withheld`: the
 * phone or email there is, and that this person may not be shown. `signInEmail`: the email is the one the owner signs
 * in with; `own`: the owner is the person looking.
 */
export type PreviewAgent = {
  agentName: string;
  agentPhone: string;
  agentEmail: string;
  companyName: string;
  withheld?: { phone: boolean; email: boolean };
  signInEmail?: boolean;
  own?: boolean;
  /** Nobody saved the agent's name, so the workspace's stands for it. */
  nameMissing?: boolean;
  /** The agent's name is the workspace's own: right for some, so only ever a hint. */
  nameIsWorkspace?: boolean;
  mailingAddress?: string | null;
};

/** In the place of a phone or an email this person may not be shown. */
export const WITHHELD = "(filled in when the email is sent)";

/**
 * Fill a template for a preview: an example contact, signed with the agent's own details ("…" while they load). A
 * field we cannot fill is shown as typed, so the agent sees it before saving (saving it is refused). `as` is "html"
 * for the email, "text" for the subject.
 */
export function fillTemplatePreview(
  text: string,
  agent: PreviewAgent | undefined,
  as: "html" | "text",
  /** A real person to show it as, in place of the example: their own fields, filled as the send fills them. */
  contact?: { primaryName: string; spouseName?: string },
): string {
  return fillMergeFields(
    text,
    {
      ...MERGE_FIELD_SAMPLES,
      ...(contact ? contactMergeValues(contact) : {}),
      "{{agentName}}": agent?.agentName ?? "…",
      "{{agentPhone}}": agent?.withheld?.phone ? WITHHELD : (agent?.agentPhone ?? "…"),
      "{{agentEmail}}": agent?.withheld?.email ? WITHHELD : (agent?.agentEmail ?? "…"),
      "{{companyName}}": agent?.companyName ?? "…",
    },
    as,
  );
}

/** Each field's name in words, for the buttons that put it in the email. */
export const MERGE_FIELD_NAMES: Record<MergeFieldToken, string> = {
  "{{firstName}}": "first name",
  "{{lastName}}": "last name",
  "{{spouseName}}": "spouse's name",
  "{{agentName}}": "your name",
  "{{agentPhone}}": "your phone",
  "{{agentEmail}}": "your email",
  "{{companyName}}": "your company",
};

/**
 * A subject as a list shows it, for nobody in particular: each field in plain words in brackets ("[First name], your
 * December market note"), not as typed and not filled for an example person. A field we cannot fill stays as typed.
 */
export function subjectInWords(subject: string): string {
  const words = Object.fromEntries(
    MERGE_FIELD_TOKENS.map((token) => [token, `[${MERGE_FIELD_NAMES[token].charAt(0).toUpperCase()}${MERGE_FIELD_NAMES[token].slice(1)}]`]),
  );
  return fillMergeFields(subject, words, "text");
}
/** The buttons, in the one list's order. */
export const MERGE_FIELD_BUTTONS = MERGE_FIELD_TOKENS.map((token) => ({ token, name: MERGE_FIELD_NAMES[token] }));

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
