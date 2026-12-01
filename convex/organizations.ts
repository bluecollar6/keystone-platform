import { verifiedWebsite, verifiedEmail } from "./lib/verifiedDomains";
import { v } from "convex/values";
import {
  query,
  mutation,
  internalMutation,
  type MutationCtx,
} from "./_generated/server";
import {
  getAuthenticatedOrg,
  getWritableOrg,
  getClerkClaims,
  getOrgUser,
  tryGetAuthenticatedOrg,
} from "./auth";
import {
  RESERVED_SUBDOMAINS,
  coerceSubdomainSeed,
  validateSubdomain,
} from "./lib/subdomains";
import { onboardingStepValidator } from "./lib/onboarding";

/**
 * Get the current user's organization.
 * Used to verify auth + org scoping is working.
 */
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return { ...org, customDomainVerified: verifiedWebsite(org), resendDomainVerified: verifiedEmail(org) };
  },
});

/**
 * Debug auth state — returns safe identity fields for the debug page.
 * TODO: Remove before go-to-market launch.
 */
export const debugAuth = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return { hasIdentity: false } as const;
    }
    return {
      hasIdentity: true,
      subject: identity.subject,
      issuer: identity.issuer,
      orgId: getClerkClaims(identity).orgId,
      tokenIdentifier: identity.tokenIdentifier,
    } as const;
  },
});

/**
 * Update onboarding progress for the current org.
 * Called when the user completes an activation step.
 */
export const updateOnboardingProgress = mutation({
  args: {
    step: v.union(
      v.literal("contactsImported"),
      v.literal("qrCodeCreated"),
      v.literal("firstEmailSent"),
      v.literal("websiteConfigured")
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const current = org.onboardingProgress ?? {};
    await ctx.db.patch(org._id, {
      onboardingProgress: {
        ...current,
        [args.step]: true,
      },
    });
  },
});

/**
 * Soft variant of `getCurrent` for client guards: returns null instead of
 * throwing when the user has no active Clerk org or no Convex row yet.
 */
export const getCurrentOrNull = query({
  args: {},
  handler: async (ctx) => (await tryGetAuthenticatedOrg(ctx))?.org ?? null,
});

async function pickFreeSubdomain(
  ctx: MutationCtx,
  desired: string
): Promise<string> {
  const base = coerceSubdomainSeed(desired);
  for (let attempt = 0; attempt < 8; attempt++) {
    const probe = attempt === 0 ? base : `${base}-${attempt + 1}`;
    if (RESERVED_SUBDOMAINS.has(probe)) continue;
    const taken = await ctx.db
      .query("organizations")
      .withIndex("by_subdomain", (q) => q.eq("subdomain", probe))
      .unique();
    if (!taken) return probe;
  }
  return `${base}-${Date.now()}`;
}

/**
 * Idempotently create the org + owner user row from the authenticated
 * identity, so the dashboard works without waiting on the Clerk
 * `organization.created` webhook. The webhook remains canonical for
 * ongoing membership events; only first-time creation flows through here.
 *
 * Caller must already have an active Clerk org in their session.
 */
export const bootstrapFromIdentity = mutation({
  args: {
    name: v.string(),
    subdomain: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const claims = getClerkClaims(identity);
    if (!claims.orgId) {
      throw new Error(
        "No active organization. Create a Clerk organization first."
      );
    }
    const { orgId: clerkOrgId } = claims;
    const clerkUserId = identity.subject;

    let orgRow = await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", clerkOrgId))
      .unique();

    if (!orgRow) {
      if (claims.orgRole !== "org:admin" && claims.orgRole !== "admin") {
        throw new Error("Only a Clerk organization administrator can initialize a workspace");
      }
      const owned = await ctx.db
        .query("organizations")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", clerkUserId))
        .take(3);
      if (owned.length >= 3) {
        throw new Error("You already own 3 organizations.");
      }

      const desired =
        args.subdomain ?? clerkOrgId.replace(/^org_/, "").toLowerCase();
      const subdomain = await pickFreeSubdomain(ctx, desired);

      const id = await ctx.db.insert("organizations", {
        clerkOrgId,
        name: args.name,
        ownerId: clerkUserId,
        tier: "solo",
        status: "trialing",
        subdomain,
        trialEndsAt: Date.now() + 14 * 24 * 60 * 60 * 1000,
        createdAt: Date.now(),
      });
      orgRow = await ctx.db.get(id);
    }

    if (!orgRow) throw new Error("Failed to bootstrap organization");
    const orgId = orgRow._id;

    const existing = await getOrgUser(ctx, orgId, clerkUserId);
    if (!existing && orgRow.ownerId !== clerkUserId) {
      throw new Error("Membership is not synchronized. Please retry after your invitation is accepted.");
    }
    if (!existing) {
      // Bootstrap is only called by the user who just created the Clerk
      // org, so the role is always "owner". Invitees join via the
      // membership webhook, which honors the Clerk role via mapClerkRole.
      await ctx.db.insert("users", {
        clerkUserId,
        organizationId: orgId,
        role: orgRow.ownerId === clerkUserId ? "owner"
          : claims.orgRole === "org:admin" || claims.orgRole === "admin" ? "admin"
          : claims.orgRole === "org:assistant" || claims.orgRole === "assistant" ? "assistant" : "agent",
        email: claims.email ?? "",
        name: claims.name ?? args.name,
        agentPhoto: claims.pictureUrl,
        createdAt: Date.now(),
      });
    }

    return orgId;
  },
});

/**
 * Persist agent profile collected in onboarding step 1 (Welcome).
 * The org-level fields drive the public agent website; the user-row
 * fields drive the dashboard team list.
 */
export const saveOnboardingProfile = mutation({
  args: {
    agentName: v.string(),
    licenseNumber: v.optional(v.string()),
    brokerage: v.optional(v.string()),
    phone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity, org } = await getWritableOrg(ctx, "admin");
    await ctx.db.patch(org._id, {
      agentLicense: args.licenseNumber,
      agentBrokerage: args.brokerage,
    });
    const me = await getOrgUser(ctx, org._id, identity.subject);
    if (me) {
      await ctx.db.patch(me._id, {
        name: args.agentName,
        licenseNumber: args.licenseNumber,
        brokerageName: args.brokerage,
        phone: args.phone,
      });
    }
  },
});

