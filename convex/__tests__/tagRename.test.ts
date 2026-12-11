import { describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import type { Id } from "../_generated/dataModel";
import { PREDEFINED_TAGS, TAG_CHANGE_BUSY, TAG_CHANGE_STUCK_MS } from "../tags";
import { OPEN_HOUSE_TAG, SUGGESTED_TAGS_MAX, TAG_LIMITS, TAG_RENAME, renameTarget, suggestedTagsAfter, tagNameProblem } from "../lib/tagText";

// E-f1: the real rename. The suggested tags live on the workspace, so renaming or removing one no contact has
// really renames or removes it; a rename is one name (never a comma tag), and onto an existing tag it merges.

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  const owner = t.withIdentity(makeIdentity("org_a"));
  const helper = t.withIdentity(makeIdentity("org_a", "user_helper"));
  const other = t.withIdentity(makeIdentity("org_b", "user_b"));
  const names = async (who = owner) => (await who.query(api.tags.list, {})).tags.map((tag) => tag.name);
  const counts = async () => Object.fromEntries((await owner.query(api.tags.list, {})).tags.map((tag) => [tag.name, tag.count]));
  const suggested = (org = orgA) => t.run(async (ctx) => (await ctx.db.get(org))?.suggestedTags ?? null);
  return { t, orgA, orgB, owner, helper, other, names, counts, suggested };
}

const sorted = (list: readonly string[]) => [...list].sort((a, b) => a.localeCompare(b));

describe("E-f1: renaming and removing a tag no contact has", () => {
  it("a suggested tag no contact has is really renamed, and said so; another workspace's are untouched", async () => {
    const { owner, other, names, suggested, orgB } = await setup();
    expect(await names()).toEqual(sorted(PREDEFINED_TAGS));
    expect(await owner.mutation(api.tags.rename, { oldName: "Investor", newName: "Investors" })).toEqual({ updated: 0, done: true });
    expect(await names()).toEqual(sorted(PREDEFINED_TAGS.map((tag) => (tag === "Investor" ? "Investors" : tag))));
    expect(await suggested()).toEqual(PREDEFINED_TAGS.map((tag) => (tag === "Investor" ? "Investors" : tag)));
    expect(await names(other)).toEqual(sorted(PREDEFINED_TAGS));
    expect(await suggested(orgB)).toBeNull();
    expect(TAG_RENAME.noContactYet("Investors")).toBe("Renamed to Investors. No contact had this tag yet.");
  });

  it("a removed suggested tag stays gone; removing them all leaves none, never the standard ones again", async () => {
    const { owner, names, suggested } = await setup();
    await owner.mutation(api.tags.remove, { tagName: "Lead" });
    expect(await names()).not.toContain("Lead");
    for (const tag of PREDEFINED_TAGS.filter((name) => name !== "Lead")) await owner.mutation(api.tags.remove, { tagName: tag });
    expect(await suggested()).toEqual([]);
    expect(await names()).toEqual([]);
  });

  it("a tag used on contacts that is also suggested is renamed on both, once", async () => {
    const { owner, names, counts } = await setup();
    await owner.mutation(api.contacts.create, { primaryName: "Ana Ruiz", tags: ["Buyer"] });
    expect(await owner.mutation(api.tags.rename, { oldName: "Buyer", newName: "Buyers" })).toEqual({ updated: 1, done: true });
    expect(await names()).not.toContain("Buyer");
    expect((await counts()).Buyers).toBe(1);
  });
});

