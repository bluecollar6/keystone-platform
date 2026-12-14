import { internalMutation, query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { backInDueList, isGone, outOfDueList, stillIn } from "./lib/campaignEligibility";
import {
  CAMPAIGN_CHANGED_WHILE_SAVING,
  CAMPAIGNS_MAX,
  PEOPLE_COUNT_MAX,
  REMOVE_RECORDS_MAX,
  campaignNameProblem,
  campaignVersion,
  mayChangeAnyone,
  movesEmails,
  movingEmailsWarning,
  saveChangesFor,
  stepsProblem,
  type PeopleInItRefusal,
  type PeopleShown,
  shownCovers,
} from "./lib/campaignText";
import { refuseOtherWorkspace } from "./lib/otherWorkspace";
import { TAG_STARTS, campaignStartingFrom, startingTag } from "./lib/campaignStart";
import { marketingProblem, marketingProblems } from "./lib/marketingReady";
import { settleAfterClosing } from "./dripProcessor";

export const STEP_TEMPLATE_NOT_HERE =
  "A step uses a template that is not in this workspace (it may have been deleted). Choose another template for that step.";

export { REMOVE_RECORDS_MAX };

const stepValidator = v.object({
  delayDays: v.number(),
  templateId: v.id("emailTemplates"),
  channel: v.union(v.literal("email"), v.literal("sms")),
});
type Step = Doc<"dripCampaigns">["steps"][number];

/**
 * Every step's template must exist and be this workspace's: a step pointing at another workspace's template would
 * email that workspace's words. Reading each one also makes a step-add and that template's delete conflict, so one
 * of them is retried and sees the other.
 */
async function refuseTemplatesNotHere(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  steps: ReadonlyArray<{ templateId: Id<"emailTemplates"> }>,
) {
  for (const templateId of new Set(steps.map((step) => step.templateId))) {
    const template = await ctx.db.get(templateId);
    if (!template || template.organizationId !== organizationId) throw new Error(STEP_TEMPLATE_NOT_HERE);
  }
}

/** The name and emails, refused in plain words when wrong (a field not given is left as it is). */
function refuseProblems(fields: { name?: string; steps?: ReadonlyArray<Step> }) {
  const problem =
    (fields.name !== undefined ? campaignNameProblem(fields.name) : null) ??
    (fields.steps !== undefined ? stepsProblem(fields.steps) : null);
  if (problem) throw new Error(problem);
}

async function ownedCampaign(ctx: MutationCtx, organizationId: Id<"organizations">, id: Id<"dripCampaigns">) {
  const campaign = await ctx.db.get(id);
  if (!campaign || campaign.organizationId !== organizationId || isGone(campaign)) throw new Error("Campaign not found");
  return campaign;
}

/**
 * The workspace's campaigns, newest first, up to `most`, leaving out any being deleted. Stops as soon as it has
 * enough, so it reads only those and the few being deleted among them.
 */
async function keptCampaigns(ctx: QueryCtx, organizationId: Id<"organizations">, most: number) {
  const kept: Doc<"dripCampaigns">[] = [];
  for await (const campaign of ctx.db
    .query("dripCampaigns")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .order("desc")) {
    if (!isGone(campaign)) kept.push(campaign);
    if (kept.length >= most) break;
  }
  return kept;
}

/**
 * The workspace's campaigns, newest first: at most CAMPAIGNS_MAX (the most a workspace keeps), and one more when old
 * data has more, so the list can say only the newest are shown instead of hiding the rest silently.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return await keptCampaigns(ctx, org._id, CAMPAIGNS_MAX + 1);
  },
});

/**
 * Get a single campaign by ID.
 */
export const get = query({
  args: { id: v.id("dripCampaigns") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const campaign = await ctx.db.get(args.id);
    if (!campaign || campaign.organizationId !== org._id || isGone(campaign)) return null;
    return campaign;
  },
});

/**
 * What stops this workspace's campaign emails going out now (the same check every send makes), or null when nothing
 * does: the campaign screens say it at the top, so no agent learns it from silence.
 */
export const sendingProblem = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return marketingProblem(org);
  },
});

/** Everything that stops them, not only the first: the notice at the top of the campaign screens lists it all. */
export const sendingProblems = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return marketingProblems(org);
  },
});

