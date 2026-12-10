/**
 * A new campaign not made yet (its name, and each email's template and wait), kept in this tab only (sessionStorage)
 * for one person in one workspace, so going off to write a template, Back or a reload never loses it, and it never
 * turns up in another workspace of theirs. Cleared once the campaign is made, when the agent starts over, and on
 * sign-out. Anything unreadable is ignored, never trusted.
 */

const PREFIX = "realplatform.campaignDraft.v1:";
/** Whose draft it is: one person, in one workspace. */
export const campaignDraftOwner = (userId: string, organizationId: string) => `${organizationId}:${userId}`;
const keyFor = (owner: string) => `${PREFIX}${owner}`;
const TEXT_MAX = 1000;
const ROWS_MAX = 100;

export type CampaignDraft = { name: string; rows: Array<{ templateId: string; delay: string }> };

const text = (value: unknown): value is string => typeof value === "string" && value.length <= TEXT_MAX;

function isDraft(value: unknown): value is CampaignDraft {
  const draft = value as CampaignDraft;
  return (
    Boolean(draft) &&
    text(draft.name) &&
    Array.isArray(draft.rows) &&
    draft.rows.length <= ROWS_MAX &&
    draft.rows.every((row) => Boolean(row) && text(row.templateId) && text(row.delay))
  );
}

export function readCampaignDraft(owner: string): CampaignDraft | null {
  try {
    const draft: unknown = JSON.parse(window.sessionStorage.getItem(keyFor(owner)) ?? "null");
    return isDraft(draft)
      ? { name: draft.name, rows: draft.rows.map((row) => ({ templateId: row.templateId, delay: row.delay })) }
      : null;
  } catch {
    return null;
  }
}

export function writeCampaignDraft(owner: string, draft: CampaignDraft): void {
  try {
    window.sessionStorage.setItem(keyFor(owner), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: what was typed stays on the screen, just not past leaving it.
  }
}

export function clearCampaignDraft(owner: string): void {
  try {
    window.sessionStorage.removeItem(keyFor(owner));
  } catch {
    // Nothing to do.
  }
}

/** On sign-out: every campaign draft in this tab, for anyone. */
export function forgetCampaignDrafts(): void {
  try {
    const store = window.sessionStorage;
    const keys = Array.from({ length: store.length }, (_, at) => store.key(at)).filter((key) => key?.startsWith(PREFIX));
    for (const key of keys) if (key) store.removeItem(key);
  } catch {
    // Nothing to do.
  }
}
