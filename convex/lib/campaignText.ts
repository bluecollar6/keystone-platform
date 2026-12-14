import type { Id } from "../_generated/dataModel";
import type { MarketingProblem } from "./marketingReady";
import { characterCount, fingerprint } from "./templateText";

/**
 * What a campaign must have, checked the same way in the form and on the server, and the words the campaign screens
 * use. No Convex server imports, so the browser uses it too.
 */
export const CAMPAIGN_LIMITS = { name: 100, steps: 20, delayDays: 365 } as const;
/** The most campaigns a workspace keeps, so the list always shows every one. */
export const CAMPAIGNS_MAX = 200;

export type CampaignStep = { delayDays: number; templateId: string; channel: "email" | "sms" };

/** The problem with a campaign's name in plain words, or null. Checked as it will be saved (trimmed). */
export function campaignNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Give the campaign a name.";
  if (characterCount(trimmed) > CAMPAIGN_LIMITS.name) return `Keep the name to ${CAMPAIGN_LIMITS.name} characters.`;
  return null;
}

/**
 * The problem with one step's wait, or null: a whole number of days, from 0 to 365 for the first email and from 1 for
 * each one after (two emails of one campaign in one morning is never wanted).
 */
export function delayProblem(delayDays: number, first: boolean): string | null {
  const least = first ? 0 : 1;
  if (!Number.isInteger(delayDays) || delayDays < least || delayDays > CAMPAIGN_LIMITS.delayDays) {
    return `Wait a whole number of days, from ${least} to ${CAMPAIGN_LIMITS.delayDays}.`;
  }
  return null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The daily send's hour, UTC (crons.ts): 9 in the morning Eastern in winter, 10 in summer. */
export const SEND_HOUR_UTC = 14;

/** The daily send's own time on that UTC day. */
const sendOfDay = (at: number) => {
  const day = new Date(at);
  return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), SEND_HOUR_UTC);
};

/** The first morning's send at or after `at`. */
export function sendAtOrAfter(at: number): number {
  const send = sendOfDay(at);
  return send < at ? send + DAY_MS : send;
}

/**
 * The morning a run belongs to: the send time nearest to when it started, so a run that started late (or a moment
 * early) dates the next emails as if it had been on time.
 */
export function morningOf(runStartedAt: number): number {
  const send = sendAtOrAfter(runStartedAt);
  return send - runStartedAt > DAY_MS / 2 ? send - DAY_MS : send;
}

/** The wait the daily send uses: old data with 0 days before a later email is treated as 1. */
export const sendDelay = (delayDays: number, at: number) => (at === 0 ? delayDays : Math.max(1, delayDays));

/** The problem with a campaign's emails as a whole, or null (each step's wait is checked with delayProblem too). */
export function stepsProblem(steps: ReadonlyArray<Pick<CampaignStep, "delayDays" | "channel">>): string | null {
  if (steps.length === 0) return "Add at least one email.";
  if (steps.length > CAMPAIGN_LIMITS.steps) return `A campaign can have at most ${CAMPAIGN_LIMITS.steps} emails.`;
  if (steps.some((step) => step.channel !== "email")) return "Text messages cannot be part of a campaign. Use emails only.";
  const at = steps.findIndex((step, n) => delayProblem(step.delayDays, n === 0) !== null);
  if (at >= 0) return `Email ${at + 1}: ${delayProblem(steps[at].delayDays, at === 0)}`;
  return null;
}

/**
 * A fingerprint of a campaign's saved name and emails, sent with a save as "based on" so a save made on top of a
 * version saved elsewhere in the meantime is refused instead of quietly replacing it.
 */
export function campaignVersion(campaign: { name: string; steps: ReadonlyArray<CampaignStep> }): string {
  return fingerprint(JSON.stringify([campaign.name, campaign.steps.map((step) => [step.delayDays, step.templateId, step.channel])]));
}