describe("E-f1: what a rename can be", () => {
  it('"A, B" is refused, not made into a comma tag; so is an empty name and one over 60 characters; spaces are tidied', async () => {
    const { owner, names } = await setup();
    await owner.mutation(api.contacts.create, { primaryName: "Ana Ruiz", tags: ["Golf"] });
    await expect(owner.mutation(api.tags.rename, { oldName: "Golf", newName: "Golf, Tennis" })).rejects.toThrow(TAG_RENAME.comma);
    await expect(owner.mutation(api.tags.rename, { oldName: "Golf", newName: "   " })).rejects.toThrow(TAG_RENAME.noName);
    await expect(owner.mutation(api.tags.rename, { oldName: "Golf", newName: "x".repeat(61) })).rejects.toThrow(TAG_LIMITS.tooLong);
    await expect(owner.mutation(api.tags.remove, { tagName: "Golf", reassignTo: "Golf, Tennis" })).rejects.toThrow(TAG_RENAME.comma);
    expect(await names()).toContain("Golf");
    await owner.mutation(api.tags.rename, { oldName: "Golf", newName: "  Golf   Club " });
    expect(await names()).toContain("Golf Club");
  });

  it("onto a tag the workspace has, it merges: one tag with everyone, nobody tagged twice", async () => {
    const { owner, counts } = await setup();
    await owner.mutation(api.contacts.create, { primaryName: "Ana Ruiz", tags: ["buyer", "Buyer"] });
    await owner.mutation(api.contacts.create, { primaryName: "Bo Lee", tags: ["buyer"] });
    await owner.mutation(api.contacts.create, { primaryName: "Cy Dunn", tags: ["Buyer"] });
    await owner.mutation(api.tags.rename, { oldName: "buyer", newName: "Buyer" });
    const after = await counts();
    expect(after.buyer).toBeUndefined();
    expect(after.Buyer).toBe(3);
  });

  it("moving a removed tag's people: the tag they move to is single-spaced, never a second spelling of it", async () => {
    const { owner, counts } = await setup();
    await owner.mutation(api.contacts.create, { primaryName: "Ana Ruiz", tags: ["Golf"] });
    await owner.mutation(api.contacts.create, { primaryName: "Bo Lee", tags: ["Past Client"] });
    await owner.mutation(api.tags.remove, { tagName: "Golf", reassignTo: "  Past   Client " });
    const after = await counts();
    expect(after["Past Client"]).toBe(2);
    expect(Object.keys(after).filter((name) => name.trim().replace(/\s+/g, " ") === "Past Client")).toEqual(["Past Client"]);
  });

  it("the open house tag really does come back with the next new visitor, as the page says", async () => {
    const { t, orgA, owner, names } = await setup();
    const house = (await t.run((ctx) =>
      ctx.db.insert("properties", { organizationId: orgA, address: "48 Heron Lane", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1 } as never),
    )) as Id<"properties">;
    expect(PREDEFINED_TAGS).toContain(OPEN_HOUSE_TAG);
    await owner.mutation(api.tags.rename, { oldName: OPEN_HOUSE_TAG, newName: "Sunday visitors" });
    expect(await names()).not.toContain(OPEN_HOUSE_TAG);
    const added = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, name: "Ana Ruiz", email: "ana@example.com", phone: "", visitedOn: "2026-12-01" });
    expect(added.outcome).toBe("new");
    expect(await names()).toEqual(expect.arrayContaining([OPEN_HOUSE_TAG, "Sunday visitors"]));
    expect(TAG_RENAME.openHouseReturns).toBe("Open house sign-ins tag new visitors Open House, so the tag comes back with the next new visitor.");
  });

  it("a viewer can neither rename nor remove, and nothing changes", async () => {
    const { helper, names, suggested } = await setup();
    await expect(helper.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.tags.remove, { tagName: "Lead" })).rejects.toThrow("but not change it");
    expect(await names(helper)).toEqual(sorted(PREDEFINED_TAGS));
    expect(await suggested()).toBeNull();
  });
});

