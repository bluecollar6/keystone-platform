import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { addressStopped } from "./emailOptOut";
import { bounceFor } from "./emailBounce";
import { HOLD_MS, type EmailProblem, type JoinProblem, type WaitingProblem } from "./campaignText";
import { marketingProblem } from "./marketingReady";
import { unknownMergeFields } from "./mergeFields";

/**
 * The one check of whether a contact may get campaign emails: made when someone is added to a campaign, when a paused
 * person is let go on, on the campaign's people list, and by the daily send before each email. The first problem
 * found, or null.
 */
export async function emailProblem(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  contact: Doc<"contacts">,
): Promise<EmailProblem | null> {
  if (contact.unsubscribed) return "unsubscribed";
  if (!contact.primaryEmail?.trim()) return "no_email";
  if (await addressStopped(ctx, organizationId, contact.primaryEmail)) return "stopped";
  if (bounceFor(contact, contact.primaryEmail)) return "bounced";
  // C38: marketing email goes only to people who opted in. When builder-3's emailConsent record lands, this is the
  // one line to add (with "no_consent" in EmailProblem and its words in JOIN_PROBLEM_WORDS, campaignText.ts):
  //   if (!hasEmailConsent(contact)) return "no_consent";
  return null;
}

/**
 * The one answer to "what would stop this person's next email now?", in the order the daily send meets it: the send
 * asks it before every email, and the campaign's people list shows it, so a row never promises a morning on which
 * nothing would go. Null when nothing would (the campaign being off, and what only the send itself can find, are the
 * caller's: see heldProblem). `step` is their place, which the campaign still has; `readTemplate` lets a caller that
 * asks for many people read each template once.
 */
export async function waitingProblem(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  step: Doc<"dripCampaigns">["steps"][number],
  contact: Doc<"contacts"> | null,
  readTemplate: (id: Id<"emailTemplates">) => Promise<Doc<"emailTemplates"> | null> = (id) => ctx.db.get(id),
): Promise<{ problem: WaitingProblem | null; template: Doc<"emailTemplates"> | null; unknown: string[] }> {
  if (!contact || contact.organizationId !== org._id || contact.deletedAt) {
    return { problem: "contact_deleted", template: null, unknown: [] };
  }
  const found = await readTemplate(step.templateId);
  const template = found && found.organizationId === org._id ? found : null;
  if (!template) return { problem: "template_missing", template, unknown: [] };
  const theirs = await emailProblem(ctx, org._id, contact);
  if (theirs) return { problem: theirs, template, unknown: [] };
  if (step.channel !== "email") return { problem: "text_step", template, unknown: [] };
  const unknown = unknownMergeFields(template.subject, template.body);
  if (unknown.length > 0) return { problem: "cannot_fill", template, unknown };
  return { problem: marketingProblem(org), template, unknown };
}

/** What only the send itself could find, kept by it on the record: the email was too long, or the service said no. */
export function heldProblem(record: Doc<"dripEnrollments">): "too_long" | "not_set_up" | null {
  if (record.held?.step !== record.currentStep) return null;
  return record.held.why === "too_long" || record.held.why === "not_set_up" ? record.held.why : null;
}

/**
 * When the daily send has stopped because the email service did not answer: the moment it goes on, for someone still
 * due in that run (nobody else's email is held up by it). The marker's `aliveAt` is only ever HOLD_MS past the run's
 * start while it is held, or once it has gone on, when `aliveAt` is in the past: the reader compares it with now.
 */
export const heldUntil = (run: Doc<"dripRuns"> | null, record: Doc<"dripEnrollments">): number | null =>
  run !== null &&
  run.aliveAt >= run.startedAt + HOLD_MS &&
  record.status === "active" &&
  record.nextActionAt !== undefined &&
  record.nextActionAt <= run.startedAt
    ? run.aliveAt
    : null;

/** The campaign has no email at this person's place any more: they have had every email there is. */
export const pastTheEnd = (campaign: Doc<"dripCampaigns">, record: Doc<"dripEnrollments">) =>
  record.currentStep >= campaign.steps.length;

/** Whether someone is still in the campaign: running or paused, with an email left to get. */
export const stillIn = (campaign: Doc<"dripCampaigns">, record: Doc<"dripEnrollments">) =>
  (record.status === "active" || record.status === "paused") && !pastTheEnd(campaign, record);

/**
 * Whether the contact is in the campaign now (running or paused, with an email left to get): one indexed read of that
 * contact's records. Someone whose place is past the end of a campaign made shorter has had every email, as their row
 * says, so they can be added again.
 */
export async function alreadyIn(ctx: QueryCtx, campaignId: Id<"dripCampaigns">, contactId: Id<"contacts">): Promise<boolean> {
  const campaign = await ctx.db.get(campaignId);
  if (!campaign) return false;
  for await (const record of ctx.db.query("dripEnrollments").withIndex("by_contactId", (q) => q.eq("contactId", contactId))) {
    if (record.campaignId === campaignId && stillIn(campaign, record)) return true;
  }
  return false;
}

/** Why this contact cannot be added to this campaign, or null when they can. */
export async function joinProblem(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  campaignId: Id<"dripCampaigns">,
  contact: Doc<"contacts">,
): Promise<JoinProblem | null> {
  return (await emailProblem(ctx, organizationId, contact)) ?? ((await alreadyIn(ctx, campaignId, contact._id)) ? "already_in" : null);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When a person's next email is due, counted from `from` (when they were added, or when the campaign was turned on):
 * the email's wait after it, sent at the first morning's send at or after that. None while the campaign is off: they
 * are kept out of the due list until it is turned on.
 */
export function dueAt(campaign: Doc<"dripCampaigns">, step: number, from: number): number | undefined {
  if (!campaign.isActive) return undefined;
  const delayDays = campaign.steps[step]?.delayDays ?? 0;
  return from + (step === 0 ? delayDays : Math.max(1, delayDays)) * DAY_MS;
}

/**
 * The change that takes a person out of the due list when their campaign is off, keeping the wait they had left (none
 * when their email was already due). Someone already out of it keeps what was kept.
 */
export function outOfDueList(record: Doc<"dripEnrollments">, at: number) {
  return {
    nextActionAt: undefined,
    waitLeftMs: record.nextActionAt !== undefined ? Math.max(0, record.nextActionAt - at) : record.waitLeftMs,
  };
}

/**
 * The change that puts a person back in the due list of a campaign that is on: the wait they had left, counted from
 * `at`, or the email's full wait when none was kept (they were added while it was off).
 */
export function backInDueList(campaign: Doc<"dripCampaigns">, record: Doc<"dripEnrollments">, at: number) {
  return {
    nextActionAt:
      record.nextActionAt ?? (record.waitLeftMs !== undefined ? at + record.waitLeftMs : dueAt(campaign, record.currentStep, at)),
    waitLeftMs: undefined,
  };
}

/** A campaign being deleted in batches reads as gone everywhere. */
export const isGone = (campaign: Doc<"dripCampaigns">) => campaign.deletingAt !== undefined;