export const CAMPAIGN_CHANGED_WHILE_SAVING =
  "This campaign was saved somewhere else while you were saving. Your changes are still here; nothing was saved.";

/**
 * When emails go out: the daily run is at 14:00 UTC (crons.ts), 9 or 10 in the morning Eastern. A first email that
 * waits 0 days goes at the first send after the person is added, which is the same morning when they are added
 * before it.
 */
export const SEND_TIME_LINE =
  "Emails go out once a day, in the morning (Eastern time). A person's first email goes at the first morning's send after they are added, unless it waits longer.";

/** Over the list of what stops emails, at the top of the campaign screens, so no agent learns it from silence. */
export const CANNOT_SEND_LINE = "Emails cannot be sent yet. You can build campaigns and add people now; nothing is sent until this is done:";

/** Each thing that stops emails, as one line of that list; `yours` is what the agent does themselves, in Settings. */
export const SENDING_PROBLEM_LINES: Record<MarketingProblem, { text: string; yours?: true }> = {
  no_mailing_address: {
    text: "Add your mailing address in Settings. The law requires it at the bottom of every marketing email.",
    yours: true,
  },
  email_not_set_up: { text: "The email service is not connected. This is ours to do, not yours." },
  web_address_not_set_up: {
    text: "The product's own web address is not set up, so the unsubscribe link in your emails would not work. This is ours to do, not yours.",
  },
  link_not_set_up: {
    text: "The unsubscribe link every email must carry is not set up on the server. This is ours to do, not yours.",
  },
};

/** Why a contact cannot get campaign emails (campaignEligibility.emailProblem). */
export type EmailProblem = "no_email" | "unsubscribed" | "stopped" | "bounced";
/** Why a contact cannot be added to a campaign. */
export type JoinProblem = EmailProblem | "already_in" | "deleted";

/** Each problem as the end of a sentence that starts with the person's name. */
export const JOIN_PROBLEM_WORDS: Record<JoinProblem, string> = {
  no_email: "has no email address",
  unsubscribed: "unsubscribed from your emails",
  stopped: "asked not to get your emails",
  bounced: "has an email address that bounced",
  already_in: "is already in this campaign",
  deleted: "was deleted from your contacts",
};

/** "Ana Ruiz has no email address." */
export const joinProblemSentence = (name: string, problem: JoinProblem) => `${name} ${JOIN_PROBLEM_WORDS[problem]}.`;

/** What giving a contact a tag, or taking one off, did in one campaign that starts by that tag (lib/campaignStart). */
export type TagEffect = {
  campaignId: Id<"dripCampaigns">;
  campaign: string;
  tag: string;
} & (
  | { is: "started"; firstEmailDue: number | null }
  | { is: "not_started"; why: JoinProblem | "had_before" | "campaign_off" }
  /** The tag came off before anything was sent: they are out again, as if never added. */
  | { is: "taken_out" }
  /** The tag came off after the first email was started: they stay in. */
  | { is: "stays" }
);

/** One of the people the campaign's "Add people" finds (enrollments.toAdd); those in it already are left out. */
export type PersonToAdd = {
  _id: Id<"contacts">;
  name: string;
  email: string | null;
  /** Why they cannot be added. */
  problem: JoinProblem | null;
  /** They were in this campaign before, so they are never picked for the agent. */
  before: boolean;
};

/** The most people added to a campaign in one go. */
export const PEOPLE_ADD_MAX = 50;
/** The most people a campaign page lists (the newest added first). */
export const PEOPLE_SHOWN = 200;
/** The most of a campaign's records counted for its page; past it the counts say "more than". */
export const PEOPLE_COUNT_MAX = 1000;
/** The most people's records a delete clears at once; past it the delete goes in scheduled batches. */
export const REMOVE_RECORDS_MAX = 1000;
export const ADD_TOO_MANY =`Add at most ${PEOPLE_ADD_MAX} people at a time.`;

