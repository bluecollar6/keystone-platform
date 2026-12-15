import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { emailProblem, heldProblem, outOfDueList, pastTheEnd, waitingProblem } from "./lib/campaignEligibility";
import { HOLD_MS, MORNING_HELD_ALERT, morningOf, sendDelay, TEXT_STEP_ALERT, unconfirmedAlert, unconfirmedCount } from "./lib/campaignText";
import { markContacted } from "./lib/lastContacted";
import { incrementUsage } from "./communications";
import { campaignAgent } from "./templates";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { NOT_SENT_BECAUSE } from "./lib/resendSend";
import { unknownMergeFieldsMessage } from "./lib/mergeFields";
import { marketingProblems, type MarketingProblem } from "./lib/marketingReady";
import { SENDING_PROBLEM_LINES } from "./lib/campaignText";
import type { AlertKind, AlertPlace } from "./lib/alertPlace";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How many due enrollments one page holds. Each page is its own action (the next is scheduled when one ends), small
 * enough that sending a page's emails, with retries, stays far inside an action's time limit.
 */
export const DUE_PAGE_SIZE = 50;

/**
 * Taken off a run's morning (morningOf) when the next email is dated from it, so the run that many days later (started
 * at the same cron time, give or take moments) is sure to pick it up.
 */
export const RUN_SLACK_MS = 60 * 60 * 1000;

/** When someone waiting for the next run is due: the morning after this run's, however late this one started. */
const nextMorning = (runStartedAt: number) => morningOf(runStartedAt) - RUN_SLACK_MS + DAY_MS;

/** The mark a drip email's history row carries from just before it is handed to the service until it is recorded. */
export const sendMark = (enrollmentId: string, step: number) => `drip-mark-${enrollmentId}-step-${step}`;

/**
 * A mark younger than this belongs to another run that is sending the email now; an older one was left by a run that
 * stopped between the mark and the record, so whether the email went is not known.
 */
export const MARK_FRESH_MS = 60 * 60 * 1000;

/**
 * When the email service never answered, the same email is tried again with the same key this long after the first
 * try. Resend drops a repeat only while it keeps the key: "Idempotency keys are kept in the system for 24 hours."
 * (https://resend.com/docs/dashboard/emails/idempotency-keys, read 2026-12-09), so nothing is tried again past
 * RETRY_UNTIL_MS, well inside that, and the next morning's run (about 24 hours on) never sends it.
 */
export const RETRY_AFTER_MS = [60 * 60 * 1000, 6 * 60 * 60 * 1000] as const;
export const RETRY_UNTIL_MS = 12 * 60 * 60 * 1000;
/** Once the last retry has had its time: the email is recorded as unconfirmed, and the person moves on. */
export const RETRY_OVER_MS = 7 * 60 * 60 * 1000;

/** A run whose last page began longer ago than this is dead (an action lives 10 minutes at most): another may start. */
export const RUN_DEAD_MS = 15 * 60 * 1000;

/**
 * When this many people in a row get no answer from the email service, the run stops handing emails over: each one
 * more would be another email nobody can be sure of. It goes on an hour later, and again, until 18:00 UTC (a morning
 * email is a morning email no longer); the rest then go with the next morning's run.
 */
export const SILENT_STOP = 3;
export const HELD_UNTIL_MS = 4 * 60 * 60 * 1000;

/**
 * One page of the enrollments that are due, oldest due first. Bounded per read; the run goes through every page, so
 * people waiting on a step (an address that bounced, a campaign that is off) never hold up the ones behind them.
 */
export const getDueEnrollments = internalQuery({
  args: { cursor: v.optional(v.union(v.string(), v.null())), before: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const before = args.before ?? Date.now();
    return await ctx.db
      .query("dripEnrollments")
      .withIndex("by_status_nextActionAt", (q) => q.eq("status", "active").lte("nextActionAt", before))
      .paginate({ numItems: DUE_PAGE_SIZE, cursor: args.cursor ?? null });
  },
});

/**
 * One run at a time. A run's first page takes the marker (refused while another run is alive) and each later page
 * shows the run is still alive; a page whose run was taken over, or has ended, is refused. A run that died (nothing
 * for RUN_DEAD_MS) is taken over by the next one started, so a crash never blocks the mornings after it.
 * `opening`: the first page's stand-in, which takes the marker itself when its page died before it could.
 */