/**
 * Validate + persist the chosen subdomain. Throws a user-facing error
 * if the subdomain is malformed or already taken.
 */
export const saveSubdomain = mutation({
  args: { subdomain: v.string() },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const result = validateSubdomain(args.subdomain);
    if (!result.ok) throw new Error(result.error);
    const sanitized = result.value;
    if (sanitized === org.subdomain) return;
    const conflict = await ctx.db
      .query("organizations")
      .withIndex("by_subdomain", (q) => q.eq("subdomain", sanitized))
      .unique();
    if (conflict && conflict._id !== org._id) {
      throw new Error("That subdomain is already taken.");
    }
    await ctx.db.patch(org._id, { subdomain: sanitized });
  },
});

export const saveBranding = mutation({
  args: {
    primaryColor: v.optional(v.string()),
    logoUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    await ctx.db.patch(org._id, {
      primaryColor: args.primaryColor,
      logoUrl: args.logoUrl,
    });
  },
});

export const saveWebsiteContent = mutation({
  args: {
    heroHeadline: v.optional(v.string()),
    bio: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity, org } = await getWritableOrg(ctx, "admin");
    await ctx.db.patch(org._id, {
      heroHeadline: args.heroHeadline,
      agentBio: args.bio,
    });
    if (args.bio !== undefined) {
      const me = await getOrgUser(ctx, org._id, identity.subject);
      if (me) await ctx.db.patch(me._id, { bio: args.bio });
    }
  },
});

export const setOnboardingStep = mutation({
  args: { step: onboardingStepValidator },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    await ctx.db.patch(org._id, { onboardingStep: args.step });
  },
});

export const markOnboardingComplete = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getWritableOrg(ctx, "admin");
    await ctx.db.patch(org._id, {
      onboardingCompletedAt: Date.now(),
      onboardingStep: undefined,
    });
  },
});

/**
 * Seed an organization for development/testing.
 * Run via: npx convex run organizations:seed
 */
export const seed = internalMutation({
  args: {
    clerkOrgId: v.string(),
    name: v.string(),
    ownerId: v.string(),
    subdomain: v.string(),
  },
  handler: async (ctx, args) => {
    // Check if org already exists
    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", args.clerkOrgId))
      .unique();
    if (existing) {
      return existing._id;
    }
    return await ctx.db.insert("organizations", {
      clerkOrgId: args.clerkOrgId,
      name: args.name,
      ownerId: args.ownerId,
      tier: "solo",
      status: "trialing",
      subdomain: args.subdomain,
      trialEndsAt: Date.now() + 14 * 24 * 60 * 60 * 1000, // 14 days
      createdAt: Date.now(),
    });
  },
});
