import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { sendMark, settleAfterClosing } from "./dripProcessor";
import {
  backInDueList,
  dueAt,
  emailProblem,
  heldProblem,
  heldUntil,
  isGone,
  joinProblem,
  outOfDueList,
  pastTheEnd,
  stillIn,
  waitingProblem,
} from "./lib/campaignEligibility";
import { contactsInOrder } from "./contacts";
import { TAG_COUNT_CAP, contactMatches, contactSearchText } from "./lib/contactPaging";
import {
  ADD_TOO_MANY,
  PEOPLE_ADD_MAX,
  PEOPLE_COUNT_MAX,
  PEOPLE_SHOWN,
  WORKSPACE_PROBLEMS,
  joinProblemSentence,
  type JoinProblem,
  type PersonRow,
  type PersonState,
  type PersonToAdd,
  type WaitingProblem,
} from "./lib/campaignText";

export const CAMPAIGN_NOT_FOUND = "Campaign not found";
export const CONTACT_NOT_FOUND = "Contact not found";
export const RECORD_NOT_FOUND = "This person is not in the campaign any more. Reload the page.";
export const NOT_RUNNING = "This person is not getting the emails now, so there is nothing to pause.";
export const NOT_PAUSED = "This person is not paused.";
export const CONTACT_DELETED = "This contact was deleted. Take them out of the campaign instead.";

type Org = Doc<"organizations">;

/** The campaign, only when it is this workspace's and not being deleted. */
async function ourCampaign(ctx: QueryCtx, org: Org, id: Id<"dripCampaigns">): Promise<Doc<"dripCampaigns">> {
  const campaign = await ctx.db.get(id);
  if (!campaign || campaign.organizationId !== org._id || isGone(campaign)) throw new Error(CAMPAIGN_NOT_FOUND);
  return campaign;
}

/** The contact, only when it is this workspace's and not deleted. */
async function ourContact(ctx: QueryCtx, org: Org, id: Id<"contacts">): Promise<Doc<"contacts">> {
  const contact = await ctx.db.get(id);
  if (!contact || contact.organizationId !== org._id || contact.deletedAt) throw new Error(CONTACT_NOT_FOUND);
  return contact;
}

/**
 * A person's record in a campaign, with its campaign and contact, each checked to be this workspace's: the record's
 * own workspace, the campaign's and the contact's. The contact is null only when it is gone altogether.
 */
async function ourRecord(ctx: QueryCtx, org: Org, id: Id<"dripEnrollments">) {
  const record = await ctx.db.get(id);
  if (!record || record.organizationId !== org._id) throw new Error(RECORD_NOT_FOUND);
  const campaign = await ourCampaign(ctx, org, record.campaignId);
  const contact = await ctx.db.get(record.contactId);
  if (contact && contact.organizationId !== org._id) throw new Error(CONTACT_NOT_FOUND);
  return { record, campaign, contact };
}

/**
 * Put a contact in a campaign, from its first email; the caller has checked joinProblem. The first email is due its
 * wait after now and goes at the first morning's send at or after that; in a campaign that is off, not until it is on.
 * `startedByTag`: the starting tag that put them in (lib/campaignStart), when it was not the agent by hand.
 */
export async function insertRecord(
  ctx: MutationCtx,
  org: Org,
  campaign: Doc<"dripCampaigns">,
  contactId: Id<"contacts">,
  startedByTag?: string,
) {
  const now = Date.now();
  // Their record from before the campaign was made shorter, past its end, is closed as what it reads as: finished. So
  // if the campaign is made longer again, they are never in it twice.
  for await (const record of ctx.db.query("dripEnrollments").withIndex("by_contactId", (q) => q.eq("contactId", contactId))) {
    if (record.campaignId !== campaign._id || (record.status !== "active" && record.status !== "paused")) continue;
    await ctx.db.patch(record._id, { status: "completed", endedAs: "finished", nextActionAt: undefined, waitLeftMs: undefined, held: undefined });
    await settleAfterClosing(ctx, record);
  }
  return await ctx.db.insert("dripEnrollments", {
    organizationId: org._id,
    campaignId: campaign._id,
    contactId,
    status: "active",
    currentStep: 0,
    nextActionAt: dueAt(campaign, 0, now),
    ...(startedByTag !== undefined ? { startedByTag } : {}),
    enrolledAt: now,
  });
}