export const claimRun = internalMutation({
  args: { startedAt: v.number(), first: v.boolean(), opening: v.optional(v.boolean()) },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const going = await ctx.db.query("dripRuns").first();
    if (!args.first) {
      if (going?.startedAt === args.startedAt) {
        await ctx.db.patch(going._id, { aliveAt: now });
        return true;
      }
      if (!args.opening) return false;
    }
    if (!going) {
      await ctx.db.insert("dripRuns", { startedAt: args.startedAt, aliveAt: now });
      return true;
    }
    if (now - going.aliveAt < RUN_DEAD_MS) return false;
    await ctx.db.patch(going._id, { startedAt: args.startedAt, aliveAt: now });
    return true;
  },
});

/**
 * A page is done: in one step its stand-in (the page scheduled in case this one died) is called off, and the next
 * page is scheduled or, after the last, the run's marker is cleared.
 *
 * `hold`: the email service has stopped answering. The next page waits HOLD_MS, with the marker kept alive until then
 * so no other run starts; past HELD_UNTIL_MS the run ends instead, and the workspaces it did not get to are told.
 * Either way the people not yet handed over are not touched: they are still due, at the same place.
 */
export const finishPage = internalMutation({
  args: {
    startedAt: v.number(),
    standIn: v.union(v.id("_scheduled_functions"), v.null()),
    next: v.union(v.object({ cursor: v.union(v.string(), v.null()), page: v.number(), silent: v.number() }), v.null()),
    hold: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.standIn) await ctx.scheduler.cancel(args.standIn);
    const going = await ctx.db.query("dripRuns").first();
    const ours = going?.startedAt === args.startedAt ? going : null;
    const goesAt = Date.now() + (args.hold ? HOLD_MS : 0);
    const tooLate = args.hold && goesAt > morningOf(args.startedAt) + HELD_UNTIL_MS;
    if (args.next && !tooLate) {
      await ctx.scheduler.runAt(goesAt, internal.dripProcessorActions.processDueEnrollments, { ...args.next, before: args.startedAt });
      if (args.hold && ours) await ctx.db.patch(ours._id, { aliveAt: goesAt });
      return null;
    }
    if (ours) await ctx.db.delete(ours._id);
    if (tooLate) await ctx.scheduler.runAfter(0, internal.dripProcessor.tellHeld, { startedAt: args.startedAt, cursor: null });
    return null;
  },
});

/**
 * The run gave up for the day: one alert for each workspace with someone still due whose email would have gone (not
 * for people who were waiting anyway). One page of the due list at a time.
 */
export const tellHeld = internalMutation({
  args: { startedAt: v.number(), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const due = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_status_nextActionAt", (q) => q.eq("status", "active").lte("nextActionAt", args.startedAt))
      .paginate({ numItems: DUE_PAGE_SIZE, cursor: args.cursor });
    const told = new Set<string>();
    for (const enrollment of due.page) {
      if (told.has(enrollment.organizationId)) continue;
      const campaign = await ctx.db.get(enrollment.campaignId);
      const org = await ctx.db.get(enrollment.organizationId);
      if (!org || !campaign?.isActive || campaign.organizationId !== org._id) continue;
      if (pastTheEnd(campaign, enrollment) || heldProblem(enrollment)) continue;
      const contact = await ctx.db.get(enrollment.contactId);
      if ((await waitingProblem(ctx, org, campaign.steps[enrollment.currentStep], contact)).problem) continue;
      // Once a run, not once in 24 hours: a second bad morning is news of its own.
      await alertOnceADay(ctx, org._id, MORNING_HELD_ALERT, undefined, args.startedAt);
      told.add(org._id);
    }
    if (!due.isDone) {
      await ctx.scheduler.runAfter(0, internal.dripProcessor.tellHeld, { startedAt: args.startedAt, cursor: due.continueCursor });
    }
    return null;
  },
});

/**
 * Get data needed to process a single enrollment step.
 */