/** The starting tag to save: one tag, or none, and not one that another campaign starts from already. */
async function tagToStart(ctx: MutationCtx, organizationId: Id<"organizations">, typed: string, self?: Id<"dripCampaigns">) {
  const tag = startingTag(typed);
  const other = tag === undefined ? null : await campaignStartingFrom(ctx, organizationId, tag, self);
  if (other) throw new Error(`The tag "${tag}" already starts the campaign "${other.name}". One tag starts one campaign.`);
  return tag;
}

/**
 * Create a new drip campaign. It starts off: nothing is sent until it is turned on.
 */
export const create = mutation({
  args: {
    name: v.string(),
    triggerTag: v.optional(v.string()),
    steps: v.array(stepValidator),
    /** The workspace the form was opened in: refused when another one is signed in to now. */
    workspace: v.optional(v.id("organizations")),
  },
  handler: async (ctx, args) => {
    if (args.workspace !== undefined) refuseOtherWorkspace((await getAuthenticatedOrg(ctx)).org._id, args.workspace);
    const { org } = await getWritableOrg(ctx);
    refuseProblems({ name: args.name, steps: args.steps });
    await refuseTemplatesNotHere(ctx, org._id, args.steps);
    const kept = await keptCampaigns(ctx, org._id, CAMPAIGNS_MAX);
    if (kept.length >= CAMPAIGNS_MAX) {
      throw new Error(`You have ${CAMPAIGNS_MAX} campaigns, the most there can be. Delete one you no longer use first.`);
    }

    return await ctx.db.insert("dripCampaigns", {
      organizationId: org._id,
      name: args.name.trim(),
      triggerTag: args.triggerTag === undefined ? undefined : await tagToStart(ctx, org._id, args.triggerTag),
      steps: args.steps,
      isActive: false,
      createdAt: Date.now(),
    });
  },
});

/**
 * Refuses a save that changes which email people get next, unless what the agent was shown covers everyone it finds
 * now (shownCovers): someone found since, or of a kind not shown, is asked about again. With more records than one
 * check reads, someone is taken to be in it.
 */
async function refuseMovingUnasked(
  ctx: MutationCtx,
  campaign: Doc<"dripCampaigns">,
  next: Doc<"dripCampaigns">["steps"],
  shown: PeopleShown | undefined,
) {
  const records = await ctx.db
    .query("dripEnrollments")
    .withIndex("by_campaignId", (q) => q.eq("campaignId", campaign._id))
    .order("desc")
    .take(PEOPLE_COUNT_MAX + 1);
  const more = records.length > PEOPLE_COUNT_MAX;
  const partWay = new Set<Id<"contacts">>();
  const back = new Set<Id<"contacts">>();
  // Only those it reads are counted, so "more than" is never more than it read.
  for (const record of records.slice(0, PEOPLE_COUNT_MAX)) {
    if (record.status !== "active" && record.status !== "paused") continue;
    const change = saveChangesFor(campaign.steps, next, record.currentStep);
    if (change === "moved") partWay.add(record.contactId);
    if (change === "returning") back.add(record.contactId);
  }
  // Someone with two records is said once, as part-way.
  for (const contactId of partWay) back.delete(contactId);
  const moved = movesEmails(campaign.steps, next);
  if (shownCovers({ people: partWay.size, returning: back.size, more }, shown)) return;
  const refusal: PeopleInItRefusal = {
    code: "people_in_it",
    message: `${movingEmailsWarning(partWay.size, more, back.size, moved)} Nothing was saved.`,
    people: partWay.size,
    returning: back.size,
    moved,
    more,
  };
  throw new ConvexError(refusal);
}

/**
 * Update a drip campaign's name or emails. People already in it keep their place by number: a step they have not
 * reached yet is sent as it is now; if the campaign now ends before their place, they are finished. So a save that
 * moves emails while anyone is in it is refused until the agent was shown them all (`peopleShown`).
 */