/** Where a person stands in a campaign. "taken_out" and "finished" are both stored as completed. */
export type PersonState = "in" | "paused" | "finished" | "taken_out" | "unsubscribed";

/** One person's row on a campaign's page (enrollments.people). */
export type PersonRow = {
  _id: Id<"dripEnrollments">;
  contactId: Id<"contacts">;
  /** Null when the contact was deleted. */
  name: string | null;
  email: string | null;
  state: PersonState;
  /** The email they are on (from 1); past the last when finished. */
  emailNumber: number;
  nextActionAt: number | null;
  enrolledAt: number;
  /** Why their next email would not go now (campaignEligibility.waitingProblem), for people still in it. */
  problem: WaitingProblem | null;
  /** Their email was tried at the last run and did not go; it is tried again at the next. */
  triedAgain: "refused" | "busy" | null;
  /**
   * Their email was started and is not settled: it is going now, the service has not answered (the same one is tried
   * again for some hours), or the run stopped in the middle. Nobody knows yet whether it went.
   */
  unsettled: boolean;
  /** Due this morning, but the send stopped because the email service did not answer: when it goes on (past: it has). */
  heldUntil: number | null;
  /** The emails (from 1) that could not be confirmed as sent. */
  unconfirmed: number[];
};

/** Everything that keeps a person's next email from going: their own problem, the email's, or the workspace's. */
export type WaitingProblem =
  | EmailProblem
  | MarketingProblem
  | "contact_deleted"
  | "template_missing"
  | "text_step"
  | "cannot_fill"
  | "too_long"
  | "not_set_up";

/** On a person's row while something stops their emails: "Waiting: …". */
export const WAITING_WORDS: Record<WaitingProblem, string> = {
  no_email: "no email address",
  unsubscribed: "unsubscribed",
  stopped: "they asked not to get your emails",
  bounced: "their email address bounced",
  contact_deleted: "this contact was deleted",
  template_missing: "the template of their next email was deleted",
  text_step: "their next step is a text message, which campaigns do not send",
  cannot_fill: "the template of their next email uses a field that cannot be filled in",
  // This and not_set_up are what the last send found, and may have been put right since.
  too_long: "their next email was too long to send when last tried; it goes once its template is shorter",
  email_not_set_up: "the email service is not connected",
  link_not_set_up: "the unsubscribe link is not set up on the server",
  web_address_not_set_up: "the product's own web address is not set up",
  no_mailing_address: "your mailing address is not filled in",
  not_set_up: "the email service did not accept emails from your account when last tried",
};

/** The whole workspace's problems: the notice at the top of the screen says them, so the waiting line does not. */
export const WORKSPACE_PROBLEMS: ReadonlySet<WaitingProblem> = new Set([
  "email_not_set_up",
  "link_not_set_up",
  "web_address_not_set_up",
  "no_mailing_address",
]);

/** "email 1", "emails 1 and 2", "emails 1, 2 and 4". */
export function emailsNamed(numbers: readonly number[]): string {
  if (numbers.length === 1) return `email ${numbers[0]}`;
  return `emails ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

/** How the message about one email ends when its campaign is gone, or was going and has been put back. */
const DELETED_ONE = ", from a campaign that was being deleted. It may or may not have gone. It is not sent again, so nobody gets it twice.";
/** The same as it read until December 10, 2026: such a notice still has its count raised (unconfirmedCount). */
const DELETED_ONE_BEFORE = DELETED_ONE.replace("was being deleted", "has since been deleted");

/**
 * The agent's one notification a day per campaign about emails that could not be confirmed: the first names the
 * person and the email, and more that day only raise the count. It gives no cause: the service may not have answered,
 * or our own run may have stopped in the middle.
 *
 * No `campaignName`: the person's record went in the campaign's delete, and its name with it. A delete can still be
 * put back (campaigns.removeInBatches), so this never says that the campaign is gone. Those share one a day.
 */
export function unconfirmedAlert(campaignName: string | null, count: number, only: { name: string; email: number }): string {
  if (campaignName === null) {
    return count === 1
      ? `We could not confirm email ${only.email} to ${only.name}${DELETED_ONE}`
      : `We could not confirm ${count.toLocaleString("en-US")} emails from campaigns that were being deleted. They may or may not have gone. They are not sent again, so nobody gets one twice. The history on each person's page says so.`;
  }
  return count === 1
    ? `We could not confirm email ${only.email} to ${only.name} ("${campaignName}"). It may or may not have gone. It is not sent again, so nobody gets it twice.`
    : `We could not confirm ${count.toLocaleString("en-US")} emails ("${campaignName}"). They may or may not have gone. They are not sent again, so nobody gets one twice. The campaign's list of people says whose.`;
}