export const getEnrollmentData = internalQuery({
  args: { enrollmentId: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    // Read again at the moment of sending: someone paused, taken out or unsubscribed since the due list was read is
    // never emailed.
    if (!enrollment || enrollment.status !== "active") return null;

    // Everything an email is made from must be the enrollment's own workspace's: a second guard behind the checks
    // made when a campaign is saved, so no workspace's words ever go out under another's name.
    const campaign = await ctx.db.get(enrollment.campaignId);
    if (!campaign || campaign.organizationId !== enrollment.organizationId) return null;

    const contact = await ctx.db.get(enrollment.contactId);
    if (!contact || contact.organizationId !== enrollment.organizationId) return null;
    // A deleted contact is never emailed; restored, they go on where they were.
    if (contact.deletedAt) return null;

    const org = await ctx.db.get(enrollment.organizationId);
    if (!org) return null;

    // Off: nobody is emailed; people in it wait where they are and go on once it is turned back on.
    if (!campaign.isActive) return null;

    // The campaign now ends before this person's place (its emails were changed): they are finished.
    if (pastTheEnd(campaign, enrollment)) return { finished: true as const, step: enrollment.currentStep };
    const step = campaign.steps[enrollment.currentStep];

    // What would stop it: the same one check the campaign's people list shows (campaignEligibility.waitingProblem).
    const { problem, template, unknown } = await waitingProblem(ctx, org, step, contact);
    if (!template) {
      return { refused: "template_not_here" as const, organizationId: enrollment.organizationId, campaignName: campaign.name };
    }

    const agent = await campaignAgent(ctx, org);

    return {
      enrollment,
      campaign,
      contact,
      org,
      step,
      template,
      agent,
      problem,
      unknown,
    };
  },
});

/**
 * Advance an enrollment from `step` to the next one, or mark it as completed. Nothing when it is no longer there.
 */
export const advanceEnrollment = internalMutation({
  args: { enrollmentId: v.id("dripEnrollments"), step: v.number(), runStartedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await advance(ctx, args.enrollmentId, args.step, args.runStartedAt);
    return null;
  },
});

/**
 * Move a person on from `step` to their next email, or finish them. The next email is dated from the run's morning
 * (less a little slack), so a wait of N days goes exactly N mornings later, however late this run started.
 *
 * Someone paused while their email was going is moved on too, still paused: otherwise they would get the same email
 * again when they are let go on. Someone taken out or unsubscribed meanwhile, or already moved on, is left as is.
 */
async function advance(ctx: MutationCtx, enrollmentId: Id<"dripEnrollments">, step: number, runStartedAt: number) {
  const enrollment = await ctx.db.get(enrollmentId);
  if (!enrollment || enrollment.currentStep !== step) return;
  if (enrollment.status !== "active" && enrollment.status !== "paused") return;

  const campaign = await ctx.db.get(enrollment.campaignId);
  if (!campaign) return;

  const nextStep = step + 1;
  const done = { currentStep: nextStep, failedSends: undefined, retrying: undefined, held: undefined };
  if (nextStep >= campaign.steps.length) {
    await ctx.db.patch(enrollmentId, {
      ...done,
      status: "completed",
      endedAs: "finished",
      nextActionAt: undefined,
      waitLeftMs: undefined,
    });
    return;
  }
  const due = morningOf(runStartedAt) - RUN_SLACK_MS + sendDelay(campaign.steps[nextStep].delayDays, nextStep) * DAY_MS;
  await ctx.db.patch(enrollmentId, {
    ...done,
    // A campaign turned off meanwhile keeps them out of the due list until it is turned back on, with the next
    // email's wait (never what was left of the wait for the email that has just gone).
    ...(campaign.isActive
      ? { nextActionAt: due, waitLeftMs: undefined }
      : { nextActionAt: undefined, waitLeftMs: Math.max(0, due - Date.now()) }),
  });
}

/**
 * A person whose email could not go this run (no address, an address that bounced or reads stopped, a text step, a
 * template that is not here, sending not set up, refused) waits until the next run, so waiting people never pile up
 * at the front of the due list. In a campaign that is off, they leave the due list until it is turned on. `held` is
 * what only the send could find out, for their row: "too_long", "kept" (recordFailedSend wrote it), or nothing.
 */
export const waitForNextRun = internalMutation({
  args: {
    enrollmentId: v.id("dripEnrollments"),
    runStartedAt: v.number(),
    held: v.optional(v.union(v.literal("too_long"), v.literal("kept"))),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!enrollment || enrollment.status !== "active") return null;
    const campaign = await ctx.db.get(enrollment.campaignId);
    if (!campaign || !campaign.isActive) {
      await ctx.db.patch(args.enrollmentId, outOfDueList(enrollment, args.runStartedAt));
      return null;
    }
    // Given a later date meanwhile: no longer this run's to move.
    if (enrollment.nextActionAt !== undefined && enrollment.nextActionAt > args.runStartedAt) return null;
    await ctx.db.patch(args.enrollmentId, {
      nextActionAt: nextMorning(args.runStartedAt),
      ...(args.held === "kept"
        ? {}
        : { held: args.held === "too_long" ? { step: enrollment.currentStep, why: "too_long" as const } : undefined }),
    });
    return null;
  },
});

