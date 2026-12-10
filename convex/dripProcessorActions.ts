"use node";

import { v } from "convex/values";
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
// Cast to any until `npx convex dev` regenerates types for this new module
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;
import { mergeFields, substituteVariables } from "./templates";
import { isTransientResendError, sendFailureKind, sendWithRetry, type ResendError } from "./lib/resendSend";
import { logger } from "./lib/logger";
import { MAX_EMAIL_BYTES, prepareMarketingEmail, tooLongForGmail } from "./lib/marketingEmail";
import { linkKeysFromEnv } from "./lib/unsubscribeToken";
import { headerName } from "./communications";
import { senderAddress } from "./lib/marketingReady";
import { SILENT_STOP } from "./dripProcessor";

/** The most pages (of DUE_PAGE_SIZE) one daily run chains: 50,000 people at 50 a page. */
const MAX_DUE_PAGES = 1000;

/** One try at the email service is given up after this long without an answer. */
export const SEND_TIMEOUT_MS = 30 * 1000;
/**
 * A page starts nobody new after this long, and the next page takes over the rest: one person's three tries can take
 * a minute and a half when the service hangs, and an action is stopped at 10 minutes.
 */
export const PAGE_TIME_MS = 6 * 60 * 1000;
/** Past an action's 10 minutes, a page that has not finished is dead and its stand-in goes. */
export const PAGE_DEAD_MS = 11 * 60 * 1000;

/**
 * What became of one person this run. "too_long" waits too; "retrying", "unconfirmed" and "in_hand" have had their
 * place settled already and are left alone.
 */
type Outcome = "sent" | "ended" | "waiting" | "too_long" | "failed" | "retrying" | "unconfirmed" | "in_hand" | "error";

/**
 * The daily send, one page of due people per action. Called by the daily cron with no arguments; when the page is
 * done, the next page is scheduled as its own action with the same run start, so no action comes near the time limit
 * between an email being handed over and the person being moved on.
 *
 * Only one run goes at a time (claimRun). Before a page does anything, a stand-in is scheduled for when the page
 * would be dead: the same page once more (those it got through have left the due list), then the one after. A
 * page that finishes calls it off. So one dead page never silently ends the morning for everyone behind it.
 *
 * When SILENT_STOP people in a row get no answer from the email service, the page stops there and the run goes on an
 * hour later (finishPage). The count is carried over: one more without an answer then stops it again, and any answer
 * starts it afresh.
 */
export const processDueEnrollments = internalAction({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    before: v.optional(v.number()),
    page: v.optional(v.number()),
    /** This page is standing in for one that died. */
    again: v.optional(v.boolean()),
    /** How many people in a row, up to this page, got no answer from the email service. */
    silent: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    // Due as of the start of the run; every page of the run uses it.
    const before = args.before ?? Date.now();
    const page = args.page ?? 0;
    const cursor = args.cursor ?? null;
    const standInFor = (place: { cursor: string | null; page: number; again?: boolean }): Promise<string> =>
      ctx.scheduler.runAfter(PAGE_DEAD_MS, internal.dripProcessorActions.processDueEnrollments, { ...place, before, silent: args.silent ?? 0 });
    // Before anything else, so a page that dies at any point has one. (A page that is itself a stand-in is not done a
    // third time: its stand-in is the page after it, known once the due list is read.)
    let standIn: string | null = args.again ? null : await standInFor({ cursor, page, again: true });
    const mine: boolean = await ctx.runMutation(internal.dripProcessor.claimRun, {
      startedAt: before,
      first: args.before === undefined,
      opening: args.again === true && page === 0,
    });
    if (!mine) {
      logger.warn(`Drip processor page ${page} did not run: another run is going, or this one is over`);
      if (standIn) await ctx.scheduler.cancel(standIn as Id<"_scheduled_functions">);
      return null;
    }
    if (args.again) logger.error(`Drip processor page ${page} is run again: it stopped before it was done`);
    const due: { page: Array<{ _id: string; campaignId: string }>; isDone: boolean; continueCursor: string } =
      await ctx.runQuery(internal.dripProcessor.getDueEnrollments, { cursor, before });
    const after = due.isDone ? null : { cursor: due.continueCursor, page: page + 1 };
    if (args.again && after) standIn = await standInFor(after);

    const started = Date.now();
    let silent = args.silent ?? 0;
    let hold = false;
    let done = 0;
    const tally: Partial<Record<Outcome, number>> = {};
    for (const enrollment of due.page) {
      if (hold || Date.now() - started > PAGE_TIME_MS) break;
      let outcome: Outcome;
      try {
        outcome = await processOne(ctx, enrollment._id, before);
      } catch (err) {
        logger.error(`Error processing enrollment ${enrollment._id}`, { err: String(err) });
        outcome = "error";
      }
      // Not sent and not finished: they wait for the next run (or, in a campaign that is off, leave the due list),
      // so waiting people never pile up at the front of it and nobody is tried twice in one morning.
      if (outcome === "waiting" || outcome === "too_long" || outcome === "failed" || outcome === "error") {
        try {
          await ctx.runMutation(internal.dripProcessor.waitForNextRun, {
            enrollmentId: enrollment._id,
            runStartedAt: before,
            ...(outcome === "waiting" ? {} : { held: outcome === "too_long" ? "too_long" : "kept" }),
          });
        } catch (err) {
          logger.error(`Enrollment ${enrollment._id} could not be moved to the next run`, { err: String(err) });
        }
      }
      tally[outcome] = (tally[outcome] ?? 0) + 1;
      done++;
      // People it handed nothing over for (waiting, ended) say nothing about the service, either way.
      if (outcome === "retrying") {
        silent++;
        hold = silent >= SILENT_STOP;
      } else if (outcome === "sent" || outcome === "failed") {
        silent = 0;
      }
    }
    logger.info(`Drip processor page ${page}: ${Object.entries(tally).map(([outcome, n]) => `${n} ${outcome}`).join(", ") || "nobody due"}`);

    // Stopped part-way (out of time, or no answers): the same place again, where those already done no longer are.
    let next = done < due.page.length ? { cursor, page: page + 1 } : after;
    if (next && next.page >= MAX_DUE_PAGES) {
      logger.warn(`Drip processor stopped after ${MAX_DUE_PAGES} pages; the rest go on the next run`);
      next = null;
    }
    if (hold && next) logger.error(`Drip processor page ${page} stopped: ${silent} people in a row got no answer from the email service`);
    await ctx.runMutation(internal.dripProcessor.finishPage, {
      startedAt: before,
      standIn,
      next: next && { ...next, silent },
      hold: hold && next !== null,
    });
    return null;
  },
});