/** The count in one of this campaign's (or the deleted ones') unconfirmedAlert messages, or null when it is another message. */
export function unconfirmedCount(campaignName: string | null, message: string): number | null {
  if (campaignName === null) {
    const deleted = /^We could not confirm ([\d,]+) emails from campaigns that (?:were being|have since been) deleted\./.exec(message);
    if (deleted) return Number(deleted[1].replace(/,/g, ""));
    // By how it ends: a campaign's own message has its name's closing quote there instead, whatever that name says.
    const one = message.endsWith(DELETED_ONE) || message.endsWith(DELETED_ONE_BEFORE);
    return one && message.startsWith("We could not confirm email ") ? 1 : null;
  }
  const many = /^We could not confirm ([\d,]+) emails /.exec(message);
  if (many) return message.includes(` ("${campaignName}"). They may or may not have gone.`) ? Number(many[1].replace(/,/g, "")) : null;
  return message.startsWith("We could not confirm email ") && message.includes(` ("${campaignName}"). It may or may not have gone.`) ? 1 : null;
}

/** How long the daily send waits when the email service has stopped answering, before it goes on. */
export const HOLD_MS = 60 * 60 * 1000;

/** The alert when the email service did not answer all morning and the rest of the emails were kept for the next day. */
export const MORNING_HELD_ALERT =
  "This morning's campaign emails were held: the email service did not answer. They go tomorrow morning.";

/**
 * Shown before a save that removes, moves or swaps an email while people are in it, running or paused with an email
 * still to get. Said in words true of each of them, whether or not they have had an email yet: only the newest records
 * are read, so who has had one is not known for everyone.
 */
export const partWayWarning = (people: number, more: boolean) =>
  `${more ? "More than " : ""}${people === 1 && !more ? "1 person is in it, waiting for their next email" : `${people.toLocaleString("en-US")} people are in it, each waiting for their next email`}. Removing or moving emails changes which email they get next.`;

/**
 * What the question before such a save says, as it is for the people it found: part-way through when emails are
 * moved (`moved`), and `returning`, those past the last email who would get one again. Where there may be more people
 * than could be counted, `more` with nobody found is not "nobody is in it".
 */
export function movingEmailsWarning(people: number, more: boolean, returning = 0, moved = true): string {
  const partWay = !moved
    ? ""
    : people > 0
      ? partWayWarning(people, more)
      : more
        ? "People may be in it, waiting for their next email: this campaign has more records than can be checked at once. Removing or moving emails changes which email they get next."
        : "";
  const back =
    returning > 0
      ? `${returning === 1 ? "1 person" : `${returning.toLocaleString("en-US")} people`} who had finished would start getting emails again.`
      : more && !moved
        ? "People who had finished may start getting emails again: this campaign has more records than can be checked at once."
        : "";
  return [partWay, back].filter(Boolean).join(" ");
}

/** A step's own kind: a step saved before there were kinds is an email. A text step saved again becomes an email. */
const kind = (step: { channel?: string }) => step.channel ?? "email";

