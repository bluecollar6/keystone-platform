import { query, mutation, type MutationCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { canManageTeam } from "./lib/permissions";
import { TEAM_INVITES_MAX, TEAM_MAX, TEAM_WORDS, inviteOver, isTeamEmail, teamEmail, type Access, type TeamMember } from "./lib/team";

const access = v.union(v.literal("admin"), v.literal("edit"), v.literal("look"));

/**
 * Get the current authenticated user's record.
 */
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const { identity, org } = await getAuthenticatedOrg(ctx);
    const user = await getOrgUser(ctx, org._id, identity.subject);

    return user;
  },
});

const ORDER = { owner: 0, admin: 1, agent: 2, assistant: 3 } as const;

/**
 * The people in this workspace, for the Team page: the owner first, then by what they may do and name. Only what the
 * page shows: emails go to the people who manage the team, and nobody's phone, license or bio to anyone.
 */
export const list = query({
  args: {},
  handler: async (ctx): Promise<TeamMember[]> => {
    const { identity, org } = await getAuthenticatedOrg(ctx);
    const me = await getOrgUser(ctx, org._id, identity.subject);
    const manages = org.ownerId === identity.subject || (me !== null && canManageTeam(me.role));
    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(TEAM_MAX);
    return users
      .map((user) => ({
        _id: user._id as string,
        clerkUserId: user.clerkUserId,
        name: user.name,
        email: manages ? user.email : null,
        photo: user.agentPhoto ?? null,
        role: user.role,
        unchosen: user.role === "assistant" && user.viewOnly === undefined,
        joinedAt: user.createdAt,
      }))
      .sort((one, two) => ORDER[one.role] - ORDER[two.role] || one.name.localeCompare(two.name));
  },
});

/**
 * What was chosen for each invitation, for the people who manage the team; null for everyone else. One whose link has
 * run out is among them until it is sent again or removed: the page lists those only while a choice is kept here.
 */
export const invites = query({
  args: {},
  handler: async (ctx): Promise<Array<{ email: string; access: Access }> | null> => {
    const { identity, org } = await getAuthenticatedOrg(ctx);
    const me = await getOrgUser(ctx, org._id, identity.subject);
    if (org.ownerId !== identity.subject && !(me && canManageTeam(me.role))) return null;
    const rows = await ctx.db
      .query("teamInvites")
      .withIndex("by_organizationId_and_email", (q) => q.eq("organizationId", org._id))
      .take(TEAM_INVITES_MAX);
    return rows.map((row) => ({ email: row.email, access: row.access }));
  },
});

async function inviteFor(ctx: MutationCtx, organizationId: Id<"organizations">, email: string) {
  return await ctx.db
    .query("teamInvites")
    .withIndex("by_organizationId_and_email", (q) => q.eq("organizationId", organizationId).eq("email", email))
    .unique();
}

/**
 * Keep what an admin chose for someone, just before the sign-in service sends the invitation: it is applied when a
 * person with this address joins (clerkWebhooks). Choosing again for the same address replaces it.
 */
export const keepInvite = mutation({
  args: { email: v.string(), access },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    if (!isTeamEmail(args.email)) throw new ConvexError(TEAM_WORDS.badEmail);
    const email = teamEmail(args.email);
    const users = await ctx.db
      .query("users")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(TEAM_MAX);
    if (users.some((user) => teamEmail(user.email) === email)) throw new ConvexError(TEAM_WORDS.alreadyHere);
    const before = await inviteFor(ctx, org._id, email);
    if (before) {
      await ctx.db.patch(before._id, { access: args.access, createdAt: Date.now() });
      return null;
    }
    const open = await ctx.db
      .query("teamInvites")
      .withIndex("by_organizationId_and_email", (q) => q.eq("organizationId", org._id))
      .take(TEAM_INVITES_MAX);
    // Full: what was chosen for links that have run out makes room, and is not counted.
    const now = Date.now();
    const ended = open.length >= TEAM_INVITES_MAX ? open.filter((row) => inviteOver(row.createdAt, now)) : [];
    for (const row of ended) await ctx.db.delete(row._id);
    if (open.length - ended.length >= TEAM_INVITES_MAX) throw new ConvexError(TEAM_WORDS.tooManyInvites);
    await ctx.db.insert("teamInvites", { organizationId: org._id, email, access: args.access, createdAt: now });
    return null;
  },
});

/** Forget what was chosen for an invitation that was cancelled, or never sent. */
export const forgetInvite = mutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    const row = await inviteFor(ctx, org._id, teamEmail(args.email));
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/**
 * Let someone edit, or only look. It takes effect at once. For an admin being lowered the page tells the sign-in
 * service first, so if this then fails they are left with less access, not more. Making someone an admin is the
 * sign-in service's to do: only its message gives that role.
 */
export const setAccess = mutation({
  args: { id: v.id("users"), access: v.union(v.literal("edit"), v.literal("look")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx, "admin");
    const user = await ctx.db.get(args.id);
    if (!user || user.organizationId !== org._id) throw new ConvexError(TEAM_WORDS.notHere);
    if (user.role === "owner" || user.clerkUserId === org.ownerId) throw new ConvexError(TEAM_WORDS.ownerFixed);
    if (user.clerkUserId === identity.subject) throw new ConvexError(TEAM_WORDS.notYourself);
    const viewOnly = args.access === "look";
    await ctx.db.patch(user._id, { viewOnly, role: viewOnly ? "assistant" : "agent" });
    return null;
  },
});