/**
 * The last gate, read in the same step that lets an email go (a first try or a retry): the person is still running
 * and at this step, the campaign is on, and the contact can still get campaign emails at the address it goes to.
 */
async function mayStillGo(ctx: MutationCtx, enrollment: Doc<"dripEnrollments">, step: number, toEmail: string | undefined): Promise<boolean> {
  if (enrollment.status !== "active" || enrollment.currentStep !== step) return false;
  const campaign = await ctx.db.get(enrollment.campaignId);
  if (!campaign?.isActive || campaign.organizationId !== enrollment.organizationId) return false;
  const contact = await ctx.db.get(enrollment.contactId);
  if (!contact || contact.organizationId !== enrollment.organizationId || contact.deletedAt) return false;
  if (contact.primaryEmail?.trim().toLowerCase() !== toEmail?.trim().toLowerCase()) return false;
  return (await emailProblem(ctx, enrollment.organizationId, contact)) === null;
}

/**
 * Just before a drip email is handed to the service: the last gate, then its history row is written as queued,
 * carrying the mark for this person and step ("go"). It does not go when:
 * - "in_hand": the mark is there and fresh (another run is sending it now), the email is being tried again, or the
 *   person has moved on. They are left exactly as they are.
 * - "unconfirmed": an earlier run stopped between the mark and the record. Nobody knows whether the email went, so
 *   it is recorded as that (never as sent), not sent again, and they move on.
 * - "not_now": they are no longer due in this run, or the last gate says no. They wait. (Being due is asked here and
 *   not in the gate: a retry's person is dated the next morning on purpose.)
 */
export const startDripSend = internalMutation({
  args: {
    enrollmentId: v.id("dripEnrollments"),
    step: v.number(),
    subject: v.string(),
    body: v.string(),
    toEmail: v.string(),
    runStartedAt: v.number(),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ is: "go"; rowId: Id<"communications"> } | { is: "in_hand" | "unconfirmed" | "not_now" }> => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!enrollment || enrollment.status !== "active" || enrollment.currentStep !== args.step) return { is: "in_hand" };
    // Not due in this run any more: another page got to them since the due list was read (a stand-in whose page was
    // alive after all, or a run taken over while it lived). Without this they would get their next email today too.
    if (enrollment.nextActionAt === undefined || enrollment.nextActionAt > args.runStartedAt) return { is: "not_now" };
    const mark = sendMark(args.enrollmentId, args.step);
    const earlier = await ctx.db
      .query("communications")
      .withIndex("by_externalId", (q) => q.eq("externalId", mark))
      .first();
    const now = Date.now();
    if (earlier) {
      const open = enrollment.retrying?.step === args.step ? RETRY_UNTIL_MS : MARK_FRESH_MS;
      if (now - earlier.createdAt < open) return { is: "in_hand" };
      await settleUnconfirmed(ctx, { ...args, rowId: earlier._id });
      return { is: "unconfirmed" };
    }
    if (!(await mayStillGo(ctx, enrollment, args.step, args.toEmail))) return { is: "not_now" };
    const rowId = await ctx.db.insert("communications", {
      organizationId: enrollment.organizationId,
      contactId: enrollment.contactId,
      channel: "email",
      direction: "outbound",
      subject: args.subject,
      body: args.body,
      status: "queued",
      externalId: mark,
      toEmail: args.toEmail.trim().toLowerCase(),
      createdAt: now,
    });
    return { is: "go", rowId };
  },
});

/**
 * The service took the email: in one step the history row is recorded as sent (the service's id replaces the mark, so
 * bounces find it), the send is counted, and the person moves on from that step. Nothing can come between, so a sent
 * email is never left unrecorded and sent again. A retry's answer that came after the email was recorded as
 * unconfirmed still corrects the row.
 */