describe("E-f1b: newsletters that can still go to somebody and campaigns follow a rename or removal", () => {
  type Status = "draft" | "scheduled" | "sending" | "sent" | "failed";
  const withNewsletters = async () => {
    const all = await setup();
    const newsletter = (tags: string[] | undefined, status: Status, org = all.orgA, body = "<p>Hi</p>") =>
      all.t.run((ctx) =>
        ctx.db.insert("newsletters", { organizationId: org, name: "N", subject: "S", body, recipientFilter: "tags", recipientTags: tags, status, createdAt: 1 }),
      );
    const campaign = (triggerTag: string | undefined, org = all.orgA) =>
      all.t.run((ctx) => ctx.db.insert("dripCampaigns", { organizationId: org, name: "C", triggerTag, steps: [], isActive: true, createdAt: 1 }));
    const aimed = (id: Id<"newsletters">) => all.t.run(async (ctx) => (await ctx.db.get(id))?.recipientTags);
    const starts = (id: Id<"dripCampaigns">) => all.t.run(async (ctx) => (await ctx.db.get(id))?.triggerTag);
    return { ...all, newsletter, campaign, aimed, starts };
  };

  it("drafts, scheduled, sending, stopped and failed ones go to the new name, once; one that is over, or failed with some perhaps sent, and another workspace's stay", async () => {
    const { t, owner, orgB, newsletter, aimed } = await withNewsletters();
    const sending = await newsletter(["Lead"], "sending");
    const stopped = await newsletter(["Lead", "Seller"], "sent");
    await t.run((ctx) => ctx.db.patch(stopped, { stoppedEarly: true, stopReason: "stopped" }));
    const draft = await newsletter(["Seller", "Lead"], "draft");
    const both = await newsletter(["Lead", "Leads"], "scheduled");
    const apart = await newsletter(["Seller"], "scheduled");
    const failed = await newsletter(["Lead"], "failed"); // "Try again" makes it a draft
    const inDoubt = await newsletter(["Lead"], "failed");
    await t.run((ctx) => ctx.db.patch(inDoubt, { unconfirmed: 1 }));
    const kept = [await newsletter(["Lead"], "sent"), inDoubt, await newsletter(["Lead"], "draft", orgB)];
    await owner.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" });
    expect([...((await aimed(draft)) ?? [])].sort()).toEqual(["Leads", "Seller"]);
    expect(await aimed(both)).toEqual(["Leads"]);
    expect(await aimed(apart)).toEqual(["Seller"]);
    for (const id of kept) expect(await aimed(id)).toEqual(["Lead"]);
    expect([await aimed(sending), await aimed(failed)]).toEqual([["Leads"], ["Leads"]]);
    expect(await aimed(stopped)).toEqual(["Leads", "Seller"]);
    // Removed with nothing in its place: it comes off at once everywhere; one under way keeps it apart, to say who it went to.
    await owner.mutation(api.tags.remove, { tagName: "Leads" });
    expect([await aimed(sending), await aimed(stopped), await aimed(both)]).toEqual([[], ["Seller"], []]);
    const apartFrom = async (id: typeof draft) => (await t.run((ctx) => ctx.db.get(id)))?.removedTags;
    expect([await apartFrom(sending), await apartFrom(stopped), await apartFrom(both)]).toEqual([["Leads"], ["Leads"], undefined]);
  });

  it("a newsletter whose only tag is removed goes to nobody, never to everyone; moved onto another tag it goes there", async () => {
    const { t, orgA, owner, newsletter, aimed } = await withNewsletters();
    await t.run((ctx) => ctx.db.insert("contacts", { organizationId: orgA, primaryName: "Ana", primaryEmail: "ana@example.com", tags: ["Buyer"], createdAt: 1 }));
    const only = await newsletter(["Lead"], "scheduled");
    await owner.mutation(api.tags.remove, { tagName: "Lead" });
    expect(await aimed(only)).toEqual([]);
    const reaches = async (recipientTags: string[]) => (await owner.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags })).count;
    expect([await reaches(["Buyer"]), await reaches([])]).toEqual([1, 0]);
    const moved = await newsletter(["Investor"], "draft");
    await owner.mutation(api.tags.remove, { tagName: "Investor", reassignTo: "Buyer" });
    expect(await aimed(moved)).toEqual(["Buyer"]);
  });

  it("more waiting newsletters than one call takes: the rest go in the background, and a second rename waits for the last of them", async () => {
    vi.useFakeTimers();
    try {
      const { t, owner, orgA } = await withNewsletters();
      await t.run(async (ctx) => {
        for (let i = 0; i < 230; i++) {
          await ctx.db.insert("newsletters", {
            organizationId: orgA, name: `N ${i}`, subject: "S", body: "", recipientFilter: "tags", recipientTags: ["Lead"], status: (["scheduled", "sending", "draft"] as const)[i % 3], createdAt: i,
          });
        }
      });
      const left = () => t.run(async (ctx) => (await ctx.db.query("newsletters").collect()).filter((each) => each.recipientTags?.includes("Lead")).length);
      expect(await owner.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" })).toMatchObject({ updated: 0, done: false });
      expect(await left()).toBe(130);
      // Renamed on again now, the 130 would end up aimed at Leads, which nobody has.
      expect(await owner.query(api.tags.changeInProgress, {})).toEqual({ kind: "rename", from: "Lead", to: "Leads" });
      await expect(owner.mutation(api.tags.rename, { oldName: "Leads", newName: "Prospects" })).rejects.toThrow(TAG_CHANGE_BUSY);
      // Its next batch never runs: resumed from where it got to.
      await t.run(async (ctx) => {
        for (const job of await ctx.db.system.query("_scheduled_functions").collect()) if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
      });
      vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
      await t.mutation(internal.tags.resumeStalledTagChanges, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await left()).toBe(0);
      expect(await owner.query(api.tags.changeInProgress, {})).toBeNull();
      await owner.mutation(api.tags.rename, { oldName: "Leads", newName: "Prospects" });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      const aimedAt = await t.run(async (ctx) => (await ctx.db.query("newsletters").collect()).map((each) => each.recipientTags));
      expect(aimedAt.every((tags) => tags?.length === 1 && tags[0] === "Prospects")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a campaign's starting tag follows; Open House is never moved, from or to; a viewer changes nothing", async () => {
    const { owner, helper, orgB, newsletter, aimed, campaign, starts } = await withNewsletters();
    const lead = await campaign("Lead");
    const openHouse = await campaign(OPEN_HOUSE_TAG);
    const investor = await campaign("Investor");
    const theirs = await campaign("Lead", orgB);
    const draft = await newsletter(["Lead"], "draft");
    await expect(helper.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" })).rejects.toThrow("but not change it");
    expect([await starts(lead), await aimed(draft)]).toEqual(["Lead", ["Lead"]]);
    await owner.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" });
    expect([await starts(lead), await starts(theirs)]).toEqual(["Leads", "Lead"]);
    await owner.mutation(api.tags.remove, { tagName: "Leads" });
    expect((await starts(lead)) ?? null).toBeNull();
    await owner.mutation(api.tags.rename, { oldName: "Investor", newName: OPEN_HOUSE_TAG });
    expect(await starts(investor)).toBe("Investor");
    await owner.mutation(api.tags.rename, { oldName: OPEN_HOUSE_TAG, newName: "Sunday visitors" });
    expect(await starts(openHouse)).toBe(OPEN_HOUSE_TAG);
  });
});

describe("E-f1: the rules the tags page and the server share", () => {
  const list = [
    { name: "Buyer", count: 3 },
    { name: "BUYER", count: 1 },
    { name: "buyer", count: 5 },
    { name: "Lead", count: 0 },
  ];

  it("one name: no comma, not empty, at most 60 characters", () => {
    expect(tagNameProblem("A, B")).toBe(TAG_RENAME.comma);
    expect(tagNameProblem("Golf,")).toBe(TAG_RENAME.comma);
    expect(tagNameProblem(" ")).toBe(TAG_RENAME.noName);
    expect(tagNameProblem("x".repeat(60))).toBeNull();
    expect(tagNameProblem("x".repeat(61))).toBe(TAG_LIMITS.tooLong);
  });

  it("the workspace's spelling does not fight a rename: the tag itself is never the match, an unchanged name does nothing", () => {
    // Only capitals changed, and no other tag spells it so: the new spelling as typed.
    expect(renameTarget("Lead", "lead", [{ name: "lead", count: 2 }])).toEqual({ problem: null, name: "Lead", joins: false });
    // Left as it was: nothing to do, though other spellings are in use.
    expect(renameTarget(" BUYER ", "BUYER", list)).toEqual({ problem: null, name: "BUYER", joins: false });
    // A spelling in use, typed: that tag (merge).
    expect(renameTarget("Buyer", "BUYER", list)).toEqual({ problem: null, name: "Buyer", joins: true });
    // A spelling not in use but matching others: the most used of the others (merge, said under the box).
    expect(renameTarget("bUYER", "BUYER", list)).toEqual({ problem: null, name: "buyer", joins: true });
    expect(renameTarget("Leads", "Lead", list)).toEqual({ problem: null, name: "Leads", joins: false });
    expect(renameTarget("Buyer, Lead", "Lead", list)).toEqual({ problem: TAG_RENAME.comma });
    expect(TAG_RENAME.joins("Buyer", "BUYER", 1)).toBe("Buyer is already a tag. Saving moves the 1 contact tagged BUYER to it.");
  });

  it("the merge sentence is true at none, and when the counts stop at the first 4,000 contacts", () => {
    expect(TAG_RENAME.joins("Buyer", "Lead", 0)).toBe("Buyer is already a tag. No contact has Lead yet, so Lead simply goes.");
    expect(TAG_RENAME.joins("Buyer", "Lead", 3)).toBe("Buyer is already a tag. Saving moves the 3 contacts tagged Lead to it.");
    expect(TAG_RENAME.joins("Buyer", "Lead", 3, false)).toBe("Buyer is already a tag. Saving moves at least 3 contacts tagged Lead to it.");
    expect(TAG_RENAME.joins("Buyer", "Lead", 1, false)).toBe("Buyer is already a tag. Saving moves at least 1 contact tagged Lead to it.");
    // None counted among the first 4,000 is not "no contact".
    expect(TAG_RENAME.joins("Buyer", "Lead", 0, false)).toBe("Buyer is already a tag. Saving moves any contacts tagged Lead to it.");
  });

  it("suggested tags: renamed in place and once, removed, left alone when not there, capped", () => {
    expect(suggestedTagsAfter(["Lead", "Buyer"], { kind: "rename", from: "Lead", to: "Leads" })).toEqual(["Leads", "Buyer"]);
    expect(suggestedTagsAfter(["Lead", "Buyer"], { kind: "rename", from: "Lead", to: "Buyer" })).toEqual(["Buyer"]);
    expect(suggestedTagsAfter(["Lead"], { kind: "remove", from: "Lead", to: "Buyer" })).toEqual([]);
    expect(suggestedTagsAfter(["Lead"], { kind: "remove", from: "Golf" })).toBeNull();
    const full = Array.from({ length: SUGGESTED_TAGS_MAX + 1 }, (_, i) => `T${i}`);
    expect(() => suggestedTagsAfter(full, { kind: "rename", from: "T0", to: "U0" })).toThrow(TAG_RENAME.tooManySuggested);
    expect(() => suggestedTagsAfter(["Lead"], { kind: "rename", from: "Lead", to: "x".repeat(61) })).toThrow(TAG_LIMITS.tooLong);
    expect(TAG_RENAME.tooManySuggested).toBe("A workspace can keep at most 50 suggested tags.");
  });
});