type PreparedEmail = { from: string; to: string[]; cc?: string[]; replyTo?: string; subject: string; html: string; headers: Record<string, string> };
/**
 * What the email service made of one email:
 * - "sent": it took it.
 * - "no_answer": no try was answered with a yes, and at least one was not answered at all (dropped, timed out, the
 *   service down, or the first request still being worked on), so it may have gone.
 * - "key_used": it already has an email under this key with other content. One went, or is going; trying again
 *   cannot help.
 * - "failed": it answered every time, and said no. Nothing went.
 */
type HandedOver =
  | { is: "sent"; externalId?: string }
  | { is: "no_answer"; message: string }
  | { is: "key_used"; message: string }
  | { is: "failed"; kind: "busy" | "not_set_up" | "refused"; message: string };

/**
 * Hand one email to the service (three tries, all with the same key, each given SEND_TIMEOUT_MS). Any try without an
 * answer makes a later "no" worthless: a 429 or a bad key says nothing about the request before it, and Resend
 * answers a 409 to a repeat of one it has ("concurrent_idempotent_requests" while it works on it,
 * "invalid_idempotent_request" when the content differs: https://resend.com/docs/api-reference/errors).
 */
export async function handOver(apiKey: string, idempotencyKey: string, email: PreparedEmail): Promise<HandedOver> {
  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);
  let unanswered = false;
  const result = await sendWithRetry<{ data: { id: string } | null; error: ResendError | null }>(idempotencyKey, async (requestOptions) => {
    const gaveUp = new AbortController();
    const timer = setTimeout(() => gaveUp.abort(), SEND_TIMEOUT_MS);
    try {
      const answer = await resend.emails.send(email, { ...requestOptions, signal: gaveUp.signal });
      if (answer.error && isTransientResendError(answer.error) && answer.error.statusCode !== 429) unanswered = true;
      return answer;
    } catch (err) {
      unanswered = true;
      return { data: null, error: { name: "no_answer", message: String(err), statusCode: null } };
    } finally {
      clearTimeout(timer);
    }
  });
  if (!result.error) return { is: "sent", externalId: result.data?.id };
  const { name, message, statusCode } = result.error;
  if (name === "invalid_idempotent_request") return { is: "key_used", message };
  const kind = sendFailureKind(result.error);
  if (unanswered || statusCode === 409 || kind === "unreachable") return { is: "no_answer", message };
  return { is: "failed", kind, message };
}

/**
 * One more try of an email the service never answered for: the very same email and key, only while the last gate
 * still lets it go. A yes finishes it as any send; a key used for other content ends it as unconfirmed; anything else
 * leaves it for the next try or for endRetry.
 */
