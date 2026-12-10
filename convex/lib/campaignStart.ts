import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { insertRecord, unsettled } from "../enrollments";
import { isGone, joinProblem, stillIn } from "./campaignEligibility";
import { CAMPAIGNS_MAX, type TagEffect } from "./campaignText";
import { OPEN_HOUSE_TAG, cleanTags, tagKey } from "./tagText";

/**
 * A campaign's starting tag: an agent gives one contact that tag by hand, and the contact goes into the campaign.
 *
 * OFF until the shared check asks whether a person agreed to marketing emails, and the contact's page says what the
 * tag did. Until then no tag starts or stops anything (an object, so a test can turn it on).
 */
export const TAG_STARTS = { on: false };

/** The campaign's own starting tag as saved: one tag, or none. Refused in plain words. */
export function startingTag(typed: string): string | undefined {
  const tags = cleanTags([typed]);
  if (tags.length > 1) throw new Error("A campaign starts from one tag. Choose one.");
  return tags[0];
}

/** One tag starts one campaign: the other campaign that already starts from it, or null. */
export async function campaignStartingFrom(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  tag: string,
  except?: Id<"dripCampaigns">,
): Promise<Doc<"dripCampaigns"> | null> {
  for await (const campaign of ctx.db
    .query("dripCampaigns")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))) {
    if (campaign._id === except || isGone(campaign) || campaign.triggerTag === undefined) continue;
    if (tagKey(campaign.triggerTag) === tagKey(tag)) return campaign;
  }
  return null;
}

/**
 * What saving one contact's tags did in the campaigns that start from a tag. Called only where an agent saves one
 * contact by hand (contacts.create, update, updateTags), after the contact is saved: never from an import, a rename
 * or merge of tags, an open house sign-in (nothing typed on a public page starts a campaign), or a change to a
 * campaign, so nobody is ever put in a campaign in bulk. It never refuses: the tags are saved whatever a campaign makes of them.
 *
 * - A tag new on this contact puts them in the campaign that starts from it, if it is on and the shared check lets
 *   them in. Someone who was ever in it before (finished, taken out, unsubscribed) is not started again.
 * - The tag taken off before their first email was started takes them out again, as if it had never been there.
 * "Open House" starts nothing, here or anywhere: open house visitors get it without having asked for anything. To be
 * decided, and said on the screen, when starting by tag is switched on.
 */
export async function tagsSaved(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  contactId: Id<"contacts">,
  before: readonly string[],
): Promise<TagEffect[]> {
  if (!TAG_STARTS.on) return [];
  const contact = await ctx.db.get(contactId);
  if (!contact || contact.organizationId !== org._id || contact.deletedAt) return [];
  const had = new Set(before.map(tagKey));
  const has = new Set((contact.tags ?? []).map(tagKey));
  const given = new Set([...has].filter((tag) => !had.has(tag)));
  const gone = new Set([...had].filter((tag) => !has.has(tag)));
  given.delete(tagKey(OPEN_HOUSE_TAG));
  if (given.size === 0 && gone.size === 0) return [];

  const effects: TagEffect[] = [];
  const records = await ctx.db.query("dripEnrollments").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect();

  if (gone.size > 0) {
    for (const record of records) {
      if (record.startedByTag === undefined) continue;
      const campaign = await ctx.db.get(record.campaignId);
      if (!campaign || campaign.organizationId !== org._id || isGone(campaign) || !stillIn(campaign, record)) continue;
      // The tag that started them, by the name it has now: a rename changed the contact and the campaign, not the record.
      const tag = had.has(tagKey(record.startedByTag)) ? record.startedByTag : campaign.triggerTag;
      if (tag === undefined || !gone.has(tagKey(tag))) continue;
      const about = { campaignId: campaign._id, campaign: campaign.name, tag };
      if (record.currentStep > 0 || record.retrying || record.unconfirmedSteps?.length || (await unsettled(ctx, record))) {
        effects.push({ ...about, is: "stays" });
        continue;
      }
      await ctx.db.delete(record._id);
      effects.push({ ...about, is: "taken_out" });
    }
  }

  if (given.size > 0) {
    const campaigns = await ctx.db
      .query("dripCampaigns")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(CAMPAIGNS_MAX * 2);
    // One tag starts one campaign: with two (a rename brought them together), the one made first.
    const started = new Set<string>();
    for (const campaign of campaigns) {
      const tag = campaign.triggerTag;
      if (tag === undefined || isGone(campaign) || !given.has(tagKey(tag)) || started.has(tagKey(tag))) continue;
      started.add(tagKey(tag));
      const about = { campaignId: campaign._id, campaign: campaign.name, tag };
      const why = !campaign.isActive
        ? ("campaign_off" as const)
        : ((await joinProblem(ctx, org._id, campaign._id, contact)) ??
          (records.some((record) => record.campaignId === campaign._id) ? ("had_before" as const) : null));
      if (why) {
        effects.push({ ...about, is: "not_started", why });
        continue;
      }
      const record = await ctx.db.get(await insertRecord(ctx, org, campaign, contactId, tag));
      effects.push({ ...about, is: "started", firstEmailDue: record?.nextActionAt ?? null });
    }
  }
  return effects;
}