/** Whether a save changes what sits at a place people may be on or past (removed, moved, swapped, or a text made an email). */
export const movesEmails = (
  saved: ReadonlyArray<{ templateId: string; channel?: string }>,
  next: ReadonlyArray<{ templateId: string; channel?: string }>,
): boolean => saved.some((step, at) => next[at] === undefined || next[at].templateId !== step.templateId || kind(next[at]) !== kind(step));

/**
 * The one rule, for the server and the form, of what a save does to someone running or paused at `place` (from 0):
 * "moved" when they are part-way and emails are moved; "returning" when they are past the last email (so they read as
 * finished) and the save puts one at their place; null when it changes nothing for them.
 */
export function saveChangesFor(
  saved: ReadonlyArray<{ templateId: string; channel?: string }>,
  next: ReadonlyArray<{ templateId: string; channel?: string }>,
  place: number,
): "moved" | "returning" | null {
  if (place < saved.length) return movesEmails(saved, next) ? "moved" : null;
  return place < next.length ? "returning" : null;
}

/** Whether a save can change anything for anyone in the campaign, so who is in it has to be looked at first. */
export const mayChangeAnyone = (
  saved: ReadonlyArray<{ templateId: string; channel?: string }>,
  next: ReadonlyArray<{ templateId: string; channel?: string }>,
): boolean => movesEmails(saved, next) || next.length > saved.length;

/**
 * What the agent was shown before saving all the same (campaigns.update, `peopleShown`): how many part-way through
 * (0 when emails do not move), how many who had finished would get emails again, and whether it said there may be more
 * than could be counted.
 */
export type PeopleShown = { moved: number; returning: number; more: boolean };

/**
 * Whether a save may go ahead for the people the server finds now: nobody is affected, or what the agent was shown
 * covers them all, so a yes never covers anyone it did not say. A yes without numbers (`shown` undefined) is shown
 * nobody.
 */
export function shownCovers(found: { people: number; returning: number; more: boolean }, shown: PeopleShown | undefined): boolean {
  if (found.people === 0 && found.returning === 0 && !found.more) return true;
  if (!shown) return false;
  return found.people <= shown.moved && found.returning <= shown.returning && (!found.more || shown.more);
}

/**
 * What the server refuses a save with that moves emails while people are in the campaign, when what the agent was
 * shown does not cover them (campaigns.update, `peopleShown`): the form asks, and may then save it all the same.
 */
export type PeopleInItRefusal = {
  code: "people_in_it";
  message: string;
  /** Those found part-way through (running or paused, with an email left to get) when emails are moved, each once. */
  people: number;
  /** Those found past the last email, who would get one again, each once. Left out before December 14, 2026. */
  returning?: number;
  /** The save moves emails, so people part-way through count. Left out before December 14, 2026, when it always did. */
  moved?: boolean;
  /** There are more records than were read, so there may be more people. */
  more: boolean;
};

/** Under a step that was a text message (old data) until it is saved. */
export const WAS_TEXT_STEP = "This was a text-message step. Texts are not sent from campaigns; saving makes it an email.";

/**
 * What each step's wait means, in words that match the daily send exactly: the first email is due its wait after the
 * person is added and goes at the first send at or after that; each later one goes that many sends after the one
 * before.
 */
export function waitWords(delayDays: number, first: boolean): string {
  if (first) {
    return delayDays === 0
      ? "At the first morning's send after they are added"
      : `At the first morning's send ${delayDays} or more days after they are added`;
  }
  if (delayDays < 1) return "1 day after the email before it, in the morning (a wait of 0 days is sent as 1)";
  return `${delayDays} ${delayDays === 1 ? "day" : "days"} after the email before it, in the morning`;
}

/** The agent is told once a day per campaign when people wait on a text-message step (old data). */
export const TEXT_STEP_ALERT = (campaignName: string) =>
  `The campaign "${campaignName}" has a text-message step. Texts are not sent from campaigns, so people who reach it wait. Open the campaign and save it: that step becomes an email.`;