export const finishDripSend = internalMutation({
  args: {
    rowId: v.id("communications"),
    enrollmentId: v.id("dripEnrollments"),
    step: v.number(),
    externalId: v.optional(v.string()),
    runStartedAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.rowId);
    if (row && (row.status === "queued" || row.status === "unconfirmed")) {
      const at = Date.now();
      await ctx.db.patch(args.rowId, { status: "sent", externalId: args.externalId, createdAt: at });
      await markContacted(ctx, row.organizationId, row.contactId, at);
      await incrementUsage(ctx.db, row.organizationId, "email");
      const enrollment = await ctx.db.get(args.enrollmentId);
      if (enrollment) {
        const left = (enrollment.unconfirmedSteps ?? []).filter((step) => step !== args.step);
        await ctx.db.patch(enrollment._id, {
          unconfirmedSteps: left.length ? left : undefined,
          // Here and not only in advance, which leaves someone taken out meanwhile as they are.
          ...(enrollment.retrying?.rowId === args.rowId ? { retrying: undefined } : {}),
        });
      }
    }
    await advance(ctx, args.enrollmentId, args.step, args.runStartedAt);
    return null;
  },
});

/**
 * The service said no: the email did not go. Its history row is recorded as failed (no longer a mark, so a later try
 * may send), or, when sending is not set up at all (`discard`), deleted: one such row per person per day would say
 * nothing that the person's row in the campaign does not.
 */
export const failDripSend = internalMutation({
  args: { rowId: v.id("communications"), discard: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.rowId);
    if (!row || row.status !== "queued") return null;
    if (args.discard) await ctx.db.delete(args.rowId);
    else await ctx.db.patch(args.rowId, { status: "failed", externalId: undefined });
    return null;
  },
});

/** The email exactly as it was handed over. A retry must be the same to the letter, or the key does not cover it. */
const preparedEmail = v.object({
  from: v.string(),
  to: v.array(v.string()),
  subject: v.string(),
  html: v.string(),
  headers: v.record(v.string(), v.string()),
});

/**
 * The service never answered, so the email may have gone. The mark stays (no run sends it), the person keeps their
 * place, and the same email is scheduled to be tried again with the same key (RETRY_AFTER_MS after the first try);
 * once those have had their time it is recorded as unconfirmed. The prepared email is never in our own tables: it is
 * kept in the scheduled tries' arguments, until Convex clears those, about 7 days after each has run.
 */
export const holdForRetry = internalMutation({
  args: {
    enrollmentId: v.id("dripEnrollments"),
    step: v.number(),
    rowId: v.id("communications"),
    runStartedAt: v.number(),
    idempotencyKey: v.string(),
    email: preparedEmail,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { enrollmentId, step, rowId, runStartedAt } = args;
    const row = await ctx.db.get(rowId);
    if (!row) return null;
    const since = row.createdAt;
    const enrollment = await ctx.db.get(enrollmentId);
    if (enrollment?.currentStep === step) {
      await ctx.db.patch(enrollmentId, {
        retrying: { step, since, rowId },
        held: undefined,
        ...(enrollment.nextActionAt !== undefined ? { nextActionAt: nextMorning(runStartedAt) } : {}),
      });
    }
    for (const after of RETRY_AFTER_MS) {
      await ctx.scheduler.runAt(since + after, internal.dripProcessorActions.retryDripSend, args);
    }
    await ctx.scheduler.runAt(since + RETRY_OVER_MS, internal.dripProcessor.endRetry, { enrollmentId, step, rowId, runStartedAt });
    return null;
  },
});

/**
 * Whether a retry may hand its email over: the email is still without an answer, the key is still good, and the last
 * gate still lets it go. When the gate says no (turned off, paused, taken out, unsubscribed, another address), the
 * retries stop there and the email is recorded as unconfirmed.
 */
export const mayRetry = internalMutation({
  args: { enrollmentId: v.id("dripEnrollments"), step: v.number(), rowId: v.id("communications"), runStartedAt: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.rowId);
    if (!row || row.status !== "queued") return false;
    const enrollment = await ctx.db.get(args.enrollmentId);
    const inTime = Date.now() - row.createdAt < RETRY_UNTIL_MS;
    if (inTime && enrollment && (await mayStillGo(ctx, enrollment, args.step, row.toEmail))) return true;
    await settleUnconfirmed(ctx, args);
    return false;
  },
});

/** The retries are over (or cannot help): an email still without an answer is recorded as unconfirmed. */
export const endRetry = internalMutation({
  args: { enrollmentId: v.id("dripEnrollments"), step: v.number(), rowId: v.id("communications"), runStartedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await settleUnconfirmed(ctx, args);
    return null;
  },
});

