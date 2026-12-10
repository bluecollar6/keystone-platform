"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v, type Infer } from "convex/values";
import { handOver } from "./dripProcessorActions";
import { logger } from "./lib/logger";
import { MAX_EMAIL_BYTES, prepareMarketingEmail, tooLongForGmail } from "./lib/marketingEmail";
import { linkKeysFromEnv } from "./lib/unsubscribeToken";
import type { Page, settled } from "./newsletters";
import { substituteVariables } from "./templates";

/** Emails handed over at once, and the least time between such groups: half of the 10 a second the service takes. */
const AT_ONCE = 5;
const GROUP_MS = 1000;
/**
 * Past this a fresh run goes on. An action may live 10 minutes, and a page begun just before can need over 6 when the
 * service hardly answers (four groups, each of three tries of 30 seconds).
 */
const RUN_MS = 2 * 60 * 1000;
/** This many refused in a row says it is not the addresses: the send ends, and can carry on. */
export const REFUSED_IN_A_ROW = 10;

type Result = Infer<typeof settled>;

/**
 * Send a newsletter, one email per person, a few people at a time (newsletters.claimPage says how nobody is sent it
 * twice). One refused address is that person's alone. Anything that would stop everyone (too many emails for now, the
 * account, no answers, ten refusals in a row) ends the send, and those not tried yet are left for "Carry on".
 */
export const sendNewsletter = internalAction({
  args: { newsletterId: v.id("newsletters") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { newsletterId } = args;
    const started = Date.now();
    const keys = await linkKeysFromEnv();
    const apiKey = process.env.RESEND_API_KEY;
    const stoppedButOn: Id<"contacts">[] = [];
    let refusedInARow = 0;
    let nextGroupAt = 0;

    for (;;) {
      if (Date.now() - started > RUN_MS) {
        await ctx.scheduler.runAfter(0, internal.newsletterActions.sendNewsletter, { newsletterId });
        break;
      }
      // With the link secret or the key missing, this ends the send itself, with that reason.
      const page: Page = await ctx.runMutation(internal.newsletters.claimPage, { newsletterId });
      stoppedButOn.push(...page.stoppedButOn);
      if (page.is === "over") break;

      let stopFor: "busy" | "not_set_up" | "refused" | "no_answer" | "too_long" | null = !keys || !apiKey ? "not_set_up" : null;
      for (let at = 0; at < page.people.length; at += AT_ONCE) {
        const group = page.people.slice(at, at + AT_ONCE);
        let results: Result[];
        if (stopFor || !keys || !apiKey) {
          results = group.map(({ rowId }) => ({ rowId, is: "not_tried" as const }));
        } else {
          const pause = nextGroupAt - Date.now();
          if (pause > 0) await new Promise((resolve) => setTimeout(resolve, pause));
          nextGroupAt = Date.now() + GROUP_MS;
          // The merge fields filled for them (every value escaped), the footer and the one-click headers.
          const emails = await Promise.all(
            group.map((person) =>
              prepareMarketingEmail({
                keys, org: page.org, contactId: person.contactId, address: person.address, html: substituteVariables(page.body, person.fields, "html"),
              }),
            ),
          );
          // Gmail would cut off the footer and its unsubscribe link. Found before anyone is sent it, nobody is.
          const tooLong = emails.map((email) => tooLongForGmail(email.html));
          if (page.first && at === 0 && tooLong.some(Boolean)) {
            logger.error(`Newsletter ${newsletterId}: longer than ${MAX_EMAIL_BYTES} bytes once prepared`);
            stopFor = "too_long";
            await ctx.runMutation(internal.newsletters.settle, { newsletterId, results: group.map(({ rowId }) => ({ rowId, is: "not_tried" as const })) });
            continue;
          }
          const answers = await Promise.all(
            group.map(async (person, index) => {
              if (tooLong[index]) return { is: "too_long" as const };
              const ready = emails[index];
              // The record's own id is the key, so no two emails ever share one.
              return await handOver(apiKey, `newsletter-${person.rowId}`, {
                from: page.from, to: [person.address], replyTo: page.replyTo, subject: person.subject, html: ready.html, headers: ready.headers,
              });
            }),
          );
          results = answers.map((answer, index): Result => {
            const { rowId } = group[index];
            if (answer.is === "sent") {
              refusedInARow = 0;
              return { rowId, is: "sent", ...(answer.externalId ? { externalId: answer.externalId } : {}) };
            }
            if (answer.is === "too_long") {
              logger.error(`Newsletter ${newsletterId} to contact ${group[index].contactId}: longer than ${MAX_EMAIL_BYTES} bytes once prepared`);
              return { rowId, is: "refused" };
            }
            logger.error(`Newsletter ${newsletterId} to contact ${group[index].contactId}: ${answer.is}`, { error: answer.message });
            if (answer.is !== "failed") return { rowId, is: "unsure" };
            if (answer.kind !== "refused") {
              stopFor = answer.kind;
              return { rowId, is: "not_tried" };
            }
            if (++refusedInARow >= REFUSED_IN_A_ROW) stopFor = "refused";
            return { rowId, is: "refused" };
          });
          if (!stopFor && answers.length === AT_ONCE && answers.every((answer) => answer.is === "no_answer")) stopFor = "no_answer";
        }
        await ctx.runMutation(internal.newsletters.settle, { newsletterId, results });
      }
      if (stopFor) {
        await ctx.runMutation(internal.newsletters.giveUp, { newsletterId, reason: stopFor });
        break;
      }
    }

    // Left out because their address reads stopped while their contact did not: recorded as stopped now. They were
    // already left out, so a failure here is only logged.
    if (stoppedButOn.length > 0) {
      try {
        await ctx.runMutation(internal.emailOptOut.carryStopsFoundAtSend, { contactIds: stoppedButOn, send: "newsletter" });
      } catch (error) {
        logger.error(`Newsletter ${newsletterId}: recording stops found at send failed`, { error: String(error) });
      }
    }
    return null;
  },
});