/**
 * Add one contact to a campaign. Refused, in words, when they cannot get campaign emails (the shared check, the same
 * the daily send makes) or are in it already. A campaign that is off can be filled: its people wait until it is on.
 */
export const enroll = mutation({
  args: { campaignId: v.id("dripCampaigns"), contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const campaign = await ourCampaign(ctx, org, args.campaignId);
    const contact = await ourContact(ctx, org, args.contactId);
    const problem = await joinProblem(ctx, org._id, campaign._id, contact);
    if (problem) throw new Error(joinProblemSentence(contact.primaryName, problem));
    return await insertRecord(ctx, org, campaign, contact._id);
  },
});

/**
 * Add several contacts at once (at most PEOPLE_ADD_MAX). Each who can get the emails is added; the rest are listed
 * back with why, one deleted since they were ticked included. Any contact not this workspace's refuses the whole
 * request, and nothing is added.
 */
export const enrollMany = mutation({
  args: { campaignId: v.id("dripCampaigns"), contactIds: v.array(v.id("contacts")) },
  handler: async (ctx, args): Promise<{ added: number; refused: Array<{ contactId: Id<"contacts">; name: string; problem: JoinProblem }> }> => {
    const { org } = await getWritableOrg(ctx);
    const ids = [...new Set(args.contactIds)];
    if (ids.length > PEOPLE_ADD_MAX) throw new Error(ADD_TOO_MANY);
    const campaign = await ourCampaign(ctx, org, args.campaignId);
    const contacts = [];
    for (const id of ids) {
      const contact = await ctx.db.get(id);
      if (!contact || contact.organizationId !== org._id) throw new Error(CONTACT_NOT_FOUND);
      contacts.push(contact);
    }
    let added = 0;
    const refused: Array<{ contactId: Id<"contacts">; name: string; problem: JoinProblem }> = [];
    for (const contact of contacts) {
      const problem = contact.deletedAt ? "deleted" : await joinProblem(ctx, org._id, campaign._id, contact);
      if (problem) {
        refused.push({ contactId: contact._id, name: contact.primaryName, problem });
        continue;
      }
      await insertRecord(ctx, org, campaign, contact._id);
      added++;
    }
    return { added, refused };
  },
});

/** The most of one contact's campaign records, or one campaign's people, a list returns. */
export const ENROLLMENTS_LIST_MAX = 200;

/**
 * List enrollments for a specific contact: only when the contact is this workspace's (checked before anything else
 * is read), newest first.
 */
export const listByContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) return [];

    return await ctx.db
      .query("dripEnrollments")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .order("desc")
      .take(ENROLLMENTS_LIST_MAX);
  },
});

/**
 * List enrollments for a specific campaign: only when the campaign is this workspace's (checked before anything
 * else is read), newest first.
 */
export const listByCampaign = query({
  args: { campaignId: v.id("dripCampaigns") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.organizationId !== org._id || isGone(campaign)) return [];

    return await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", args.campaignId))
      .order("desc")
      .take(ENROLLMENTS_LIST_MAX);
  },
});

/**
 * Where a record stands. Completed is both "had every email" and "taken out", told apart by how it ended (kept on the
 * record, so adding an email later does not turn one into the other; older records without it are told apart by
 * whether they reached the end). Someone running or paused past the campaign's last email (it was made shorter) has
 * had every email: the next run, or letting them go on, only records it.
 */
function stateOf(record: Doc<"dripEnrollments">, campaign: Doc<"dripCampaigns">): PersonState {
  if (record.status === "unsubscribed") return "unsubscribed";
  if (record.status === "completed") return record.endedAs ?? (pastTheEnd(campaign, record) ? "finished" : "taken_out");
  if (pastTheEnd(campaign, record)) return "finished";
  return record.status === "active" ? "in" : "paused";
}

/**
 * One record for each person, newest first: someone taken out and added again is one person, where they stand now. A
 * record still running is never left out (old data may hold two for one person, and both would send).
 */
function onePerPerson(records: Doc<"dripEnrollments">[], campaign: Doc<"dripCampaigns">): Doc<"dripEnrollments">[] {
  const running = new Set(records.filter((record) => stillIn(campaign, record)).map((record) => record.contactId));
  const seen = new Set<Id<"contacts">>();
  return records.filter((record) => {
    if (stillIn(campaign, record)) return true;
    if (running.has(record.contactId) || seen.has(record.contactId)) return false;
    seen.add(record.contactId);
    return true;
  });
}

