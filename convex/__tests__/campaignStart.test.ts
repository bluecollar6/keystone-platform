import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { TAG_STARTS } from "../lib/campaignStart";
import { writeAddress } from "../lib/emailOptOut";
import { TAG_RENAME } from "../lib/tagText";
import { sendMark } from "../dripProcessor";
import { TAG_CHANGE_FIRST_ROWS } from "../tags";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, signInOnline } from "./helpers.test";

/** A campaign's starting tag. It is switched off in the product for now (TAG_STARTS): these tests switch it on. */
beforeEach(() => {
  TAG_STARTS.on = true;
});
afterEach(() => {
  TAG_STARTS.on = false;
  vi.useRealTimers();
});

const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const helper = t.withIdentity(makeIdentity("org_a", "user_helper"));
  const make = async (as: typeof a, name: string, triggerTag?: string) => {
    const templateId = await as.mutation(api.templates.create, { name, subject: "Hi", body: "<p>Hello</p>" });
    const id = await as.mutation(api.campaigns.create, {
      name,
      ...(triggerTag === undefined ? {} : { triggerTag }),
      steps: [{ delayDays: 0, templateId, channel: "email" }, { delayDays: 3, templateId, channel: "email" }],
    });
    await t.run((ctx) => ctx.db.patch(id, { isActive: true }));
    return id;
  };
  const campaign = await make(a, "New buyer welcome", "Buyer");
  const ana = await createTestContact(t, orgA, { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test", tags: ["VIP"] });
  const records = () => t.run((ctx) => ctx.db.query("dripEnrollments").collect());
  const tag = (id: Id<"contacts">, ...tags: string[]) => a.mutation(api.contacts.updateTags, { id, tags });
  return { t, orgA, orgB, a, b, helper, make, campaign, ana, records, tag };
}
const about = (campaignId: Id<"dripCampaigns">) => ({ campaignId, campaign: "New buyer welcome", tag: "Buyer" });

describe("a tag given to one contact by hand puts them in the campaign that starts from it", () => {
  it("on their tags, on the contact form, and on a new contact; the first email is due its wait from now, and the save says so", async () => {
    const s = await setup();
    const effect = await s.tag(s.ana, "VIP", "buyer");
    expect(effect).toEqual([{ ...about(s.campaign), is: "started", firstEmailDue: expect.any(Number) }]);
    const bo = await createTestContact(s.t, s.orgA, { primaryName: "Bo Lee", primaryEmail: "bo@example.test" });
    expect(await s.a.mutation(api.contacts.update, { id: bo, tags: ["Buyer"], notes: "Called" })).toEqual([
      expect.objectContaining({ is: "started" }),
    ]);
    const cy = (await s.a.mutation(api.contacts.create, { primaryName: "Cy Park", primaryEmail: "cy@example.test", tags: ["Buyer"] })) as Id<"contacts">;
    expect((await s.records()).map((record) => [record.contactId, record.status, record.currentStep, record.startedByTag])).toEqual([
      [s.ana, "active", 0, "Buyer"],
      [bo, "active", 0, "Buyer"],
      [cy, "active", 0, "Buyer"],
    ]);
    for (const record of await s.records()) expect(Math.abs(record.nextActionAt! - Date.now())).toBeLessThan(60_000);
  });

  it("only a tag new on that contact: saving someone who has it already starts nothing", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.patch(s.ana, { tags: ["Buyer"] }));
    expect(await s.tag(s.ana, "Buyer", "VIP")).toBeNull();
    expect(await s.a.mutation(api.contacts.update, { id: s.ana, tags: ["Buyer", "VIP"], notes: "x" })).toBeNull();
    expect(await s.a.mutation(api.contacts.update, { id: s.ana, notes: "y" })).toBeNull();
    expect(await s.records()).toEqual([]);
  });

  it("a check that says no never stops the tag being saved, and says why", async () => {
    const s = await setup();
    const why = async (id: Id<"contacts">, expected: string) => {
      expect(await s.tag(id, "Buyer")).toEqual([{ ...about(s.campaign), is: "not_started", why: expected }]);
      expect((await s.t.run((ctx) => ctx.db.get(id)))?.tags).toEqual(["Buyer"]);
    };
    const person = (name: string) => createTestContact(s.t, s.orgA, { primaryName: name, primaryEmail: `${name.toLowerCase()}@example.test` });
    const [noEmail, unsubscribed, stopped, bounced, off] = [await person("No"), await person("Un"), await person("St"), await person("Bo"), await person("Of")];
    await s.t.run(async (ctx) => {
      await ctx.db.patch(noEmail, { primaryEmail: undefined });
      await ctx.db.patch(unsubscribed, { unsubscribed: true });
      await writeAddress(ctx, s.orgA, "st@example.test", { decision: "stopped", source: "agent" }, { createdAt: 1 });
      await ctx.db.patch(bounced, { emailBounces: [{ address: "bo@example.test", at: 1, type: "permanent" }] });
    });
    await why(noEmail, "no_email");
    await why(unsubscribed, "unsubscribed");
    await why(stopped, "stopped");
    await why(bounced, "bounced");
    await s.t.run((ctx) => ctx.db.patch(s.campaign, { isActive: false }));
    await why(off, "campaign_off");
    expect(await s.records()).toEqual([]);
  });
});