/**
 * A record is being closed (taken out, unsubscribed, finished early): the daily run will not come to it again, so an
 * email left marked by a run that died is settled from here, as unconfirmed, once it can no longer be going out this
 * minute. Not sooner: its answer, or its refusal, may still be on the way, and then there is nothing to settle.
 * Nothing for an email being tried again: a try may be on its way this second, and the next one, or the end of the
 * tries (holdForRetry schedules both), settles it.
 */
export async function settleAfterClosing(ctx: MutationCtx, record: Doc<"dripEnrollments">) {
  const step = record.currentStep;
  const row = await ctx.db
    .query("communications")
    .withIndex("by_externalId", (q) => q.eq("externalId", sendMark(record._id, step)))
    .first();
  if (!row || record.retrying?.rowId === row._id) return;
  await ctx.scheduler.runAt(Math.max(Date.now(), row.createdAt + MARK_FRESH_MS), internal.dripProcessor.endRetry, {
    enrollmentId: record._id, step, rowId: row._id, runStartedAt: row.createdAt,
  });
}

/**
 * Nobody will ever know whether this email went: its history row says so (never sent: not counted, and "Last
 * contacted" does not move), it is never sent again, the person moves on (a missing email beats two), and the agent
 * is told, also when the campaign was deleted meanwhile (their record in it goes first). Nothing when its answer has
 * come meanwhile.
 */
async function settleUnconfirmed(
  ctx: MutationCtx,
  args: { enrollmentId: Id<"dripEnrollments">; step: number; rowId: Id<"communications">; runStartedAt: number },
) {
  const row = await ctx.db.get(args.rowId);
  if (!row || row.status !== "queued") return;
  await ctx.db.patch(args.rowId, { status: "unconfirmed", externalId: undefined });
  const enrollment = await ctx.db.get(args.enrollmentId);
  if (enrollment) {
    await ctx.db.patch(args.enrollmentId, {
      retrying: undefined,
      unconfirmedSteps: [...new Set([...(enrollment.unconfirmedSteps ?? []), args.step])],
    });
    await advance(ctx, args.enrollmentId, args.step, args.runStartedAt);
  }
  const campaign = enrollment && (await ctx.db.get(enrollment.campaignId));
  const contact = await ctx.db.get(row.contactId);
  await alertUnconfirmed(ctx, row.organizationId, campaign?.name ?? null, {
    contactId: row.contactId, name: contact?.primaryName ?? "a contact", email: args.step + 1,
  });
}

/**
 * The agent is told once a day per campaign that emails could not be confirmed: the first names the person, and more
 * that day raise the count in the same notification (unread again). `campaignName` is null for one deleted since.
 */
async function alertUnconfirmed(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  campaignName: string | null,
  person: { contactId: Id<"contacts">; name: string; email: number },
) {
  const since = Date.now() - DAY_MS;
  for await (const alert of ctx.db
    .query("alerts")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .order("desc")) {
    if (alert.createdAt < since) break;
    const count = alert.type === "system" ? unconfirmedCount(campaignName, alert.message) : null;
    if (count === null) continue;
    await ctx.db.patch(alert._id, { message: unconfirmedAlert(campaignName, count + 1, person), contactId: undefined, isRead: false });
    return;
  }
  await ctx.db.insert("alerts", {
    organizationId,
    contactId: person.contactId,
    type: "system",
    message: unconfirmedAlert(campaignName, 1, person),
    isRead: false,
    createdAt: Date.now(),
  });
}

/** People reached a text-message step (old data): the agent is told once a day per campaign. */
export const alertTextStep = internalMutation({
  args: { organizationId: v.id("organizations"), campaignName: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await alertOnceADay(ctx, args.organizationId, TEXT_STEP_ALERT(args.campaignName), undefined, undefined, { place: "campaigns" });
    return null;
  },
});

/** A step's email is tried on this many daily runs before the drip stops for that contact. */
export const MAX_DRIP_SEND_ATTEMPTS = 3;

/**
 * A step's email did not go: the service answered, and said no. (No answer at
 * all is holdForRetry's.) The enrollment stays on that step in every case, so
 * the next daily run tries it again; why is kept for their row (`held`).
 *
 * - Busy service: nothing more; it is nobody's fault.
 * - Sending not set up (our key or domain): not the contact's fault either, so
 *   it does not count against them; the agent gets one alert a day, not one
 *   per contact.
 * - Refused (most likely the address): counts. After MAX_DRIP_SEND_ATTEMPTS
 *   refusals in a row the drip is paused for this contact and the agent is
 *   told why.
 */
