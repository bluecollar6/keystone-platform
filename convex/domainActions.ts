"use node";

import { action, internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { getClerkClaims } from "./auth";
import { createCustomHostname, checkHostnameStatus, deleteCustomHostname } from "../src/lib/cloudflare";
import { getResendClient } from "../src/lib/resend";
import type { ActionCtx } from "./_generated/server";
import { logger } from "./lib/logger";
import { connectingReady } from "./lib/verifiedDomains";

const NOT_CONNECTED = "The address could not be connected just now. Try again in a few minutes.";
const NOT_CHECKED = "The address could not be checked just now. Try again in a few minutes.";
const EMAIL_NOT_SET_UP = "Email from your address could not be set up just now. Try again in a few minutes.";
const EMAIL_NOT_CHECKED = "The email records could not be checked just now. Try again in a few minutes.";

/** A record to add, as the email service gave it: a mail (MX) record keeps its priority, when it is a number. */
function recordToAdd(record: { type: string; name: string; value: string; priority?: unknown }) {
  const { type, name, value, priority } = record;
  return typeof priority === "number" && Number.isFinite(priority) ? { type, name, value, priority } : { type, name, value };
}

/** What the outside service said goes to the log; the person gets our own plain words. */
function refused(words: string, theirs: unknown): ConvexError<string> {
  logger.error("A domain or email service refused", {
    told: words,
    said: theirs instanceof Error ? theirs.message : String((theirs as { message?: string } | null)?.message ?? "no reason given"),
  });
  return new ConvexError(words);
}

/** The email service, or our own words when it is not set up (its own error names the missing setting). */
function emailService(words: string) {
  try {
    return getResendClient();
  } catch (cause) {
    throw refused(words, cause);
  }
}

async function adminOrg(ctx: ActionCtx) {
  const identity = await ctx.auth.getUserIdentity();
  const clerkOrgId = identity && getClerkClaims(identity).orgId;
  if (!clerkOrgId) throw new ConvexError("Sign in again, then try once more.");
  return ctx.runQuery(internal.communications.getOrgByClerkId, { clerkOrgId, minimum: "admin" });
}
export const configureWebsite = action({
  args: { domain: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const org = await adminOrg(ctx);
    // The same rule the page is told (canConnect), so it never saves an address that cannot be finished.
    if (!connectingReady()) throw new ConvexError("A web address cannot be connected yet. That is ours to set up, not yours.");
    await ctx.runMutation(api.domains.setCustomDomain, { domain: args.domain });
    const domain = args.domain.trim().toLowerCase();
    if (org.customDomain === domain && org.cloudflareHostnameId) return;
    const host = await createCustomHostname(domain).catch((cause: unknown) => {
      throw refused(NOT_CONNECTED, cause);
    });
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: domain, cloudflareHostnameId: host.id, customDomainVerified: false });
  },
});
export const verifyWebsite = action({
  args: {},
  handler: async (ctx): Promise<{ verified: boolean }> => {
    const org = await adminOrg(ctx);
    if (!org.customDomain || !org.cloudflareHostnameId) throw new ConvexError("Connect your web address first.");
    const host = await checkHostnameStatus(org.cloudflareHostnameId).catch((cause: unknown) => {
      throw refused(NOT_CHECKED, cause);
    });
    const verified = host.hostname === org.customDomain && host.status === "active" && host.ssl.status === "active";
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: org.customDomain, customDomainVerified: verified });
    return { verified };
  },
});
export const configureEmail = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const org = await adminOrg(ctx);
    if (!org.customDomain) throw new ConvexError("Connect your web address first.");
    if (org.resendDomainId) return;
    const { data, error } = await emailService(EMAIL_NOT_SET_UP).domains.create({ name: org.customDomain });
    if (error || !data) throw refused(EMAIL_NOT_SET_UP, error);
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: org.customDomain, resendDomainId: data.id, resendDomainVerified: false, emailDnsRecords: data.records.map(recordToAdd) });
  },
});
export const verifyEmail = action({
  args: {},
  handler: async (ctx): Promise<{ verified: boolean }> => {
    const org = await adminOrg(ctx);
    if (!org.customDomain || !org.resendDomainId) throw new ConvexError("Set up email from your address first.");
    const client = emailService(EMAIL_NOT_CHECKED);
    const started = await client.domains.verify(org.resendDomainId);
    if (started.error) throw refused(EMAIL_NOT_CHECKED, started.error);
    const { data, error } = await client.domains.get(org.resendDomainId);
    if (error || !data || data.name !== org.customDomain) throw refused(EMAIL_NOT_CHECKED, error ?? { message: "Domain mismatch" });
    const verified = data.status === "verified";
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: org.customDomain, resendDomainVerified: verified, emailDnsRecords: data.records.map(recordToAdd) });
    return { verified };
  },
});

export const cleanupProviders = internalAction({
  args: { domain: v.string(), hostnameId: v.optional(v.string()), emailDomainId: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    // Legacy IDs could be supplied by clients. Validate the provider's domain before deleting.
    await Promise.all([
      (async () => {
        if (!args.hostnameId) return;
        const host = await checkHostnameStatus(args.hostnameId);
        if (host.hostname === args.domain) await deleteCustomHostname(args.hostnameId);
      })(),
      (async () => {
        if (!args.emailDomainId) return;
        const domains = getResendClient().domains;
        const record = await domains.get(args.emailDomainId);
        if (record.error) throw new Error(record.error.message);
        if (record.data?.name === args.domain) {
          const result = await domains.remove(args.emailDomainId);
          if (result.error) throw new Error(result.error.message);
        }
      })(),
    ]);
  },
});