/** Whether the email this person is on was started and never settled: its history row still carries the send's mark. */
export async function unsettled(ctx: QueryCtx, record: Doc<"dripEnrollments">): Promise<boolean> {
  const mark = sendMark(record._id, record.currentStep);
  return (await ctx.db.query("communications").withIndex("by_externalId", (q) => q.eq("externalId", mark)).first()) !== null;
}

/**
 * A campaign's people for its page (each person once): the newest PEOPLE_SHOWN added, with where they stand and, for those still
 * in it, anything that would stop their next email (the check the daily send makes, so a row never promises a morning
 * on which nothing would go); those still running counted by it over the rows shown, the whole workspace's problems
 * left to the notice; and counts by state over the newest PEOPLE_COUNT_MAX records (complete is false past that).
 * Null for a campaign that is not this workspace's.
 */
export const people = query({
  args: { campaignId: v.id("dripCampaigns") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.organizationId !== org._id || isGone(campaign)) return null;

    const records = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", args.campaignId))
      .order("desc")
      .take(PEOPLE_COUNT_MAX + 1);
    const counted = onePerPerson(records.slice(0, PEOPLE_COUNT_MAX), campaign);
    const counts: Record<PersonState, number> = { in: 0, paused: 0, finished: 0, taken_out: 0, unsubscribed: 0 };
    for (const record of counted) counts[stateOf(record, campaign)]++;

    // Each template the campaign uses is read once, however many people wait on it.
    const templates = new Map<Id<"emailTemplates">, Promise<Doc<"emailTemplates"> | null>>();
    const readTemplate = (id: Id<"emailTemplates">) => {
      const read = templates.get(id) ?? ctx.db.get(id);
      templates.set(id, read);
      return read;
    };
    const run = await ctx.db.query("dripRuns").first();
    const rows: PersonRow[] = [];
    for (const record of counted.slice(0, PEOPLE_SHOWN)) {
      const found = await ctx.db.get(record.contactId);
      const contact = found && found.organizationId === org._id && !found.deletedAt ? found : null;
      const state = stateOf(record, campaign);
      const running = state === "in" || state === "paused";
      const problem = running
        ? ((await waitingProblem(ctx, org, campaign.steps[record.currentStep], contact, readTemplate)).problem ?? heldProblem(record))
        : null;
      const why = running && record.held?.step === record.currentStep ? record.held.why : null;
      rows.push({
        _id: record._id,
        contactId: record.contactId,
        name: contact?.primaryName ?? null,
        email: contact?.primaryEmail ?? null,
        state,
        emailNumber: record.currentStep + 1,
        nextActionAt: record.nextActionAt ?? null,
        enrolledAt: record.enrolledAt,
        problem,
        triedAgain: why === "refused" || why === "busy" ? why : null,
        unsettled: running && (await unsettled(ctx, record)),
        // Only when nothing else would stop it: a hold is not why someone without an address waits.
        heldUntil: state === "in" && campaign.isActive && !problem ? heldUntil(run, record) : null,
        unconfirmed: (record.unconfirmedSteps ?? []).map((step) => step + 1).sort((one, two) => one - two),
      });
    }
    // Why people still running are waiting, counted over the rows shown (each needs its contact read). Not the paused
    // (nothing is due to them) nor the unsubscribed (they are leaving, not waiting), nor one whose email was started.
    const waiting: Partial<Record<WaitingProblem, number>> = {};
    for (const { state, problem, unsettled: started } of rows) {
      if (state !== "in" || started || !problem || problem === "unsubscribed" || WORKSPACE_PROBLEMS.has(problem)) continue;
      waiting[problem] = (waiting[problem] ?? 0) + 1;
    }
    return { rows, counts, waiting, complete: records.length <= PEOPLE_COUNT_MAX, more: counted.length > PEOPLE_SHOWN };
  },
});

/** The most of a campaign's records read to leave out the people in it and mark those who were. */
export const BEFORE_RECORDS_MAX = 4000;
/** In a campaign with more records than that, the most people looked up one by one instead, in one search. */
const ASKED_ONE_BY_ONE_MAX = 500;

/** Whether one contact is in the campaign now, or was before, from that contact's own records. */
async function standing(ctx: QueryCtx, campaign: Doc<"dripCampaigns">, contactId: Id<"contacts">): Promise<"in" | "before" | null> {
  let was = false;
  for await (const record of ctx.db.query("dripEnrollments").withIndex("by_contactId", (q) => q.eq("contactId", contactId))) {
    if (record.campaignId !== campaign._id) continue;
    if (stillIn(campaign, record)) return "in";
    was = true;
  }
  return was ? "before" : null;
}