describe("what a starting tag must never do", () => {
  it("1. enrol anyone in bulk: not choosing the tag, turning the campaign on, importing a file, or renaming or merging a tag", async () => {
    const s = await setup();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const settle = () => s.t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1));
    for (let at = 0; at < 5; at++) {
      await createTestContact(s.t, s.orgA, { primaryName: `P${at}`, primaryEmail: `p${at}@example.test`, tags: ["Seller", "Investor"] });
    }
    const other = await s.make(s.a, "Sellers");
    await s.a.mutation(api.campaigns.update, { id: other, triggerTag: "Seller" });
    await s.a.mutation(api.campaigns.toggleActive, { id: other, on: false });
    await s.a.mutation(api.campaigns.toggleActive, { id: other, on: true });
    await settle();
    // Renamed to, and merged into, a tag that starts a campaign.
    await s.a.mutation(api.tags.rename, { oldName: "Investor", newName: "Buyer" });
    await settle();
    await s.a.mutation(api.contactImport.importBatch, {
      contacts: [
        { primaryName: "File One", primaryEmail: "one@example.test", tags: ["Buyer"] },
        { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test", tags: ["Buyer"] },
      ],
      duplicateAction: "merge",
    });
    expect((await s.t.run((ctx) => ctx.db.get(s.ana)))?.tags).toEqual(["VIP", "Buyer"]);
    await settle();
    expect(await s.records()).toEqual([]);
  });

  it("2. start anyone who was ever in it: finished, taken out or unsubscribed; by hand they can still be added", async () => {
    const s = await setup();
    for (const fields of [
      { status: "completed", endedAs: "finished", currentStep: 2 },
      { status: "completed", endedAs: "taken_out", currentStep: 0 },
      { status: "unsubscribed", currentStep: 1 },
    ] as const) {
      const id = await createTestContact(s.t, s.orgA, { primaryName: "Had It", primaryEmail: `${fields.currentStep}${fields.status}@example.test` });
      await s.t.run((ctx) => ctx.db.insert("dripEnrollments", { organizationId: s.orgA, campaignId: s.campaign, contactId: id, enrolledAt: 1, ...fields }));
      expect(await s.tag(id, "Buyer")).toEqual([{ ...about(s.campaign), is: "not_started", why: "had_before" }]);
      expect((await s.records()).filter((record) => record.contactId === id)).toHaveLength(1);
      await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaign, contactId: id });
      // In it now: the tag, taken off and given again, adds nothing and takes nobody out (the agent added them).
      expect(await s.tag(id)).toBeNull();
      expect(await s.tag(id, "Buyer")).toEqual([{ ...about(s.campaign), is: "not_started", why: "already_in" }]);
      expect((await s.records()).filter((record) => record.contactId === id && record.status === "active")).toHaveLength(1);
    }
  });

  it("3. start two campaigns: the second with the same tag is refused, naming the first, capitals aside; one brought together by a rename starts only the first", async () => {
    const s = await setup();
    await expect(s.make(s.a, "Second", "buyer")).rejects.toThrow('The tag "buyer" already starts the campaign "New buyer welcome". One tag starts one campaign.');
    const second = await s.make(s.a, "Second");
    await expect(s.a.mutation(api.campaigns.update, { id: second, triggerTag: " Buyer " })).rejects.toThrow("already starts the campaign");
    await expect(s.a.mutation(api.campaigns.update, { id: second, triggerTag: "One, Two" })).rejects.toThrow("starts from one tag");
    // The campaign's own tag saved again is fine; empty takes it off, and the other may then have it.
    await s.a.mutation(api.campaigns.update, { id: s.campaign, triggerTag: "Buyer" });
    await s.a.mutation(api.campaigns.update, { id: s.campaign, triggerTag: "" });
    expect((await s.t.run((ctx) => ctx.db.get(s.campaign)))?.triggerTag).toBeUndefined();
    await s.a.mutation(api.campaigns.update, { id: second, triggerTag: "Buyer" });
    await s.t.run((ctx) => ctx.db.patch(s.campaign, { triggerTag: "Buyer" }));
    expect(await s.tag(s.ana, "Buyer")).toEqual([expect.objectContaining({ campaignId: s.campaign, is: "started" })]);
    expect(await s.records()).toHaveLength(1);
  });

  it("4. start anyone of another workspace, or for someone who may only look", async () => {
    const s = await setup();
    const theirs = await createTestContact(s.t, s.orgB, { primaryName: "Theirs", primaryEmail: "t@example.test" });
    // The same tag in the other workspace means nothing here.
    expect(await s.b.mutation(api.contacts.updateTags, { id: theirs, tags: ["Buyer"] })).toBeNull();
    await expect(s.b.mutation(api.contacts.updateTags, { id: s.ana, tags: ["Buyer"] })).rejects.toThrow("Contact not found");
    await expect(s.helper.mutation(api.contacts.updateTags, { id: s.ana, tags: ["Buyer"] })).rejects.toThrow("but not change it");
    expect(await s.records()).toEqual([]);
  });

  it("5. act on \"Open House\" given by hand, or at all while it is switched off", async () => {
    const s = await setup();
    await s.make(s.a, "After the open house", "Open House");
    expect(await s.tag(s.ana, "Open House")).toBeNull();
    TAG_STARTS.on = false;
    expect(await s.tag(s.ana, "Open House", "Buyer")).toBeNull();
    expect(await s.records()).toEqual([]);
  });
});

