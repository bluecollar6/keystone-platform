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

/** `making`: it was sent to be made, and the answer is not known (yet). */
export type CampaignDraft = { name: string; rows: Array<{ templateId: string; delay: string }>; making?: true };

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
      ? {
          name: draft.name,
          rows: draft.rows.map((row) => ({ templateId: row.templateId, delay: row.delay })),
          ...(draft.making === true ? { making: true } : {}),
        }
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

/** `waiting`: how many forms opened again since are on the screen waiting for its answer. */
type BeingMade = { sent: CampaignDraft; answer: Promise<string>; waiting: number };
/** Campaigns on their way to the server from this tab, by whose they are. In memory only: a reload forgets them. */
const beingMade = new Map<string, BeingMade>();

/** The campaign of theirs on its way now, so a form opened again waits for that one and never makes a second. */
export const campaignBeingMade = (owner: string): BeingMade | null => beingMade.get(owner) ?? null;

/** A form opened again shows the answer itself, until the returned call. */
export function waitForCampaignBeingMade(making: BeingMade): () => void {
  making.waiting += 1;
  return () => {
    making.waiting -= 1;
  };
}

/**
 * Follows a campaign being made, also when its form is left before the answer comes: the draft is marked meanwhile,
 * cleared once it is made, and plain again when it could not be. `refused` is then called, unless a form opened again
 * shows that itself. After a sign-out nothing is written back, and nothing is said.
 */
export function followCampaignBeingMade(
  owner: string,
  sent: CampaignDraft,
  answer: Promise<string>,
  refused: (cause: unknown, draftKept: boolean) => void,
): void {
  const mine: BeingMade = { sent, answer, waiting: 0 };
  beingMade.set(owner, mine);
  const draft = readCampaignDraft(owner);
  if (draft) writeCampaignDraft(owner, { ...draft, making: true });
  /** Whether it was still followed: not after a sign-out. */
  const over = (): boolean => beingMade.get(owner) === mine && beingMade.delete(owner);
  answer.then(
    () => {
      if (over()) clearCampaignDraft(owner);
    },
    (cause: unknown) => {
      if (!over()) return;
      const now = readCampaignDraft(owner);
      if (now) writeCampaignDraft(owner, { name: now.name, rows: now.rows });
      if (mine.waiting === 0) refused(cause, readCampaignDraft(owner) !== null);
    },
  );
}

/** How many sign-outs this tab has had: an answer that comes after one is nobody's to be told. */
let signOuts = 0;
/** Whether this tab has been signed out since `signedOutSince` was called. */
export function signedOutSince(): () => boolean {
  const then = signOuts;
  return () => signOuts !== then;
}

/** On sign-out: every campaign draft in this tab, for anyone. */
export function forgetCampaignDrafts(): void {
  signOuts += 1;
  beingMade.clear();
  try {
    const store = window.sessionStorage;
    const keys = Array.from({ length: store.length }, (_, at) => store.key(at)).filter((key) => key?.startsWith(PREFIX));
    for (const key of keys) if (key) store.removeItem(key);
  } catch {
    // Nothing to do.
  }
}
