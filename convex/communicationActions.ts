"use node";

import { verifiedEmail } from "./lib/verifiedDomains";
import { action } from "./_generated/server";
import { internal, api } from "./_generated/api";
import { getClerkClaims } from "./auth";
import { v } from "convex/values";
import { emailNotSentMessage, sendWithRetry } from "./lib/resendSend";
import { bounceFor, bounceRefusal } from "./lib/emailBounce";
import { COMPOSE_EMAIL_SERVICE_REFUSAL, emailServiceReady } from "./lib/marketingReady";
import { logger } from "./lib/logger";
import { PLATFORM_DOMAIN } from "./lib/platformDomain";

/**
 * Send an email via Resend and log it as a communication.
 */
export const sendEmail = action({
  args: {
    contactId: v.id("contacts"),
    to: v.string(),
    cc: v.optional(v.string()),
    subject: v.string(),
    body: v.string(), // HTML body
  },
  handler: async (ctx, args) => {
    // Verify auth
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    // Get org for from address
    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");
    const contact = await ctx.runQuery(api.contacts.get, { id: args.contactId });
    if (!contact) throw new Error("Contact not found");
    if (contact.unsubscribed) throw new Error("Contact has unsubscribed");

    const addresses = [contact.primaryEmail, contact.spouseEmail].map(email => email?.trim().toLowerCase()).filter(Boolean);
    if ([args.to, args.cc].some(email => email !== undefined && !addresses.includes(email.trim().toLowerCase()))) {
      throw new Error("Choose an email address on this contact");
    }
    // An address the email service reported as a hard bounce is not sent to until it is changed or cleared.
    // Returned, not thrown, with the time, so the screen says the date the same way the contact page does.
    for (const email of [args.to, args.cc]) {
      const bounce = bounceFor(contact, email);
      if (bounce) return { ok: false as const, message: bounceRefusal(bounce), bouncedAt: bounce.at };
    }
    // A stop concerns the main address only, so the household address is the one way a stopped address could be
    // written to: one that asked not to get emails is neither emailed nor copied in.
    for (const [email, copied] of [[args.to, false], [args.cc, true]] as const) {
      const address = email?.trim().toLowerCase();
      if (!address) continue;
      if (await ctx.runQuery(internal.emailOptOut.addressReadsStopped, { organizationId: org._id, address })) {
        return {
          ok: false as const,
          message: copied
            ? `${address} asked not to get emails, so it cannot be copied in.`
            : `${address} asked not to get emails, so it cannot be emailed.`,
        };
      }
    }

    // Build from address
    let from = `${org.name} <${org.subdomain}@mail.${PLATFORM_DOMAIN}>`;
    if (verifiedEmail(org) && org.customDomain) {
      from = `${org.name} <noreply@${org.customDomain}>`;
    }

    // Before anything is recorded or counted: with no email service nothing could go, said in plain words.
    const apiKey = process.env.RESEND_API_KEY;
    if (!emailServiceReady() || !apiKey) {
      logger.error("One-to-one email not sent: the email service is not set up (RESEND_API_KEY)");
      return { ok: false as const, message: COMPOSE_EMAIL_SERVICE_REFUSAL };
    }
    // Import Resend dynamically (Node.js action)
    const { Resend } = await import("resend");
    const resend = new Resend(apiKey);

    // Send via Resend, retrying only when the service is busy or down. One
    // key per press, so a retry after a dropped connection is not a second email.
    const result = await sendWithRetry(`email-${crypto.randomUUID()}`, async (requestOptions) => {
      const emailOptions: {
        from: string;
        to: string[];
        cc?: string[];
        subject: string;
        html: string;
      } = {
        from,
        to: [args.to],
        subject: args.subject,
        html: args.body,
      };
      if (args.cc) {
        emailOptions.cc = [args.cc];
      }
      return resend.emails.send(emailOptions, requestOptions);
    });

    const externalId =
      result.data && "id" in result.data ? result.data.id : undefined;

    // Create communication record. Resend reports a refused email in
    // `result.error` instead of throwing, so it is recorded as failed.
    await ctx.runMutation(internal.communications.createRecord, {
      contactId: args.contactId,
      channel: "email",
      direction: "outbound",
      subject: args.subject,
      body: args.body,
      status: result.error ? "failed" : "sent",
      externalId: externalId ?? undefined,
      toEmail: args.to,
      ...(args.cc ? { ccEmails: [args.cc] } : {}),
    });

    // The screen keeps the message open and shows why, so nothing typed is lost.
    if (result.error) {
      return { ok: false as const, message: emailNotSentMessage(result.error) };
    }
    return { ok: true as const, messageId: externalId };
  },
});