describe("the tag taken off again", () => {
  it("before the first email was started they are out, as if never added, and can be started again", async () => {
    const s = await setup();
    await s.tag(s.ana, "Buyer");
    expect(await s.tag(s.ana)).toEqual([{ ...about(s.campaign), is: "taken_out" }]);
    expect(await s.records()).toEqual([]);
    expect(await s.tag(s.ana, "Buyer")).toEqual([expect.objectContaining({ is: "started" })]);
    // The same when the tag has been renamed meanwhile: the contact and the campaign carry the new name.
    await s.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Purchaser" });
    expect(await s.tag(s.ana)).toEqual([{ ...about(s.campaign), tag: "Purchaser", is: "taken_out" }]);
    expect(await s.records()).toEqual([]);
  });

  it("once an email was started, or may have gone, they stay in", async () => {
    const s = await setup();
    await s.tag(s.ana, "Buyer");
    const [record] = await s.records();
    const stays = [{ ...about(s.campaign), is: "stays" }];
    // On its way now.
    const mark = await s.t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: s.orgA, contactId: s.ana, channel: "email", direction: "outbound", body: "x", status: "queued",
        externalId: sendMark(record._id, 0), createdAt: Date.now(),
      }),
    );
    expect(await s.tag(s.ana)).toEqual(stays);
    await s.t.run((ctx) => ctx.db.delete(mark));
    // Never confirmed, and gone.
    for (const fields of [{ unconfirmedSteps: [0] }, { unconfirmedSteps: undefined, currentStep: 1, nextActionAt: Date.now() + 3 * DAY }]) {
      await s.t.run(async (ctx) => {
        await ctx.db.patch(s.ana, { tags: ["Buyer"] });
        await ctx.db.patch(record._id, fields);
      });
      expect(await s.tag(s.ana)).toEqual(stays);
    }
    expect(await s.records()).toHaveLength(1);
  });

  it("someone the agent added by hand, or who finished, is not touched", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.patch(s.ana, { tags: ["Buyer"] }));
    const id = await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaign, contactId: s.ana });
    expect(await s.tag(s.ana)).toBeNull();
    await s.t.run((ctx) => ctx.db.patch(id, { startedByTag: "Buyer", status: "completed", endedAs: "finished", currentStep: 2 }));
    await s.t.run((ctx) => ctx.db.patch(s.ana, { tags: ["Buyer"] }));
    expect(await s.tag(s.ana)).toBeNull();
    expect(await s.records()).toHaveLength(1);
  });
});

