import { query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { platformDetailRow, platformListRow, platformPerson } from "./lib/workspaceRow";
import schema from "./schema";

/** What each function returns, field by field, from the tables' own checks: nothing more can leave by accident. */
const org = schema.tables.organizations.validator.fields;
const user = schema.tables.users.validator.fields;
const listRow = {
  _id: v.id("organizations"),
  name: org.name,
  subdomain: org.subdomain,
  tier: org.tier,
  status: org.status,
  trialEndsAt: org.trialEndsAt,
  customDomain: org.customDomain,
  customDomainVerified: org.customDomainVerified,
  mlsConnections: org.mlsConnections,
  createdAt: org.createdAt,
};
const countedValidator = v.object({ count: v.number(), more: v.boolean() });

/**
 * The platform's own screens (/admin): the only functions that read across workspaces for a person. Each one checks
 * the caller first, whatever the site does: hiding a screen does not close its function. They only look; nothing here
 * changes a workspace.
 */

/**
 * The caller must be marked `platformAdmin` in the sign-in service (public metadata, which only the platform's own
 * account there can set), carried in the token as a claim of its own or inside publicMetadata. An owner or admin of a
 * workspace is not one.
 */
async function requirePlatformAdmin(ctx: QueryCtx): Promise<void> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Not authenticated");
  const metadata = identity.publicMetadata as { platformAdmin?: unknown } | null | undefined;
  if (identity.platformAdmin !== true && metadata?.platformAdmin !== true) {
    throw new Error("Forbidden: platform admin access required");
  }
}

/** The newest workspaces these screens look through; past it they say so. */
export const WORKSPACES_READ = 1000;
const CONTACTS_COUNTED = 1000;
const HOUSES_COUNTED = 200;
const PEOPLE_LISTED = 100;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/** The newest workspaces, and whether that is all of them. */
async function newestWorkspaces(ctx: QueryCtx) {
  const rows = await ctx.db.query("organizations").order("desc").take(WORKSPACES_READ + 1);
  return { workspaces: rows.slice(0, WORKSPACES_READ), complete: rows.length <= WORKSPACES_READ };
}

/** `more`: there are more than `count`. */
const counted = (found: number, most: number) => ({ count: Math.min(found, most), more: found > most });

/**
 * Where a workspace stands at `now`. "ended": its trial ran out and it never had a payment account, so nothing was
 * charged (as lib/billingCatalog endedUnpaid, which reads the clock itself). "paying" needs a real subscription, not
 * only the word active. "other" is the rest: a late payment, or active with nothing paid.
 */
function standing(org: Doc<"organizations">, now: number): "trial" | "ended" | "paying" | "canceled" | "other" {
  if (org.status === "canceled") return "canceled";
  if (org.status === "active") return org.stripeSubscriptionId?.startsWith("sub_") ? "paying" : "other";
  const passed = org.trialEndsAt !== undefined && org.trialEndsAt <= now;
  if (passed && !org.stripeCustomerId && !org.stripeSubscriptionId) return "ended";
  return org.status === "trialing" && !passed ? "trial" : "other";
}

/** The overview: how many workspaces there are and where each stands at `now`. */
export const platformStats = query({
  args: { now: v.number() },
  returns: v.object({
    trial: v.number(),
    ended: v.number(),
    paying: v.number(),
    canceled: v.number(),
    other: v.number(),
    total: v.number(),
    newIn30Days: v.number(),
    complete: v.boolean(),
  }),
  handler: async (ctx, { now }) => {
    await requirePlatformAdmin(ctx);
    const { workspaces, complete } = await newestWorkspaces(ctx);
    const standings = { trial: 0, ended: 0, paying: 0, canceled: 0, other: 0 };
    for (const org of workspaces) standings[standing(org, now)]++;
    return {
      ...standings,
      total: workspaces.length,
      newIn30Days: workspaces.filter((org) => org.createdAt >= now - THIRTY_DAYS_MS).length,
      complete,
    };
  },
});

/** The workspaces, newest first, narrowed by a search and two choices. `complete` is false when older ones were not looked at. */
export const orgList = query({
  args: {
    search: v.optional(v.string()),
    status: v.optional(v.union(v.literal("active"), v.literal("trialing"), v.literal("past_due"), v.literal("canceled"))),
    tier: v.optional(v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage"))),
  },
  returns: v.object({ rows: v.array(v.object(listRow)), complete: v.boolean() }),
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const { workspaces, complete } = await newestWorkspaces(ctx);
    const term = args.search?.trim().toLowerCase() ?? "";
    const rows = workspaces
      .filter(
        (org) =>
          (args.status === undefined || org.status === args.status) &&
          (args.tier === undefined || org.tier === args.tier) &&
          [org.name, org.subdomain, org.customDomain].some((text) => text?.toLowerCase().includes(term)),
      )
      .map(platformListRow);
    return { rows, complete };
  },
});

/** One workspace, or null when there is none at that address (an address typed wrong is none). */
export const orgDetail = query({
  args: { orgId: v.string(), now: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      ...listRow,
      clerkOrgId: org.clerkOrgId,
      ownerId: org.ownerId,
      stripeCustomerId: org.stripeCustomerId,
      stripeSubscriptionId: org.stripeSubscriptionId,
      contacts: countedValidator,
      people: countedValidator,
      houses: countedValidator,
      users: v.array(v.object({ _id: v.id("users"), name: user.name, email: user.email, role: user.role })),
      sentThisMonth: v.object({ emails: v.number(), texts: v.number() }),
    }),
  ),
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const orgId = ctx.db.normalizeId("organizations", args.orgId);
    const org = orgId && (await ctx.db.get(orgId));
    if (!org) return null;

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId_and_deletedAt_and_nameKey", (q) => q.eq("organizationId", org._id).eq("deletedAt", undefined))
      .take(CONTACTS_COUNTED + 1);
    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(PEOPLE_LISTED + 1);
    const houses = await ctx.db
      .query("properties")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(HOUSES_COUNTED + 1);
    // The month as the ledger keeps it: from the first, UTC (communications incrementUsage).
    const at = new Date(args.now);
    const monthStart = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1);
    const sent = await ctx.db
      .query("usageLedger")
      .withIndex("by_organizationId_billingPeriodStart", (q) => q.eq("organizationId", org._id).gte("billingPeriodStart", monthStart))
      .first();

    return {
      ...platformDetailRow(org),
      contacts: counted(contacts.length, CONTACTS_COUNTED),
      people: counted(users.length, PEOPLE_LISTED),
      houses: counted(houses.length, HOUSES_COUNTED),
      users: users.slice(0, PEOPLE_LISTED).map(platformPerson),
      sentThisMonth: { emails: sent?.emailsSent ?? 0, texts: sent?.smsSent ?? 0 },
    };
  },
});
