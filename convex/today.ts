import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { OPEN_HOUSE_VISITS_MAX, agentToday, visitDateLabel } from "./lib/openHouseVisits";
import { formatShowingWhen } from "./lib/showings";
import { OPEN_HOUSES_SHOWN, SHOWINGS_SHOWN, TICKED_SHOWINGS_READ, firstOpenHouseDay } from "./lib/todayFollowUps";

/**
 * Today's "To get back to" (A13). Everything is read by an index of this workspace's own rows, a bounded number:
 * at most TICKED_SHOWINGS_READ + 1 showings and OPEN_HOUSE_VISITS_MAX + 1 visits, and each house once. A house that is
 * archived or gone is left out and never uses up a place. Showings and open houses each have their own limit and their
 * own count of the rest. Nothing here sends anything.
 */

const showingRow = v.object({
  kind: v.literal("showing"),
  showingId: v.id("propertyShowings"),
  propertyId: v.id("properties"),
  address: v.string(),
  showingAgent: v.optional(v.string()),
  brokerage: v.optional(v.string()),
  /** "December 10, 2026, 2:00 PM" */
  when: v.string(),
  /** For Done: the showing as the screen saw it. */
  updatedAt: v.number(),
});

const openHouseRow = v.object({
  kind: v.literal("openHouse"),
  propertyId: v.id("properties"),
  address: v.string(),
  visitedOn: v.string(),
  /** "Saturday, December 12, 2026" */
  day: v.string(),
  /** How many came; null when the read stopped part way through that day, so a count would be wrong. */
  people: v.union(v.number(), v.null()),
  /** Set when it was marked done and people were added after: how many (null when that could not be counted). */
  addedSinceDone: v.optional(v.union(v.number(), v.null())),
});

/** How many are past the rows shown; `maybe`: the read stopped at its limit, so there may be others it never saw. */
const rest = v.object({ count: v.number(), maybe: v.boolean() });

export const followUps = query({
  args: { today: v.optional(v.string()) },
  returns: v.object({ rows: v.array(v.union(showingRow, openHouseRow)), moreShowings: rest, moreOpenHouses: rest }),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const today = agentToday(args.today, Date.now());

    // The house, when it is this workspace's and still in use (not archived). Each is read once.
    const houses = new Map<Id<"properties">, Doc<"properties"> | null>();
    const liveHouse = async (id: Id<"properties">) => {
      const known = houses.get(id);
      if (known !== undefined) return known;
      const property = await ctx.db.get(id);
      const live = property && property.organizationId === org._id && property.archivedAt === undefined ? property : null;
      houses.set(id, live);
      return live;
    };

    // Showings still ticked, oldest first. Those on archived houses are passed over, so they never hide a live one.
    const ticked = await ctx.db
      .query("propertyShowings")
      .withIndex("by_organizationId_and_followUp_and_date_and_time", (q) => q.eq("organizationId", org._id).eq("followUp", true))
      .take(TICKED_SHOWINGS_READ + 1);
    const showings = [];
    for (const showing of ticked.slice(0, TICKED_SHOWINGS_READ)) {
      const house = await liveHouse(showing.propertyId);
      if (!house) continue;
      showings.push({
        kind: "showing" as const,
        showingId: showing._id,
        propertyId: house._id,
        address: house.address,
        ...(showing.showingAgent ? { showingAgent: showing.showingAgent } : {}),
        ...(showing.brokerage ? { brokerage: showing.brokerage } : {}),
        when: formatShowingWhen(showing),
        updatedAt: showing.updatedAt,
      });
    }

    // Open houses of the last two weeks, read newest first: who came, per house and day.
    // WHEN THE ONLINE SIGN-IN PAGE IS SWITCHED ON: count its sign-ins here too. They write no openHouseVisits row
    // (convex/openHouse.ts), so today only visitors typed in from the paper sheet are counted.
    const visits = await ctx.db
      .query("openHouseVisits")
      .withIndex("by_organizationId_and_visitedOn", (q) => q.eq("organizationId", org._id).gte("visitedOn", firstOpenHouseDay(today)).lte("visitedOn", today))
      .order("desc")
      .take(OPEN_HOUSE_VISITS_MAX + 1);
    const stopped = visits.length > OPEN_HOUSE_VISITS_MAX;
    // The day the read stopped in: its open houses are listed without a count, which would be short.
    const cutDay = stopped && visits[OPEN_HOUSE_VISITS_MAX].visitedOn === visits[OPEN_HOUSE_VISITS_MAX - 1].visitedOn ? visits[OPEN_HOUSE_VISITS_MAX].visitedOn : null;
    const groups = new Map<string, { propertyId: Id<"properties">; visitedOn: string; addedAt: number[] }>();
    for (const visit of visits.slice(0, OPEN_HOUSE_VISITS_MAX)) {
      const key = `${visit.propertyId}:${visit.visitedOn}`;
      const group = groups.get(key) ?? { propertyId: visit.propertyId, visitedOn: visit.visitedOn, addedAt: [] };
      group.addedAt.push(visit.createdAt);
      groups.set(key, group);
    }
    const openHouses = [];
    for (const group of groups.values()) {
      const house = await liveHouse(group.propertyId);
      if (!house) continue;
      const done = await markFor(ctx, org._id, group.propertyId, group.visitedOn);
      // Done covers the people who were on the list when it was pressed. Anyone typed in later brings it back.
      const added = done ? group.addedAt.filter((at) => at > done.doneAt).length : 0;
      if (done && added === 0) continue;
      const cut = group.visitedOn === cutDay;
      openHouses.push({
        kind: "openHouse" as const,
        propertyId: house._id,
        address: house.address,
        visitedOn: group.visitedOn,
        day: visitDateLabel(group.visitedOn),
        people: cut ? null : group.addedAt.length,
        ...(done ? { addedSinceDone: cut ? null : added } : {}),
      });
    }
    // Shown oldest first: those are the next to leave the two weeks.
    openHouses.sort((a, b) => (a.visitedOn === b.visitedOn ? a.address.localeCompare(b.address) : a.visitedOn < b.visitedOn ? -1 : 1));

    return {
      rows: [...showings.slice(0, SHOWINGS_SHOWN), ...openHouses.slice(0, OPEN_HOUSES_SHOWN)],
      moreShowings: { count: Math.max(0, showings.length - SHOWINGS_SHOWN), maybe: ticked.length > TICKED_SHOWINGS_READ },
      moreOpenHouses: { count: Math.max(0, openHouses.length - OPEN_HOUSES_SHOWN), maybe: stopped },
    };
  },
});