export const recordFailedSend = internalMutation({
  args: {
    enrollmentId: v.id("dripEnrollments"),
    step: v.number(),
    kind: v.union(v.literal("busy"), v.literal("not_set_up"), v.literal("refused")),
  },
  handler: async (ctx, args): Promise<{ outcome: "skipped" | "retry" | "counted" | "paused" }> => {
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!enrollment || enrollment.status !== "active" || enrollment.currentStep !== args.step) return { outcome: "skipped" };
    const held = { step: args.step, why: args.kind };

    if (args.kind !== "refused") {
      await ctx.db.patch(args.enrollmentId, { held });
      if (args.kind === "not_set_up") await alertSendingNotSetUp(ctx, enrollment.organizationId);
      return { outcome: "retry" };
    }

    const failedSends = (enrollment.failedSends ?? 0) + 1;
    if (failedSends < MAX_DRIP_SEND_ATTEMPTS) {
      await ctx.db.patch(args.enrollmentId, { failedSends, held });
      return { outcome: "counted" };
    }

    // Paused with the count cleared, so resuming gives the step a fresh set of tries.
    await ctx.db.patch(args.enrollmentId, { status: "paused", failedSends: undefined, held });

    const contact = await ctx.db.get(enrollment.contactId);
    const campaign = await ctx.db.get(enrollment.campaignId);
    const who = contact?.primaryName ?? "a contact";
    const which = campaign ? `"${campaign.name}"` : "their campaign";
    // Only a refusal gets here, and the address is its likely cause. In the campaign screen's words ("Paused", "Resume"),
    // with a button to Campaigns, where they are resumed, as well as to the contact.
    await ctx.db.insert("alerts", {
      organizationId: enrollment.organizationId,
      contactId: enrollment.contactId,
      type: "system",
      message: `The follow-up email to ${who} could not be sent after ${MAX_DRIP_SEND_ATTEMPTS} tries because ${NOT_SENT_BECAUSE[args.kind]}, so they are paused in ${which}. Check the email address on their contact page, then open the campaign and press Resume beside their name.`,
      isRead: false,
      place: "campaigns",
      createdAt: Date.now(),
    });
    return { outcome: "paused" };
  },
});

/**
 * A drip step was not sent because its template uses a {{field}} that cannot
 * be filled in. The enrollment is left as it is (it waits on this step), and
 * the agent is told once per template, not on every daily run or per contact.
 */
export const alertUnknownMergeFields = internalMutation({
  args: { templateId: v.id("emailTemplates"), unknown: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) return null;
    const message = `Campaign emails that use the template "${template.name}" are waiting and have not been sent. ${unknownMergeFieldsMessage(args.unknown)}`;
    // Once per template: the same alert among this workspace's recent ones of its kind means the agent has been told.
    // Only its kind is read, so a busy day of website forms and replies cannot push it out of sight.
    const recent = await ctx.db
      .query("alerts")
      .withIndex("by_organizationId_and_type", (q) => q.eq("organizationId", template.organizationId).eq("type", "system"))
      .order("desc")
      .take(500);
    if (recent.some((alert) => alert.message === message)) return null;
    await ctx.db.insert("alerts", {
      organizationId: template.organizationId,
      type: "system",
      message,
      isRead: false,
      place: "templates",
      createdAt: Date.now(),
    });
    return null;
  },
});

/**
 * The notice that follow-up emails are waiting, telling the whole truth as the Campaigns screen does: every thing that
 * stops them, in the same lines (SENDING_PROBLEM_LINES), the agent's own part first and what is ours after it.
 */
export function sendingWaitsAlert(problems: MarketingProblem[]): string {
  const yours = problems.filter((problem) => SENDING_PROBLEM_LINES[problem].yours);
  const ours = problems.filter((problem) => !SENDING_PROBLEM_LINES[problem].yours);
  return ["Follow-up emails are waiting and have not been sent.", ...[...yours, ...ours].map((problem) => SENDING_PROBLEM_LINES[problem].text)].join(" ");
}

/**
 * Follow-up emails wait for the mailing address, the email service or the product's web address: one notice saying
 * all of what stops them, once a day. Only which notice is written is decided here; who waits is the job's, unchanged.
 * With the mailing address among them it carries its button to Settings, and goes out of sight once the address is
 * saved (alerts.list).
 */
