import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifiedWebsite, verifiedEmail } from "./lib/verifiedDomains";
import { managesWorkspace } from "./lib/workspaceRow";
import { query, mutation, internalMutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { PLATFORM_DOMAIN, isStandInAddress } from "./lib/platformDomain";
import { emailServiceReady } from "./lib/marketingReady";

// Refusals are ConvexErrors: the words of any other error never reach the screen of a live backend (src/lib/server-message.ts).

/** Whether an agent's own web address can be connected at all: every account behind it is set up, and the platform has its real address. */
function connectingReady(env: Record<string, string | undefined> = process.env): boolean {
  const accounts = [env.CLOUDFLARE_API_TOKEN, env.CLOUDFLARE_ZONE_ID, env.CLOUDFLARE_CNAME_TARGET];
  return accounts.every((one) => one?.trim()) && !isStandInAddress(PLATFORM_DOMAIN);
}

async function scheduleProviderCleanup(ctx: MutationCtx, org: Doc<"organizations">) {
  if (org.customDomain && (org.managedHostnameId || org.managedEmailDomainId)) {
    await ctx.scheduler.runAfter(0, internal.domainActions.cleanupProviders, {
      domain: org.customDomain, hostnameId: org.managedHostnameId, emailDomainId: org.managedEmailDomainId,
    });
  }
}

/**
 * Get domain settings for the current org. The accounts behind them and the records to add are for the owner and
 * admins, who are the only ones who can change any of it. What the server is missing is never said, only yes or no.
 */
export const getDomainSettings = query({
  args: {},
  handler: async (ctx) => {
    const found = await getAuthenticatedOrg(ctx);
    const { org } = found;
    const canEdit = await managesWorkspace(ctx, found);
    return {
      canEdit,
      subdomain: org.subdomain,
      customDomain: org.customDomain ?? null,
      customDomainVerified: verifiedWebsite(org),
      cloudflareHostnameId: canEdit ? (org.cloudflareHostnameId ?? null) : null,
      resendDomainId: canEdit ? (org.resendDomainId ?? null) : null,
      resendDomainVerified: verifiedEmail(org),
      emailDnsRecords: canEdit ? (org.emailDnsRecords ?? []) : [],
      cnameTarget: process.env.CLOUDFLARE_CNAME_TARGET ?? null,
      canConnect: connectingReady(),
      canSendFrom: connectingReady() && emailServiceReady(),
    };
  },
});

/**
 * Set a custom domain on the org. Does NOT verify it yet.
 */
export const setCustomDomain = mutation({
  args: {
    domain: v.string(),
    cloudflareHostnameId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    const normalized = args.domain.toLowerCase().trim();

    // Basic domain validation
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(normalized)) {
      throw new ConvexError("That does not look like a web address. For example: www.yourname.com");
    }

    // Check no other org uses this domain
    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_customDomain", (q) => q.eq("customDomain", normalized))
      .unique();

    if (existing && existing._id !== org._id) {
      throw new ConvexError("Another workspace already uses that web address.");
    }

    if (org.customDomain === normalized) return;
    await scheduleProviderCleanup(ctx, org);
    await ctx.db.patch(org._id, {
      customDomain: normalized,
      customDomainVerified: false,
      domainVerificationSource: undefined,
      emailVerificationSource: undefined,
      managedHostnameId: undefined,
      managedEmailDomainId: undefined,
      cloudflareHostnameId: undefined,
      resendDomainId: undefined,
      resendDomainVerified: false,
      emailDnsRecords: undefined,
    });
  },
});

/**
 * Mark the custom domain as verified.
 */
export const verifyCustomDomain = mutation({
  args: {
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    if (!org.customDomain) {
      throw new ConvexError("There is no web address here yet.");
    }

    if (args.verified) {
      throw new ConvexError("Only a check of the address itself can mark it as connected.");
    }

    await ctx.db.patch(org._id, {
      customDomainVerified: args.verified,
    });
  },
});

/**
 * Remove the custom domain from the org.
 */
export const removeCustomDomain = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getWritableOrg(ctx, "admin");

    await scheduleProviderCleanup(ctx, org);
    await ctx.db.patch(org._id, {
      customDomain: undefined,
      customDomainVerified: undefined,
      domainVerificationSource: undefined,
      emailVerificationSource: undefined,
      managedHostnameId: undefined,
      managedEmailDomainId: undefined,
      cloudflareHostnameId: undefined,
      resendDomainId: undefined,
      resendDomainVerified: undefined,
      emailDnsRecords: undefined,
    });
  },
});

/**
 * Set the Resend email domain ID and verification status.
 */
export const setEmailDomain = mutation({
  args: {
    resendDomainId: v.string(),
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    void org; void args;
    throw new ConvexError("Email from your own address is set up on the Domain page.");
  },
});

/**
 * Update the Resend email domain verification status.
 */
export const updateEmailDomainStatus = mutation({
  args: {
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    if (args.verified) {
      throw new ConvexError("Only a check of the address itself can mark it as connected.");
    }

    await ctx.db.patch(org._id, {
      resendDomainVerified: args.verified,
    });
  },
});

export const applyProviderStatus = internalMutation({
  args: {
    organizationId: v.id("organizations"), expectedDomain: v.string(),
    cloudflareHostnameId: v.optional(v.string()), customDomainVerified: v.optional(v.boolean()),
    resendDomainId: v.optional(v.string()), resendDomainVerified: v.optional(v.boolean()),
    emailDnsRecords: v.optional(v.array(v.object({ type: v.string(), name: v.string(), value: v.string() }))),
  },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.customDomain !== args.expectedDomain) throw new ConvexError("The domain changed while this was being done. Look at the address shown now, and try again.");
    const { organizationId, expectedDomain: _domain, ...fields } = args;
    const updates = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    await ctx.db.patch(organizationId, {
      ...updates,
      ...(args.cloudflareHostnameId ? { managedHostnameId: args.cloudflareHostnameId } : {}),
      ...(args.resendDomainId ? { managedEmailDomainId: args.resendDomainId } : {}),
      ...(args.customDomainVerified !== undefined ? { domainVerificationSource: "cloudflare" as const } : {}),
      ...(args.resendDomainVerified !== undefined ? { emailVerificationSource: "resend" as const } : {}),
    });
  },
});
