"use node";

import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import { getClerkClaims } from "./auth";
import { createCustomHostname, checkHostnameStatus } from "../src/lib/cloudflare";
import { getResendClient } from "../src/lib/resend";
import type { ActionCtx } from "./_generated/server";

async function adminOrg(ctx: ActionCtx) {
  const identity = await ctx.auth.getUserIdentity();
  const clerkOrgId = identity && getClerkClaims(identity).orgId;
  if (!clerkOrgId) throw new Error("Not authenticated");
  return ctx.runQuery(internal.communications.getOrgByClerkId, { clerkOrgId, minimum: "admin" });
}
export const configureWebsite = action({
  args: { domain: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const org = await adminOrg(ctx);
    if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ZONE_ID) throw new Error("Domain hosting is not configured");
    await ctx.runMutation(api.domains.setCustomDomain, { domain: args.domain });
    const domain = args.domain.trim().toLowerCase();
    const host = await createCustomHostname(domain);
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: domain, cloudflareHostnameId: host.id, customDomainVerified: false });
  },
});
export const verifyWebsite = action({
  args: {},
  handler: async (ctx): Promise<{ verified: boolean }> => {
    const org = await adminOrg(ctx);
    if (!org.customDomain || !org.cloudflareHostnameId) throw new Error("Configure domain hosting first");
    const host = await checkHostnameStatus(org.cloudflareHostnameId);
    const verified = host.hostname === org.customDomain && host.status === "active" && host.ssl.status === "active";
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: org.customDomain, customDomainVerified: verified });
    return { verified };
  },
});
export const configureEmail = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const org = await adminOrg(ctx);
    if (!org.customDomain) throw new Error("Configure a domain first");
    const { data, error } = await getResendClient().domains.create({ name: org.customDomain });
    if (error || !data) throw new Error(error?.message ?? "Could not configure email domain");
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: org.customDomain, resendDomainId: data.id, resendDomainVerified: false, emailDnsRecords: data.records.map((record) => ({ type: record.type, name: record.name, value: record.value })) });
  },
});
export const verifyEmail = action({
  args: {},
  handler: async (ctx): Promise<{ verified: boolean }> => {
    const org = await adminOrg(ctx);
    if (!org.customDomain || !org.resendDomainId) throw new Error("Configure an email domain first");
    const client = getResendClient();
    const started = await client.domains.verify(org.resendDomainId);
    if (started.error) throw new Error(started.error.message);
    const { data, error } = await client.domains.get(org.resendDomainId);
    if (error || !data || data.name !== org.customDomain) throw new Error(error?.message ?? "Domain mismatch");
    const verified = data.status === "verified";
    await ctx.runMutation(internal.domains.applyProviderStatus, { organizationId: org._id, expectedDomain: org.customDomain, resendDomainVerified: verified, emailDnsRecords: data.records.map((record) => ({ type: record.type, name: record.name, value: record.value })) });
    return { verified };
  },
});
