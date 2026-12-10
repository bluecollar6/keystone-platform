"use node";

import { action } from "./_generated/server";
import { internal, api } from "./_generated/api";
import { getClerkClaims } from "./auth";
import { v } from "convex/values";
import { handOver } from "./dripProcessorActions";
import { notSentMessage } from "./lib/resendSend";
import { bounceFor, bounceRefusal } from "./lib/emailBounce";
import { cleanMarketingBody } from "./lib/marketingEmail";
import { COMPOSE_EMAIL_SERVICE_REFUSAL, composeProblem } from "./lib/marketingReady";
import { logger } from "./lib/logger";
import { oneLine } from "./communications";

const UNSURE = "We could not tell whether this email went.";

/** What became of a press of Send. `unrecorded`: it went, but could not be added to the contact's Timeline. */
export type SendAnswer =
  | { ok: true; messageId?: string; unrecorded?: true }
  | { ok: false; message: string; bouncedAt?: number; unsure?: true };

/**
 * Send one email an agent wrote to one contact, and keep it on the contact's record. Everything that can be wrong is
 * returned as `ok: false` with why, so the window stays open and nothing typed is lost; `unsure` means it may have gone.
 */
export const sendEmail = action({
  args: {
    contactId: v.id("contacts"),
    to: v.string(),
    cc: v.optional(v.string()),
    subject: v.string(),
    body: v.string(), // HTML body
    /** Where the window said replies go. It must still be so: the agent always sees it before an email goes. */
    repliesTo: v.string(),
    /** One per written email, the same each time Send is pressed on the same words, so it can never go twice. */
    key: v.string(),
  },
  handler: async (ctx, args): Promise<SendAnswer> => {
    // Verify auth
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");
    if (!/^[\w-]{8,100}$/.test(args.key)) throw new Error("This email has no key");

    // Refused here for someone who may not edit.
    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");
    const contact = await ctx.runQuery(api.contacts.get, { id: args.contactId });
    if (!contact) throw new Error("Contact not found");
    if (contact.unsubscribed) return { ok: false, message: "They asked not to get your emails, so this was not sent." };

    const addresses = [contact.primaryEmail, contact.spouseEmail].map(email => email?.trim().toLowerCase()).filter(Boolean);
    if ([args.to, args.cc].some(email => email !== undefined && !addresses.includes(email.trim().toLowerCase()))) {
      return { ok: false, message: "That email address is no longer on this contact. Close this and open it again." };
    }
    const subject = oneLine(args.subject);
    const problem = composeProblem(subject, args.body);
    if (problem) return { ok: false, message: problem };
    // An address the email service reported as a hard bounce is not sent to until it is changed or cleared.
    // Returned, not thrown, with the time, so the screen says the date the same way the contact page does.
    for (const email of [args.to, args.cc]) {
      const bounce = bounceFor(contact, email);
      if (bounce) return { ok: false, message: bounceRefusal(bounce), bouncedAt: bounce.at };
    }
    // A stop concerns the main address only, so the household address is the one way a stopped address could be
    // written to: one that asked not to get emails is neither emailed nor copied in.
    for (const [email, copied] of [[args.to, false], [args.cc, true]] as const) {
      const address = email?.trim().toLowerCase();
      if (!address) continue;
      if (await ctx.runQuery(internal.emailOptOut.addressReadsStopped, { organizationId: org._id, address })) {
        return {
          ok: false,
          message: copied
            ? `${address} asked not to get emails, so it cannot be copied in.`
            : `${address} asked not to get emails, so it cannot be emailed.`,
        };
      }
    }

    // Before anything is recorded or counted: what the window shows, worked out again here.
    const details = await ctx.runQuery(api.communications.composeDetails, { contactId: args.contactId });
    const apiKey = process.env.RESEND_API_KEY;
    if (!details?.ready || !apiKey) {
      logger.error("One-to-one email not sent: sending is not set up (RESEND_API_KEY, or the sender is on the stand-in web address)");
      return { ok: false, message: COMPOSE_EMAIL_SERVICE_REFUSAL };
    }
    if (!details.replyTo || details.replyTo !== args.repliesTo) {
      return { ok: false, message: "The address replies go to has changed. Check it above, then press Send email again." };
    }

    const body = cleanMarketingBody(args.body);
    // The campaign engine's own hand-over: three tries with one key, each given up after 30 seconds, and a clear
    // difference between "it said no" and "nobody knows".
    const answer = await handOver(apiKey, `email-${args.contactId}-${args.key}`, {
      from: `${details.from.name} <${details.from.address}>`,
      to: [args.to.trim()],
      ...(args.cc ? { cc: [args.cc.trim()] } : {}),
      replyTo: details.replyTo,
      subject,
      html: body,
      headers: {},
    });
    if (answer.is !== "sent") logger.error(`One-to-one email to contact ${args.contactId}: ${answer.is}`, { error: answer.message });

    let stands: "sent" | "failed" | "unconfirmed" | null = null;
    try {
      stands = await ctx.runMutation(internal.communications.recordWritten, {
        contactId: args.contactId,
        key: args.key,
        outcome: answer.is === "sent" ? "sent" : answer.is === "failed" ? "failed" : "unconfirmed",
        ...(answer.is === "sent" && answer.externalId ? { externalId: answer.externalId } : {}),
        subject,
        body,
        toEmail: args.to,
        ...(args.cc ? { ccEmail: args.cc } : {}),
      });
    } catch (err) {
      // The email's own answer stands: never say a sent email was not sent because its record was not kept.
      logger.error(`One-to-one email to contact ${args.contactId} could not be recorded`, { err: String(err) });
    }

    if (answer.is === "sent") {
      return { ok: true, ...(answer.externalId ? { messageId: answer.externalId } : {}), ...(stands ? {} : { unrecorded: true }) };
    }
    // This very email was already recorded as sent by an earlier press, so that is the answer.
    if (stands === "sent" && answer.is !== "key_used") return { ok: true };
    if (answer.is === "key_used") {
      return { ok: false, unsure: true, message: `${UNSURE} It was not sent again, so it cannot go twice. Ask them before you write another.` };
    }
    if (answer.is === "no_answer" || stands === "unconfirmed") {
      return {
        ok: false,
        unsure: true,
        message: `${UNSURE} Press Send email again today without changing it: it will not go twice.`,
      };
    }
    return { ok: false, message: notSentMessage(answer.kind) };
  },
});