/**
 * The people "Add people" finds, by name or email, by tag, or both: at most PEOPLE_ADD_MAX, by name, each with why
 * they cannot be added (the shared check) and whether they were in the campaign before. People in it now are left
 * out, so the next ones come up once these are added. Looks through the first TAG_COUNT_CAP contacts by name; `more`
 * when there are others past those listed. Adding makes every check again. However many records the campaign has,
 * someone who was in it before is always marked: past BEFORE_RECORDS_MAX, each person found is looked up.
 */
export const toAdd = query({
  args: { campaignId: v.id("dripCampaigns"), search: v.optional(v.string()), tag: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ people: PersonToAdd[]; more: boolean } | null> => {
    const { org } = await getAuthenticatedOrg(ctx);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.organizationId !== org._id || isGone(campaign)) return null;
    const search = contactSearchText(args.search ?? "");
    if (!search?.trim() && !args.tag) return { people: [], more: false };

    const inIt = new Set<Id<"contacts">>();
    const before = new Set<Id<"contacts">>();
    const records = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", campaign._id))
      .order("desc")
      .take(BEFORE_RECORDS_MAX + 1);
    const allRead = records.length <= BEFORE_RECORDS_MAX;
    for (const record of records) (stillIn(campaign, record) ? inIt : before).add(record.contactId);

    const people: PersonToAdd[] = [];
    let read = 0;
    let asked = 0;
    for await (const contact of contactsInOrder(ctx, org._id, "name")) {
      if (read >= TAG_COUNT_CAP) return { people, more: true };
      read++;
      if (inIt.has(contact._id) || !contactMatches(contact, { search, tag: args.tag })) continue;
      if (!allRead) {
        if (asked >= ASKED_ONE_BY_ONE_MAX) return { people, more: true };
        asked++;
        const stands = await standing(ctx, campaign, contact._id);
        if (stands === "in") continue;
        if (stands === "before") before.add(contact._id);
      }
      if (people.length >= PEOPLE_ADD_MAX) return { people, more: true };
      people.push({
        _id: contact._id,
        name: contact.primaryName,
        email: contact.primaryEmail?.trim() || null,
        problem: await emailProblem(ctx, org._id, contact),
        before: before.has(contact._id),
      });
    }
    return { people, more: false };
  },
});

/** Pause a person: no more emails until they are let go on, from where they stopped. */
export const pause = mutation({
  args: { id: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { record } = await ourRecord(ctx, org, args.id);
    if (record.status !== "active") throw new Error(NOT_RUNNING);
    await ctx.db.patch(record._id, { status: "paused" });
  },
});

/**
 * Let a paused person go on, from the email they stopped at: due when it was due, so one whose date has passed gets
 * it at the next morning's send. Refused, in words, when they cannot get campaign emails now (the shared check).
 */
export const resume = mutation({
  args: { id: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { record, campaign, contact } = await ourRecord(ctx, org, args.id);
    if (record.status !== "paused") throw new Error(NOT_PAUSED);
    if (!contact || contact.deletedAt) throw new Error(CONTACT_DELETED);
    const problem = await emailProblem(ctx, org._id, contact);
    if (problem) throw new Error(joinProblemSentence(contact.primaryName, problem));
    // In a campaign that is off they stay out of the due list, with the wait they had left, until it is turned on.
    const now = Date.now();
    const due = campaign.isActive ? backInDueList(campaign, record, now) : outOfDueList(record, now);
    await ctx.db.patch(record._id, { status: "active", ...due, failedSends: undefined, held: undefined });
  },
});

/**
 * Take a person out: they get no more emails from this campaign. Taking out someone already out changes nothing.
 * They can be added again later, from the first email.
 */
export const cancel = mutation({
  args: { id: v.id("dripEnrollments") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const { record } = await ourRecord(ctx, org, args.id);
    if (record.status !== "active" && record.status !== "paused") return;
    await ctx.db.patch(record._id, {
      status: "completed",
      endedAs: "taken_out",
      nextActionAt: undefined,
      waitLeftMs: undefined,
      failedSends: undefined,
      held: undefined,
    });
    await settleAfterClosing(ctx, record);
  },
});