export const update = mutation({
  args: {
    id: v.id("dripCampaigns"),
    name: v.optional(v.string()),
    triggerTag: v.optional(v.string()),
    steps: v.optional(v.array(stepValidator)),
    /** campaignVersion of the saved campaign the change was made on: refused if it has been saved since. */
    basedOn: v.optional(v.string()),
    /**
     * Sent by pages from before December 14, 2026, after asking: a yes without numbers, so it counts as shown nobody.
     * Kept so such a page is asked again rather than refused for an argument it does not know is gone.
     */
    peopleKnown: v.optional(v.boolean()),
    /** What the agent was shown about the people in it before choosing to save all the same: covers no one more. */
    peopleShown: v.optional(v.object({ moved: v.number(), returning: v.number(), more: v.boolean() })),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const campaign = await ownedCampaign(ctx, org._id, args.id);
    if (args.basedOn !== undefined && args.basedOn !== campaignVersion(campaign)) {
      throw new Error(CAMPAIGN_CHANGED_WHILE_SAVING);
    }
    refuseProblems({ name: args.name, steps: args.steps });
    if (args.steps) await refuseTemplatesNotHere(ctx, org._id, args.steps);
    // After the version check: one saved somewhere else since is said as that, whoever is in it.
    if (args.steps && mayChangeAnyone(campaign.steps, args.steps)) await refuseMovingUnasked(ctx, campaign, args.steps, args.peopleShown);

    const patch: Partial<Doc<"dripCampaigns">> = {};
    if (args.name !== undefined) patch.name = args.name.trim();
    // Empty takes the starting tag off. Nobody is added by choosing one: only a tag given to a contact after this does.
    if (args.triggerTag !== undefined) patch.triggerTag = await tagToStart(ctx, org._id, args.triggerTag, args.id);
    if (args.steps !== undefined) patch.steps = args.steps;
    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Turn a campaign on or off (`on` given), or the other way round (older callers). Off: nobody is emailed and people
 * in it wait where they are, out of the daily send's due list, each keeping the wait they had left. On: they carry on
 * with that wait, counted from now; someone added while it was off waits their email's full time from now. Turning on
 * checks the campaign as a save would, so old data that is wrong is caught here.
 * The people are updated in scheduled batches (setPeopleDue).
 */
export const toggleActive = mutation({
  args: { id: v.id("dripCampaigns"), on: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const campaign = await ownedCampaign(ctx, org._id, args.id);
    const isActive = args.on ?? !campaign.isActive;
    if (isActive && !campaign.isActive) {
      refuseProblems({ name: campaign.name, steps: campaign.steps });
      await refuseTemplatesNotHere(ctx, org._id, campaign.steps);
    }
    if (isActive !== campaign.isActive) {
      await ctx.db.patch(args.id, { isActive });
      await ctx.scheduler.runAfter(0, internal.campaigns.setPeopleDue, { campaignId: args.id, cursor: null, from: Date.now() });
    }
    return { isActive };
  },
});

/** The most of a campaign's records one batch goes through. */
export const PEOPLE_BATCH = 200;

/**
 * One batch of a campaign's people, set to match whether it is on now (read again in each batch, so a quick
 * off-then-on settles on the last): off, the running people leave the due list, each keeping the wait they had left at
 * `from`; on, those out of it go back with that wait counted from `from`. Schedules the next batch until done.
 */
export const setPeopleDue = internalMutation({
  args: { campaignId: v.id("dripCampaigns"), cursor: v.union(v.string(), v.null()), from: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign) return null;
    const batch = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", args.campaignId))
      .paginate({ numItems: PEOPLE_BATCH, cursor: args.cursor });
    for (const record of batch.page) {
      if (record.status !== "active") continue;
      if (!campaign.isActive && record.nextActionAt !== undefined) {
        await ctx.db.patch(record._id, outOfDueList(record, args.from));
      } else if (campaign.isActive && record.nextActionAt === undefined) {
        await ctx.db.patch(record._id, backInDueList(campaign, record, args.from));
      }
    }
    if (!batch.isDone) {
      await ctx.scheduler.runAfter(0, internal.campaigns.setPeopleDue, { ...args, cursor: batch.continueCursor });
    }
    return null;
  },
});

const stillInWords = (people: number, more: boolean) =>
  `${more ? "At least " : ""}${people === 1 ? "1 person is" : `${people} people are`} still in this campaign. Take them out first, then delete it.`;

/**
 * Delete a campaign nobody is in any more (running or paused, with an email left to get: the same people its page
 * says are in it), with the records of the people who finished it. Up to
 * REMOVE_RECORDS_MAX records it is done at once ({ done: true }); past that the records are deleted in scheduled
 * batches and the campaign last ({ done: false }), and meanwhile it reads as gone everywhere (deletingAt): off the
 * list, and not to be opened, changed, turned on or added to. A batch that finds someone still in it (newer than the
 * records checked here) stops and puts the campaign back, turned off, and the agent is told.
 *
 * `takeOut`: the agent was told how many people are in it and chose to take everyone out and delete, so nobody in it
 * stops the delete. An email already on its way to one of them is still settled in their history.
 */
export const remove = mutation({
  args: { id: v.id("dripCampaigns"), takeOut: v.optional(v.boolean()) },
  handler: async (ctx, args): Promise<{ done: boolean }> => {
    const { org } = await getWritableOrg(ctx);
    const campaign = await ownedCampaign(ctx, org._id, args.id);
    const records = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", args.id))
      .take(REMOVE_RECORDS_MAX + 1);
    const people = new Set(records.filter((record) => stillIn(campaign, record)).map((record) => record.contactId)).size;
    if (people > 0 && !args.takeOut) throw new Error(stillInWords(people, records.length > REMOVE_RECORDS_MAX));
    if (records.length > REMOVE_RECORDS_MAX) {
      await ctx.db.patch(args.id, { isActive: false, deletingAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.campaigns.removeInBatches, {
        campaignId: args.id,
        ...(args.takeOut ? { takeOut: true } : {}),
      });
      return { done: false };
    }
    for (const record of records) await removeRecord(ctx, campaign, record);
    await ctx.db.delete(args.id);
    return { done: true };
  },
});

/** One person's record goes with its campaign; for someone still in it, an email left without an answer is settled first. */
async function removeRecord(ctx: MutationCtx, campaign: Doc<"dripCampaigns">, record: Doc<"dripEnrollments">) {
  if (stillIn(campaign, record)) await settleAfterClosing(ctx, record);
  await ctx.db.delete(record._id);
}

/** One batch of a large campaign's delete (see remove). */
export const removeInBatches = internalMutation({
  args: { campaignId: v.id("dripCampaigns"), takeOut: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const campaign = await ctx.db.get(args.campaignId);
    // Only ever a campaign still marked as being deleted.
    if (!campaign || !isGone(campaign)) return null;
    // Deleted from the front each time, so no cursor is needed.
    const batch = await ctx.db
      .query("dripEnrollments")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", args.campaignId))
      .take(PEOPLE_BATCH);
    if (!args.takeOut && batch.some((record) => stillIn(campaign, record))) {
      const at = Date.now();
      // One tag starts one campaign: another may have been given this one's while it read as gone, and keeps it.
      const tag = campaign.triggerTag;
      const other = tag === undefined ? null : await campaignStartingFrom(ctx, campaign.organizationId, tag, args.campaignId);
      await ctx.db.patch(args.campaignId, { deletingAt: undefined, ...(other ? { triggerTag: undefined } : {}) });
      // It was turned off by the delete: the people still in it keep the wait they had left.
      await ctx.scheduler.runAfter(0, internal.campaigns.setPeopleDue, { campaignId: args.campaignId, cursor: null, from: at });
      await ctx.db.insert("alerts", {
        organizationId: campaign.organizationId,
        type: "system",
        message: `"${campaign.name}" was not deleted: people are still in it. It is back in your campaigns, turned off; records of people who had finished it are already cleared. Take out the people still in it, then delete it again.${
          // No screen shows a starting tag while starting by tag is off.
          other && TAG_STARTS.on ? ` It has no starting tag now: ${tag} starts "${other.name}", and one tag starts one campaign.` : ""
        }`,
        isRead: false,
        place: "campaigns",
        createdAt: at,
      });
      return null;
    }
    for (const record of batch) await removeRecord(ctx, campaign, record);
    if (batch.length < PEOPLE_BATCH) {
      await ctx.db.delete(args.campaignId);
      return null;
    }
    await ctx.scheduler.runAfter(0, internal.campaigns.removeInBatches, args);
    return null;
  },
});