export const retryDripSend = internalAction({
  args: {
    enrollmentId: v.id("dripEnrollments"),
    step: v.number(),
    rowId: v.id("communications"),
    runStartedAt: v.number(),
    idempotencyKey: v.string(),
    email: v.object({
      from: v.string(),
      to: v.array(v.string()),
      subject: v.string(),
      html: v.string(),
      headers: v.record(v.string(), v.string()),
    }),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { enrollmentId, step, rowId, runStartedAt } = args;
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return null;
    const go: boolean = await ctx.runMutation(internal.dripProcessor.mayRetry, { enrollmentId, step, rowId, runStartedAt });
    if (!go) return null;
    const answer = await handOver(apiKey, args.idempotencyKey, args.email);
    if (answer.is === "sent") {
      await ctx.runMutation(internal.dripProcessor.finishDripSend, { rowId, enrollmentId, step, externalId: answer.externalId, runStartedAt });
    } else if (answer.is === "key_used") {
      await ctx.runMutation(internal.dripProcessor.endRetry, { enrollmentId, step, rowId, runStartedAt });
    } else {
      logger.warn(`Drip email for enrollment ${enrollmentId} step ${step} was tried again and still has no answer`, { error: answer.message });
    }
    return null;
  },
});

/** One person's due email: sent, or why not. */
async function processOne(ctx: ActionCtx, enrollmentId: string, before: number): Promise<Outcome> {
  const data = await ctx.runQuery(internal.dripProcessor.getEnrollmentData, { enrollmentId });

  // No longer running, the campaign is off, or the contact is gone: nothing is sent.
  if (!data) return "waiting";
  // The campaign now ends before this person's place: they are finished.
  if ("finished" in data) {
    await ctx.runMutation(internal.dripProcessor.advanceEnrollment, { enrollmentId, step: data.step, runStartedAt: before });
    return "ended";
  }
  // The step's template is not this workspace's (or is gone): never sent; it waits, and the agent is told once a day
  // per campaign.
  if ("refused" in data) {
    logger.warn(`Drip step for enrollment ${enrollmentId} was not sent: its template is not in the enrollment's workspace`);
    await ctx.runMutation(internal.dripProcessor.alertStepTemplateMissing, {
      organizationId: data.organizationId,
      campaignName: data.campaignName,
    });
    return "waiting";
  }

  // The shared check (campaignEligibility.waitingProblem), the same one the campaign's people list shows: any problem
  // and nothing is sent. First the person's own:
  // - Unsubscribed: their time in the campaign ends.
  // - An address that reads stopped (a backstop to the flag): the contact is recorded as stopped (the flag and the
  //   address's record disagreed); the enrollment ends only if the contact reads unsubscribed after that, and
  //   otherwise waits.
  // - A hard-bounced address waits until it is changed or cleared; the agent is told once per contact and address.
  // - No address waits until one is added (the campaign's people list says so).
  if (data.problem === "unsubscribed") {
    await ctx.runMutation(internal.dripProcessor.markUnsubscribed, { enrollmentId });
    return "ended";
  }
  if (data.problem === "stopped") {
    logger.warn(`Drip email for contact ${data.contact._id} not sent: its address reads stopped but the contact was not marked unsubscribed`);
    const unsubscribed: string[] = await ctx.runMutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: [data.contact._id], send: "drip" });
    if (unsubscribed.includes(data.contact._id)) {
      await ctx.runMutation(internal.dripProcessor.markUnsubscribed, { enrollmentId });
      return "ended";
    }
    return "waiting";
  }
  if (data.problem === "bounced" && data.contact.primaryEmail) {
    await ctx.runMutation(internal.emailBounces.alertDripWaiting, { contactId: data.contact._id, address: data.contact.primaryEmail });
    return "waiting";
  }
  // Then the email's and the workspace's:
  // - A text-message step (campaigns are email only; older ones may still have one): never sent, never counted as
  //   done. The agent is told once a day per campaign.
  // - A {{field}} nothing can fill: the agent is told once per template.
  // - Never sent without its unsubscribe link, the email service and the workspace's mailing address. A missing
  //   address is the agent's to fill in, and a missing email service stops every follow-up, so each is one alert a
  //   day; a missing link is set up on the server, so it goes to the server log and the readiness check.
  const keys = await linkKeysFromEnv();
  const apiKey = process.env.RESEND_API_KEY;
  if (data.problem || !data.contact.primaryEmail || !keys || !apiKey) {
    if (data.problem === "text_step") {
      await ctx.runMutation(internal.dripProcessor.alertTextStep, { organizationId: data.org._id, campaignName: data.campaign.name });
    } else if (data.problem === "cannot_fill") {
      await ctx.runMutation(internal.dripProcessor.alertUnknownMergeFields, { templateId: data.template._id, unknown: data.unknown });
    } else if (data.problem === "no_mailing_address") {
      await ctx.runMutation(internal.dripProcessor.alertMailingAddressMissing, { organizationId: data.org._id });
    } else if (data.problem === "email_not_set_up") {
      await ctx.runMutation(internal.dripProcessor.alertDripEmailNotSetUp, { organizationId: data.org._id });
      logger.error(`Drip email for enrollment ${enrollmentId} waits: the email service is not set up (RESEND_API_KEY)`);
    } else if (data.problem === "web_address_not_set_up") {
      await ctx.runMutation(internal.dripProcessor.alertDripNoWebAddress, { organizationId: data.org._id });
    } else if (data.problem === "link_not_set_up" || !keys) {
      logger.error(`Drip email for enrollment ${enrollmentId} waits: the unsubscribe link is not set up`);
    }
    logger.warn(`Drip step for enrollment ${enrollmentId} waits: ${data.problem ?? "not ready to send"}`);
    return "waiting";
  }

  // The subject as text, the body as HTML (every value escaped).
  const vars = mergeFields(data.contact, data.agent, data.org);
  const subject = substituteVariables(data.template.subject, vars, "text");
  const body = substituteVariables(data.template.body, vars, "html");
  const recipientEmail: string = data.contact.primaryEmail;

  // The footer (mailing address, unsubscribe link) and one-click headers. The history keeps the body without the
  // footer, so the agent's own timeline holds no live unsubscribe link.
  const ready = await prepareMarketingEmail({ keys, org: data.org, contactId: data.contact._id, address: recipientEmail, html: body });
  // Too long for Gmail to show whole (it would cut off the footer and its unsubscribe link): the step waits, and
  // the agent is told once a day.
  if (tooLongForGmail(ready.html)) {
    await ctx.runMutation(internal.dripProcessor.alertDripTooLong, { templateId: data.template._id });
    logger.warn(`Drip email for enrollment ${enrollmentId} waits: longer than ${MAX_EMAIL_BYTES} bytes once prepared`);
    return "too_long";
  }
  // The name as Compose writes it: without the characters that mean something in a sender line ("Smith, Jones Realty").
  // A workspace name made only of those is left out: the agent's name, else the address alone.
  const senderName = headerName(data.org.name) || headerName(data.agent?.name);
  const from = senderName ? `${senderName} <${senderAddress(data.org)}>` : senderAddress(data.org);
  const email: PreparedEmail = { from, to: [recipientEmail], subject, html: ready.html, headers: ready.headers };

  // The last gate and the mark, just before it is handed over (startDripSend says what each answer means).
  const step: number = data.enrollment.currentStep;
  const start: { is: "go"; rowId: string } | { is: "in_hand" | "unconfirmed" | "not_now" } = await ctx.runMutation(
    internal.dripProcessor.startDripSend,
    { enrollmentId, step, subject, body, toEmail: recipientEmail, runStartedAt: before },
  );
  if (start.is === "not_now") return "waiting";
  if (start.is !== "go") {
    if (start.is === "unconfirmed") logger.error(`Drip email for enrollment ${enrollmentId} step ${step}: an earlier run stopped before recording it; unconfirmed, not sent again`);
    return start.is;
  }
  const { rowId } = start;

  // One key per enrollment, step and counted refusal: a repeat after a dropped connection is not a second email.
  const idempotencyKey = `drip-${enrollmentId}-step-${step}-try-${data.enrollment.failedSends ?? 0}`;
  const answer = await handOver(apiKey, idempotencyKey, email);
  if (answer.is === "sent") {
    // Recorded as sent, counted, and moved on, all in one step.
    await ctx.runMutation(internal.dripProcessor.finishDripSend, { rowId, enrollmentId, step, externalId: answer.externalId, runStartedAt: before });
    return "sent";
  }
  logger.error(`Drip email for enrollment ${enrollmentId} step ${step}: ${answer.is}`, { error: answer.message });
  if (answer.is === "no_answer") {
    await ctx.runMutation(internal.dripProcessor.holdForRetry, { enrollmentId, step, rowId, runStartedAt: before, idempotencyKey, email });
    return "retrying";
  }
  if (answer.is === "key_used") {
    await ctx.runMutation(internal.dripProcessor.endRetry, { enrollmentId, step, rowId, runStartedAt: before });
    return "unconfirmed";
  }
  // It said no: the person stays on this step and the next run tries again (recordFailedSend decides what the
  // failure means for them).
  await ctx.runMutation(internal.dripProcessor.failDripSend, { rowId, discard: answer.kind === "not_set_up" });
  await ctx.runMutation(internal.dripProcessor.recordFailedSend, { enrollmentId, step, kind: answer.kind });
  return "failed";
}
