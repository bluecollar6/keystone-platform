"use node";

import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { verifiedEmail } from "./lib/verifiedDomains";
import { sendWithRetry } from "./lib/resendSend";
import { logger } from "./lib/logger";
import { escapeHtml } from "./lib/mergeFields";
import { AGAIN_NOT_SENT_MESSAGE, linkBaseUrl } from "./lib/marketingReady";
import { verifyPublicChallenge } from "./lib/publicForms";
import { PLATFORM_DOMAIN } from "./lib/platformDomain";

/**
 * The one confirmation email that can switch marketing emails back on after
 * the person used the unsubscribe link. It holds a link to a page with a
 * button; opening the link changes nothing, the press is the consent. Sent when
 * the person asks ("Email me again") or when the agent asks ("Ask them to
 * confirm"). It is not marketing email, so it has no unsubscribe footer.
 */

/** What the page says after "Email me again" (and, for a filled-in hidden field, what it pretends). */
export const AGAIN_SENT_MESSAGE = "We sent a link to that address. Open it within a day and press Email me again.";

type Asked = "person" | "agent";

type Prepared =
  | { ok: false; message: string }
  | { ok: true; to: string; organizationId: Id<"organizations">; contactId: Id<"contacts">; againToken: string };

async function sendAgainEmailNow(
  ctx: ActionCtx,
  args: { organizationId: Id<"organizations">; contactId: Id<"contacts">; to: string; againToken: string; askedBy: Asked },
): Promise<boolean> {
  const org = await ctx.runQuery(internal.unsubscribe.orgForEmail, { organizationId: args.organizationId });
  const apiKey = process.env.RESEND_API_KEY;
  if (!org || !apiKey) {
    logger.error(`Confirmation email for contact ${args.contactId} was not sent: ${org ? "RESEND_API_KEY is not set" : "workspace not found"}`);
    return false;
  }
  const url = `${linkBaseUrl(org)}/unsubscribe/again/${args.againToken}`;
  const name = escapeHtml(org.name);
  const link = `<a href="${escapeHtml(url)}">Open this page to choose</a>`;
  const subject = args.askedBy === "person" ? `Confirm: get emails from ${org.name} again` : `Would you like emails from ${org.name} again?`;
  const html =
    args.askedBy === "person"
      ? `<p>You asked to get emails from ${name} again.</p><p>${link}, then press Email me again. The link works for one day.</p><p>If you did not ask, ignore this email: nothing changes.</p>`
      : `<p>${name} asked whether you would like to get their emails again. You unsubscribed earlier.</p><p>${link}. The link works for seven days.</p><p>If you do nothing, you stay unsubscribed.</p>`;
  let from = `${org.name} <${org.subdomain}@mail.${PLATFORM_DOMAIN}>`;
  if (verifiedEmail(org) && org.customDomain) from = `${org.name} <noreply@${org.customDomain}>`;
  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);
  const result = await sendWithRetry(`email-again-${args.contactId}-${args.againToken.slice(-16)}`, (requestOptions) =>
    resend.emails.send({ from, to: [args.to], subject, html }, requestOptions),
  );
  if (result.error) {
    logger.error(`Confirmation email for contact ${args.contactId} was not sent`, { error: result.error.message });
    return false;
  }
  return true;
}

/**
 * The page's "Email me again": the bot check, a hidden field people never
 * fill, then the checks and limits in unsubscribe.prepareAgain, then the email.
 */
export const requestAgain = action({
  args: { token: v.string(), challenge: v.string(), website: v.optional(v.string()) },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args): Promise<{ ok: boolean; message: string }> => {
    // A filled-in hidden field is a bot: it is told what a person would be, and nothing is sent.
    if (args.website?.trim()) return { ok: true, message: AGAIN_SENT_MESSAGE };
    try {
      await verifyPublicChallenge(args.challenge, "email-again");
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Verification failed. Please try again." };
    }
    const prepared: Prepared = await ctx.runMutation(internal.unsubscribe.prepareAgain, { token: args.token });
    if (!prepared.ok) return { ok: false, message: prepared.message };
    const sent = await sendAgainEmailNow(ctx, { ...prepared, askedBy: "person" });
    return sent ? { ok: true, message: AGAIN_SENT_MESSAGE } : { ok: false, message: AGAIN_NOT_SENT_MESSAGE };
  },
});

/** The agent's "Ask them to confirm" (emailOptOut.askToConfirm schedules this after its checks). */
export const sendAgainEmail = internalAction({
  args: {
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    to: v.string(),
    againToken: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await sendAgainEmailNow(ctx, { ...args, askedBy: "agent" });
    return null;
  },
});