export const alertSendingWaits = internalMutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await writeSendingWaits(ctx, args.organizationId);
    return null;
  },
});

/** The same notice, by its old name (a walk's seeding line calls it). */
export const alertMailingAddressMissing = internalMutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await writeSendingWaits(ctx, args.organizationId);
    return null;
  },
});

async function writeSendingWaits(ctx: MutationCtx, organizationId: Id<"organizations">) {
  const org = await ctx.db.get(organizationId);
  if (!org) return;
  const problems = marketingProblems(org);
  // Put right since the job looked: nothing to say.
  if (problems.length === 0) return;
  const theirs = problems.includes("no_mailing_address");
  await alertOnceADay(
    ctx,
    organizationId,
    sendingWaitsAlert(problems),
    undefined,
    undefined,
    theirs ? { kind: "mailing_address", place: "mailing_address" } : {},
  );
}

/**
 * A system alert for the agent, unless the same one was raised in this workspace in the last day: the agent is
 * told once a day, not on every run or for every contact. `since` looks back to another moment instead of a day.
 * `fields`: the screen it names (its button) and whether it goes out of sight once fixed (lib/alertPlace).
 */
export async function alertOnceADay(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  message: string,
  contactId?: Id<"contacts">,
  since = Date.now() - DAY_MS,
  fields: { kind?: AlertKind; place?: AlertPlace } = {},
): Promise<void> {
  for await (const alert of ctx.db
    .query("alerts")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .order("desc")) {
    if (alert._creationTime < since) break;
    if (alert.type === "system" && alert.message === message) return;
  }
  await ctx.db.insert("alerts", { organizationId, contactId, type: "system", message, isRead: false, ...fields, createdAt: Date.now() });
}

/** The alert when a campaign step's template is not in the workspace (deleted, or never this workspace's). */
export function stepTemplateMissingAlert(campaignName: string): string {
  return `Emails in the campaign "${campaignName}" are waiting and have not been sent: one of its steps uses a template that is not in this workspace (it may have been deleted). Choose another template for that step.`;
}

/** A step's template is not the workspace's: nothing is sent, and the agent is told once a day per campaign. */
export const alertStepTemplateMissing = internalMutation({
  args: { organizationId: v.id("organizations"), campaignName: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await alertOnceADay(ctx, args.organizationId, stepTemplateMissingAlert(args.campaignName), undefined, undefined, { place: "campaigns" });
    return null;
  },
});

/** The alert when a follow-up email is too long for Gmail to show whole. */
export function dripTooLongAlert(templateName: string): string {
  return `Follow-up emails that use the template "${templateName}" are waiting and have not been sent: the email is too long for Gmail to show whole, so its unsubscribe link could be cut off. Shorten the template.`;
}

/** A follow-up email step was too long to send: it waits, and the agent is told once a day per template. */
export const alertDripTooLong = internalMutation({
  args: { templateId: v.id("emailTemplates") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) return null;
    await alertOnceADay(ctx, template.organizationId, dripTooLongAlert(template.name), undefined, undefined, { place: "templates" });
    return null;
  },
});

export const EMAIL_NOT_SET_UP_ALERT =`Follow-up emails are waiting because ${NOT_SENT_BECAUSE.not_set_up}. They have not gone out, and will be tried again each day.`;

/** One "sending is not set up" alert per organization per day, however many contacts are waiting. */
async function alertSendingNotSetUp(ctx: MutationCtx, organizationId: Id<"organizations">) {
  const since = Date.now() - DAY_MS;
  for await (const alert of ctx.db
    .query("alerts")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .order("desc")) {
    if (alert._creationTime < since) break;
    if (alert.type === "system" && alert.message === EMAIL_NOT_SET_UP_ALERT) return;
  }
  await ctx.db.insert("alerts", {
    organizationId,
    type: "system",
    message: EMAIL_NOT_SET_UP_ALERT,
    isRead: false,
    createdAt: Date.now(),
  });
}

/**
 * Mark an enrollment as unsubscribed.
 */
export const markUnsubscribed = internalMutation({
  args: { enrollmentId: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const record = await ctx.db.get(args.enrollmentId);
    if (!record) return;
    await ctx.db.patch(args.enrollmentId, {
      status: "unsubscribed",
      nextActionAt: undefined,
      waitLeftMs: undefined,
      held: undefined,
    });
    await settleAfterClosing(ctx, record);
  },
});