describe("a starting tag that is renamed, merged or removed", () => {
  const starting = (s: Awaited<ReturnType<typeof setup>>) => async (id: Id<"dripCampaigns">) =>
    (await s.t.run((ctx) => ctx.db.get(id)))?.triggerTag ?? null;

  it("merged into another campaign's tag, by a rename or a removal, capitals aside: that one keeps it, this one has none, and both are named", async () => {
    for (const how of ["rename", "remove"] as const) {
      const s = await setup();
      const tagOf = starting(s);
      const lead = await s.make(s.a, "Lead follow-up", "Lead");
      const theirs = await s.make(s.b, "Theirs", "Lead");
      // "buyer" is the same tag as the "Buyer" the first campaign starts from.
      const result =
        how === "rename"
          ? await s.a.mutation(api.tags.rename, { oldName: "Lead", newName: "buyer" })
          : await s.a.mutation(api.tags.remove, { tagName: "Lead", reassignTo: "buyer" });
      expect(result).toEqual({ updated: 0, done: true, campaigns: [{ campaign: "Lead follow-up", heldBy: "New buyer welcome" }] });
      expect([await tagOf(s.campaign), await tagOf(lead), await tagOf(theirs)]).toEqual(["Buyer", null, "Lead"]);
      // So the tag starts one campaign, and the other can be given a tag of its own.
      expect(await s.tag(s.ana, "Buyer")).toEqual([expect.objectContaining({ campaignId: s.campaign, is: "started" })]);
      await s.a.mutation(api.campaigns.update, { id: lead, triggerTag: "Seller" });
    }
  });

  it("the one made later keeps it too when it had the name already; a campaign being deleted holds nothing", async () => {
    const s = await setup();
    const tagOf = starting(s);
    const lead = await s.make(s.a, "Lead follow-up", "Lead");
    const deleting = await s.make(s.a, "Going", "Seller");
    await s.t.run((ctx) => ctx.db.patch(deleting, { deletingAt: 1 }));
    expect(await s.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Lead" })).toMatchObject({
      campaigns: [{ campaign: "New buyer welcome", heldBy: "Lead follow-up" }],
    });
    expect([await tagOf(s.campaign), await tagOf(lead)]).toEqual([null, "Lead"]);
    expect(await s.a.mutation(api.tags.rename, { oldName: "Lead", newName: "Seller" })).toMatchObject({
      campaigns: [{ campaign: "Lead follow-up", tag: "Seller" }],
    });
  });

  it("old data with two on one tag: the one made first gets the new name, the other none", async () => {
    const s = await setup();
    const tagOf = starting(s);
    const second = await s.make(s.a, "Second");
    await s.t.run((ctx) => ctx.db.patch(second, { triggerTag: "Buyer" }));
    expect(await s.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Buyers" })).toMatchObject({
      campaigns: [{ campaign: "New buyer welcome", tag: "Buyers" }, { campaign: "Second", heldBy: "New buyer welcome" }],
    });
    expect([await tagOf(s.campaign), await tagOf(second)]).toEqual(["Buyers", null]);
  });

  it("removed with nothing in its place: no campaign starts from it, and the people already in stay in", async () => {
    const s = await setup();
    await s.tag(s.ana, "Buyer");
    expect(await s.a.mutation(api.tags.remove, { tagName: "Buyer" })).toEqual({ updated: 1, done: true, campaigns: [{ campaign: "New buyer welcome" }] });
    expect(await starting(s)(s.campaign)).toBeNull();
    expect((await s.records()).map((record) => record.status)).toEqual(["active"]);
  });

  it("moved onto Open House it keeps its own tag, and says so; a change no campaign uses, or while starting by tag is off, says nothing", async () => {
    const s = await setup();
    expect(await s.a.mutation(api.tags.rename, { oldName: "Seller", newName: "Sellers" })).toEqual({ updated: 0, done: true });
    expect(await s.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Open House" })).toMatchObject({
      campaigns: [{ campaign: "New buyer welcome", tag: "Buyer" }],
    });
    TAG_STARTS.on = false;
    expect(await s.a.mutation(api.tags.remove, { tagName: "Buyer" })).toEqual({ updated: 0, done: true });
    // Kept right all the same, for when it is switched on.
    expect(await starting(s)(s.campaign)).toBeNull();
  });

  it("moved onto \"open house\" in other capitals it keeps its own tag too: that name starts no campaign either", async () => {
    const s = await setup();
    expect(await s.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "open house" })).toMatchObject({
      campaigns: [{ campaign: "New buyer welcome", tag: "Buyer" }],
    });
    expect(await starting(s)(s.campaign)).toBe("Buyer");
  });

  it("a campaign being deleted follows too, unsaid, for when its delete is put back; one tag still starts one campaign", async () => {
    const s = await setup();
    const tagOf = starting(s);
    const going = await s.make(s.a, "Going", "Lead");
    const shared = await s.make(s.a, "Shared");
    await s.t.run(async (ctx) => {
      await ctx.db.patch(going, { deletingAt: 1 });
      await ctx.db.patch(shared, { deletingAt: 1, triggerTag: "Buyer" });
    });
    expect(await s.a.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" })).toEqual({ updated: 0, done: true });
    expect(await tagOf(going)).toBe("Leads");
    // The campaign that is there comes first, also before one made earlier.
    expect(await s.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Buyers" })).toMatchObject({
      campaigns: [{ campaign: "New buyer welcome", tag: "Buyers" }],
    });
    expect([await tagOf(s.campaign), await tagOf(shared)]).toEqual(["Buyers", null]);
  });

  it.each([
    ["another was given its tag meanwhile: that one keeps it, and the notice says so", true, true],
    ["the same while starting by tag is off: nothing is said of it", true, false],
    ["nobody took its tag: it still has it", false, true],
  ])("a delete that is put back; %s", async (_, taken, on) => {
    const s = await setup();
    await s.a.mutation(api.enrollments.enroll, { campaignId: s.campaign, contactId: s.ana });
    await s.t.run((ctx) => ctx.db.patch(s.campaign, { isActive: false, deletingAt: 1 }));
    const later = await s.make(s.a, "Second", taken ? "buyer" : "Seller");
    TAG_STARTS.on = on;
    await s.t.mutation(internal.campaigns.removeInBatches, { campaignId: s.campaign });
    expect((await s.t.run((ctx) => ctx.db.get(s.campaign)))?.deletingAt).toBeUndefined();
    expect([await starting(s)(s.campaign), await starting(s)(later)]).toEqual(taken ? [null, "buyer"] : ["Buyer", "Seller"]);
    const [notice] = await s.t.run((ctx) => ctx.db.query("alerts").collect());
    expect(notice.message).toContain('"New buyer welcome" was not deleted: people are still in it.');
    const said = ' It has no starting tag now: Buyer starts "Second", and one tag starts one campaign.';
    expect(notice.message.endsWith(said)).toBe(taken && on);
  });

  /** A workspace whose rename or merge is still running, with one person it has not reached yet. */
  async function running(tags: string[], change: (s: Awaited<ReturnType<typeof setup>>) => Promise<{ done: boolean }>) {
    const s = await setup();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    await s.t.run(async (ctx) => {
      for (let at = 0; at < TAG_CHANGE_FIRST_ROWS; at++) await ctx.db.insert("contacts", { organizationId: s.orgA, primaryName: `P${at}`, createdAt: at });
    });
    const person = (name: string) => createTestContact(s.t, s.orgA, { primaryName: name, primaryEmail: `${name.toLowerCase()}@example.test` });
    const [behind, other] = [await person("Behind"), await person("Other")];
    if (tags.length) await s.tag(behind, ...tags);
    const before = (await s.records()).length;
    expect((await change(s)).done).toBe(false);
    const tagsOf = async (id: Id<"contacts">) => (await s.t.run((ctx) => ctx.db.get(id)))?.tags;
    expect(await tagsOf(behind)).toEqual(tags);
    return { ...s, behind, other, before, tagsOf, settle: () => s.t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1)) };
  }

  it.each(["their tags", "the contact form"])("saved again unchanged on %s while a rename is still running, a person it has not reached stays in", async (where) => {
    const s = await running(["Buyer"], (at) => at.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Buyers" }));
    expect(s.before).toBe(1);
    const save = where === "their tags" ? s.tag(s.behind, "Buyer") : s.a.mutation(api.contacts.update, { id: s.behind, tags: ["Buyer"], notes: "Called" });
    expect(await save).toBeNull();
    expect(await s.tagsOf(s.behind)).toEqual(["Buyers"]);
    expect(await s.records()).toHaveLength(1);
    await s.settle();
    expect(await s.records()).toHaveLength(1);
  });

  it("saved again unchanged while a merge is still running, a person it has not reached is not started", async () => {
    const s = await running(["Lead"], (at) => at.a.mutation(api.tags.remove, { tagName: "Lead", reassignTo: "Buyer" }));
    expect(await s.tag(s.behind, "Lead")).toBeNull();
    expect(await s.tagsOf(s.behind)).toEqual(["Buyer"]);
    await s.settle();
    expect(await s.records()).toEqual([]);
  });

  it("what the agent does by hand while one is running still counts: the tag taken off takes them out, and given to someone starts them", async () => {
    const s = await running(["Buyer"], (at) => at.a.mutation(api.tags.rename, { oldName: "Buyer", newName: "Buyers" }));
    expect(await s.tag(s.behind)).toEqual([{ ...about(s.campaign), tag: "Buyers", is: "taken_out" }]);
    // Under either name.
    expect(await s.tag(s.other, "Buyer")).toEqual([{ ...about(s.campaign), tag: "Buyers", is: "started", firstEmailDue: expect.any(Number) }]);
    expect(await s.tag(s.ana, "VIP", "Buyers")).toEqual([expect.objectContaining({ is: "started" })]);
    expect((await s.records()).map((record) => record.contactId)).toEqual([s.other, s.ana]);
  });

  it("the words, for each thing that can happen", () => {
    const end = "This added nobody to a campaign and took nobody out.";
    expect(TAG_RENAME.campaigns([], "Lead", "Buyer")).toEqual([]);
    expect(TAG_RENAME.campaigns([{ campaign: "A", tag: "Leads" }], "Lead", "Leads")).toEqual(['The starting tag of the campaign "A" is now Leads.', end]);
    expect(TAG_RENAME.campaigns([{ campaign: "A" }], "Lead")).toEqual(['The campaign "A" has no starting tag now.', end]);
    expect(TAG_RENAME.campaigns([{ campaign: "A", heldBy: "B" }], "Lead", "Buyer")).toEqual([
      'The campaign "A" has no starting tag now: Buyer already starts "B", and one tag starts one campaign.',
      end,
    ]);
    expect(TAG_RENAME.campaigns([{ campaign: "A", tag: "Lead" }], "Lead", "Open House")).toEqual([
      'The campaign "A" still has the starting tag Lead, because Open House never starts a campaign.',
      end,
    ]);
  });
});

it("an online open house sign-in starts no campaign, even one that starts from its tag, with the starting tag on or off", async () => {
  for (const on of [true, false]) {
    TAG_STARTS.on = on;
    const s = await setup();
    await s.make(s.a, "After the open house", "Open House");
    expect(await signInOnline(s.t, s.orgA, { name: "Someone New", email: "new@example.test", phone: "239-555-0100", emailTick: true })).toEqual({ ok: true });
    await signInOnline(s.t, s.orgA, { name: "Ana Ruiz", email: "ana@example.test", emailTick: true });
    expect(await s.records()).toEqual([]);
  }
});