/** The Done mark on one house's open house day, if any (there is at most one). */
async function markFor(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">, propertyId: Id<"properties">, visitedOn: string) {
  return await ctx.db
    .query("openHouseFollowUps")
    .withIndex("by_organizationId_and_propertyId_and_visitedOn", (q) =>
      q.eq("organizationId", organizationId).eq("propertyId", propertyId).eq("visitedOn", visitedOn),
    )
    .first();
}

const openHouseDay = { propertyId: v.id("properties"), visitedOn: v.string() };

/**
 * Mark an open house's follow-up done (Today's Done): it covers everyone on that day's list now. Pressed again after
 * more people were added, the mark moves to now. `ok: false` when nobody is on that day's list any more. Returns the
 * mark and the one it replaced, for Undo.
 */
export const openHouseFollowedUp = mutation({
  args: openHouseDay,
  returns: v.union(
    v.object({ ok: v.literal(true), doneAt: v.number(), before: v.union(v.number(), v.null()) }),
    v.object({ ok: v.literal(false) }),
  ),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await ctx.db.get(args.propertyId);
    if (!property || property.organizationId !== org._id) throw new Error("Property not found");
    const visit = await ctx.db
      .query("openHouseVisits")
      .withIndex("by_propertyId_and_visitedOn", (q) => q.eq("propertyId", property._id).eq("visitedOn", args.visitedOn))
      .first();
    if (!visit) return { ok: false as const };
    const mark = await markFor(ctx, org._id, property._id, args.visitedOn);
    if (mark) {
      const doneAt = Math.max(Date.now(), mark.doneAt + 1);
      await ctx.db.patch(mark._id, { doneAt, doneBy: identity.subject });
      return { ok: true as const, doneAt, before: mark.doneAt };
    }
    const doneAt = Date.now();
    await ctx.db.insert("openHouseFollowUps", {
      organizationId: org._id,
      propertyId: property._id,
      visitedOn: args.visitedOn,
      doneAt,
      doneBy: identity.subject,
    });
    return { ok: true as const, doneAt, before: null };
  },
});

/**
 * Undo Done on an open house: the mark goes back to the one it replaced, or off. `ok: false` when it was marked done
 * again somewhere else since: that newer mark is left alone.
 */
export const openHouseFollowUpUndo = mutation({
  args: { ...openHouseDay, doneAt: v.number(), before: v.union(v.number(), v.null()) },
  returns: v.object({ ok: v.boolean() }),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const mark = await markFor(ctx, org._id, args.propertyId, args.visitedOn);
    if (!mark) return { ok: true };
    if (mark.doneAt !== args.doneAt) return { ok: false };
    if (args.before !== null && args.before < mark.doneAt) await ctx.db.patch(mark._id, { doneAt: args.before, doneBy: identity.subject });
    else await ctx.db.delete(mark._id);
    return { ok: true };
  },
});
