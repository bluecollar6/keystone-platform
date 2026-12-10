import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import type { Id } from "../_generated/dataModel";
import { PREDEFINED_TAGS } from "../tags";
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
    await expect(helper.mutation(api.tags.rename, { oldName: "Lead", newName: "Leads" })).rejects.toThrow(/Forbidden/);
    await expect(helper.mutation(api.tags.remove, { tagName: "Lead" })).rejects.toThrow(/Forbidden/);
    expect(await names(helper)).toEqual(sorted(PREDEFINED_TAGS));
    expect(await suggested()).toBeNull();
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
